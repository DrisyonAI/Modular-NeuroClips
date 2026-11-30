"""Contract and static-integrity tests for the modular Studio templates & ES modules."""
import re
import shutil
import subprocess
import tempfile
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
TEMPLATES_DIR = ROOT / "src" / "templates"
STATIC_JS_DIR = ROOT / "src" / "static" / "js"
LOGIN_HTML = TEMPLATES_DIR / "login.html"


def _combined_template_html() -> str:
    """Renders dashboard.html via Jinja2 when available, or concatenates template partials."""
    try:
        from jinja2 import Environment, FileSystemLoader
        env = Environment(loader=FileSystemLoader(str(TEMPLATES_DIR)))
        return env.get_template("dashboard.html").render(
            initial_mode="create",
            initial_output="video",
            asset_ver="test",
        )
    except ImportError:
        return "\n".join(
            p.read_text(encoding="utf-8")
            for p in sorted(TEMPLATES_DIR.rglob("*.html"))
            if p.name != "login.html"
        )


def _all_js_files():
    return sorted(STATIC_JS_DIR.rglob("*.js"))


def test_es_modules_and_templates_pass_node_syntax_check():
    """Run `node --check` over inline <script> blocks and `--input-type=module --check` over JS modules."""
    node_bin = shutil.which("node")
    if not node_bin:
        pytest.skip("Node.js not installed in current environment")

    for js_file in _all_js_files():
        res = subprocess.run(
            [node_bin, "--input-type=module", "--check"],
            input=js_file.read_text(encoding="utf-8"),
            capture_output=True,
            text=True,
        )
        assert res.returncode == 0, f"{js_file.relative_to(ROOT)} ES module syntax error:\n{res.stderr}"

    html = _combined_template_html()
    for idx, script in enumerate(re.findall(r"<script>(.*?)</script>", html, re.DOTALL)):
        with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as tf:
            tf.write(script)
            tmp_path = Path(tf.name)
        try:
            res = subprocess.run([node_bin, "--check", str(tmp_path)], capture_output=True, text=True)
            assert res.returncode == 0, f"Inline script[{idx}] JS SyntaxError:\n{res.stderr}"
        finally:
            tmp_path.unlink(missing_ok=True)


def test_studio_js_uses_no_blocking_native_dialogs():
    """Enforce non-blocking toasts and custom dialogs instead of alert/confirm/prompt."""
    for js_file in _all_js_files():
        src = js_file.read_text(encoding="utf-8")
        # Strip comments before scanning
        clean = re.sub(r"//.*|/\*[\s\S]*?\*/", "", src)
        for bad in ("alert(", "confirm(", "prompt("):
            assert not re.search(rf"(?<![A-Za-z0-9_.]){re.escape(bad)}", clean), (
                f"{js_file.relative_to(ROOT)} uses blocking native {bad}"
            )


def test_dashboard_fetch_urls_match_backend_routes():
    """Every API URL referenced in JS modules or templates must exist in FastAPI backend routes."""
    route_sources = [
        ROOT / "src" / "dashboard.py",
        ROOT / "src" / "services" / "auth_routes.py",
        ROOT / "src" / "scorm_upload.py",
    ]
    backend_routes = set()
    for src in route_sources:
        for line in src.read_text(encoding="utf-8").splitlines():
            m = re.match(r'\s*@(?:app|router)\.(?:get|post|put|delete|patch|api_route)\(\s*["\']([^"\']+)["\']', line)
            if m:
                backend_routes.add(re.sub(r"\{[^}]+\}", "{param}", m.group(1)))

    sources = [LOGIN_HTML] + list(TEMPLATES_DIR.rglob("*.html")) + _all_js_files()
    url_pattern = re.compile(r'(?:fetch|apiFetch|apiUpload|EventSource)\(\s*([`"\'])(/[^`"\']+)\1')
    for src_file in sources:
        for i, line in enumerate(src_file.read_text(encoding="utf-8").splitlines(), 1):
            for m in url_pattern.finditer(line):
                url = m.group(2).split("?")[0]
                norm_url = re.sub(r"\$\{[^}]+\}", "{param}", url)
                assert norm_url in backend_routes, (
                    f"{src_file.relative_to(ROOT)}:{i} calls unmatched route {url}"
                )


def test_static_dom_ids_exist_in_templates():
    """Verify every $('id') / getElementById('id') in JS modules targets an HTML element defined in templates."""
    html = _combined_template_html()
    assert 'src="/static_renders/test_avatar_talk.mp4"' not in html
    assert 'poster="/static_renders/custom_avatar.png"' not in html

    ids_defined = set(re.findall(r'\bid=["\']([^"\']+)["\']', html))
    dynamic_dom_ids = {"rendering-job-card"}
    id_ref_re = re.compile(r'(?:getElementById|\$)\(\s*["\']([A-Za-z0-9_-]+)["\']\s*\)')
    for js_file in _all_js_files():
        for i, line in enumerate(js_file.read_text(encoding="utf-8").splitlines(), 1):
            for m in id_ref_re.finditer(line):
                eid = m.group(1)
                assert eid in ids_defined or eid in dynamic_dom_ids, (
                    f"{js_file.relative_to(ROOT)}:{i} references missing DOM id #{eid}"
                )


def test_simplified_workspaces_scorm_simulator_and_rich_upload_contracts():
    """Verify the 4 simplified workspaces, scorm-again simulator, and PPTX/PDF/DOCX ingestion."""
    html = _combined_template_html()
    dashboard_py = (ROOT / "src" / "dashboard.py").read_text(encoding="utf-8")
    doc_parser_py = (ROOT / "src" / "document_parser.py").read_text(encoding="utf-8")

    for mode_id in ("mode-btn-create", "mode-btn-batch", "mode-btn-scorm", "mode-btn-library"):
        assert f'id="{mode_id}"' in html, f"Missing simplified workspace button #{mode_id}"
    for required in ("scorm-again", "scorm-simulator-modal", "scorm-sim-iframe", ".pptx", ".xlsx"):
        assert required in html, f"Missing {required} in rendered dashboard"
    assert '@app.post("/api/v1/scorm/preview/{package_name}")' in dashboard_py
    assert '@app.get("/scorm_preview/{preview_id}/{asset_path:path}")' in dashboard_py
    assert "Unsafe path traversal detected" in dashboard_py
    assert "extract_text_with_markitdown" in doc_parser_py
    assert "extract_text_from_pptx" in doc_parser_py
