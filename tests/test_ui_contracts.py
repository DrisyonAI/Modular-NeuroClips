"""Contract and static-integrity tests for the Studio web templates."""
import re
import shutil
import subprocess
import tempfile
from collections import Counter
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
DASHBOARD_HTML = ROOT / "src" / "templates" / "dashboard.html"
LOGIN_HTML = ROOT / "src" / "templates" / "login.html"


def test_templates_have_no_duplicate_top_level_js_declarations():
    """Guard against duplicate top-level JS functions or let/const SyntaxErrors."""
    html = DASHBOARD_HTML.read_text(encoding="utf-8")
    scripts = re.findall(r"<script>(.*?)</script>", html, re.DOTALL)
    assert len(scripts) >= 2

    decls = []
    for line in scripts[1].splitlines():
        m = re.match(r"^        (let|const|var|async function|function)\s+([A-Za-z0-9_$]+)", line)
        if m:
            decls.append(m.group(2))

    dups = {k: v for k, v in Counter(decls).items() if v > 1}
    assert not dups, f"Duplicate top-level JS declarations in dashboard.html: {dups}"


def test_templates_pass_node_syntax_check():
    """Run `node --check` over inline <script> blocks when Node.js is available."""
    node_bin = shutil.which("node")
    if not node_bin:
        pytest.skip("Node.js not installed in current environment")

    for tpl in (DASHBOARD_HTML, LOGIN_HTML):
        scripts = re.findall(r"<script>(.*?)</script>", tpl.read_text(encoding="utf-8"), re.DOTALL)
        for idx, script in enumerate(scripts):
            with tempfile.NamedTemporaryFile("w", suffix=".js", delete=False, encoding="utf-8") as tf:
                tf.write(script)
                tmp_path = Path(tf.name)
            try:
                res = subprocess.run([node_bin, "--check", str(tmp_path)], capture_output=True, text=True)
                assert res.returncode == 0, f"{tpl.name} script[{idx}] JS SyntaxError:\n{res.stderr}"
            finally:
                tmp_path.unlink(missing_ok=True)


def test_dashboard_fetch_urls_match_backend_routes():
    """Every static/template fetch('/api/...') URL in dashboard.html must exist in backend routes."""
    html = DASHBOARD_HTML.read_text(encoding="utf-8")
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

    for i, line in enumerate(html.splitlines(), 1):
        for m in re.finditer(r'fetch\(\s*([`"\'])([^`"\']+)\1', line):
            url = m.group(2).split("?")[0]
            norm_url = re.sub(r"\$\{[^}]+\}", "{param}", url)
            assert norm_url in backend_routes, f"dashboard.html:{i} calls unmatched route {url}"


def test_dashboard_has_no_missing_dom_ids_or_stale_placeholder_media():
    """Check static getElementById targets exist and remove 404 static_renders defaults."""
    html = DASHBOARD_HTML.read_text(encoding="utf-8")
    assert 'src="/static_renders/test_avatar_talk.mp4"' not in html
    assert 'poster="/static_renders/custom_avatar.png"' not in html

    ids_defined = set(re.findall(r'\bid=["\']([^"\']+)["\']', html))
    for i, line in enumerate(html.splitlines(), 1):
        for m in re.finditer(r'getElementById\(\s*["\']([^"\']+)["\']\s*\)', line):
            eid = m.group(1)
            assert eid in ids_defined, f"dashboard.html:{i} references missing DOM id #{eid}"


def test_scorm_simulator_and_rich_upload_contracts():
    """Verify scorm-again simulator modal, preview routes, and PPTX/PDF/DOCX upload accept rules."""
    html = DASHBOARD_HTML.read_text(encoding="utf-8")
    dashboard_py = (ROOT / "src" / "dashboard.py").read_text(encoding="utf-8")
    doc_parser_py = (ROOT / "src" / "document_parser.py").read_text(encoding="utf-8")

    for required in ("scorm-again", "scorm-simulator-modal", "scorm-sim-iframe", "openScormSimulator"):
        assert required in html, f"Missing {required} in dashboard.html"
    assert ".pptx" in html and ".xlsx" in html
    assert '@app.post("/api/v1/scorm/preview/{package_name}")' in dashboard_py
    assert '@app.get("/scorm_preview/{preview_id}/{asset_path:path}")' in dashboard_py
    assert "Unsafe path traversal detected" in dashboard_py
    assert "extract_text_with_markitdown" in doc_parser_py
    assert "extract_text_from_pptx" in doc_parser_py
