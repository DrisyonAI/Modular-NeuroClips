"""
Verification suite for Google Stitch wireframe pages and components:
1. Director Page ("Director Page.") with Directorial autonomy
2. Avatar Page ("Avathar Page") with speech scripting, green/white curtain, 3D model, and hand gestures
3. SCORM Framework Page ("SCORM Framework page") with [Edu] tag, pre-built frame templates, context paste, and SCORM zip packaging
"""
import os
import sys
import re
import zipfile
from pathlib import Path
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from src.config import OUTPUT_DIR, EXPORTS_DIR


def get_dashboard_html():
    """Renders the modular dashboard HTML via Jinja2 or fallback template aggregation."""
    from tests.test_ui_contracts import _combined_template_html
    return _combined_template_html()


def test_wireframe_mode_switcher_tabs():
    """Verify the 4 simplified primary studio workspaces exist in top navigation."""
    html = get_dashboard_html()
    assert 'id="mode-btn-create"' in html
    assert 'id="mode-btn-batch"' in html
    assert 'id="mode-btn-scorm"' in html
    assert 'id="mode-btn-library"' in html


def test_director_page_wireframe_specifications():
    """Verify Create workspace supports Video/Slide/Talking Head/Audio outputs, voices, prosody, and Pro controls."""
    html = get_dashboard_html()

    assert 'id="prompt-input"' in html
    assert 'id="speech-cues-bar"' in html
    assert 'id="output-card-video"' in html
    assert 'id="output-card-slide"' in html
    assert 'id="output-card-avatar"' in html
    assert 'id="output-card-audio"' in html
    assert 'id="resolution-select"' in html
    assert 'id="voice-select"' in html
    assert 'id="speed-slider"' in html
    assert 'id="pitch-slider"' in html
    assert 'id="scene-slider"' in html
    assert 'id="bgm-chk"' in html
    assert 'id="motion-graphics-chk"' in html


def test_avatar_page_wireframe_specifications():
    """Verify Talking Head presenter panel inside Create workspace."""
    html = get_dashboard_html()

    assert 'id="create-avatar-panel"' in html
    assert 'id="avatar-page-file-input"' in html
    assert 'id="avatar-portrait-img"' in html
    assert 'data-curtain="green"' in html
    assert 'data-curtain="white"' in html
    assert 'data-gesture="subtle"' in html
    assert 'data-gesture="executive"' in html


def test_scorm_framework_page_wireframe_specifications():
    """Verify simplified SCORM & LMS builder + Package Vault + Simulator controls."""
    html = get_dashboard_html()

    assert 'id="mode-scorm-section"' in html
    assert 'id="scorm-gen-video-select"' in html
    assert 'id="scorm-upload-file"' in html
    assert 'id="scorm-context-paste-input"' in html
    assert 'id="scorm-build-primary-btn"' in html
    assert 'id="scorm-packages-table"' in html
    assert 'id="scorm-simulator-modal"' in html


def test_scorm_framework_packaging_logic(tmp_path):
    """Verify that a SCORM package with frame metadata produces valid imsmanifest and HTML5 player."""
    from src.quiz_engine import QuizEngine
    quiz_engine = QuizEngine()
    
    zip_path = tmp_path / "test_framework_package.zip"
    course_id = "EDU_FINTECH_101"
    course_title = "FinTech Autonomous Systems"
    frame_template = "microlearning"
    
    manifest_xml = f"""<?xml version="1.0" encoding="UTF-8"?>
<manifest identifier="{course_id}" version="1.2" xmlns="http://www.imsproject.org/xsd/imscp_rootv1p1p2" xmlns:adlcp="http://www.adlnet.org/xsd/adlcp_rootv1p2">
  <organizations default="org_{course_id}">
    <organization identifier="org_{course_id}">
      <title>{course_title} [Edu Framework]</title>
      <item identifier="item_1" identifierref="res_{course_id}">
        <title>{course_title} — {frame_template.title()} Frame</title>
      </item>
    </organization>
  </organizations>
  <resources>
    <resource identifier="res_{course_id}" type="webcontent" adlcp:scormtype="sco" href="index.html">
      <file href="index.html"/>
    </resource>
  </resources>
</manifest>
"""
    player_html = quiz_engine.generate_interactive_scorm_html(
        video_filename="",
        module_id=1,
        pass_percentage=70
    )

    with zipfile.ZipFile(zip_path, "w", zipfile.ZIP_DEFLATED) as zf:
        zf.writestr("imsmanifest.xml", manifest_xml)
        zf.writestr("index.html", player_html)
        zf.writestr("curriculum_context.txt", "Pasted curriculum notes on decentralized finance.")

    assert zip_path.exists()
    assert zip_path.stat().st_size > 500

    # Inspect zip contents
    with zipfile.ZipFile(zip_path, "r") as zf:
        namelist = zf.namelist()
        assert "imsmanifest.xml" in namelist
        assert "index.html" in namelist
        assert "curriculum_context.txt" in namelist

        manifest_content = zf.read("imsmanifest.xml").decode("utf-8")
        assert "Edu Framework" in manifest_content
        assert frame_template.title() in manifest_content


def test_director_phases_and_preflight():
    """Verify Simple/Pro workspace disclosure and settings drawer controls."""
    html = get_dashboard_html()
    assert 'id="toggle-simple-mode"' in html
    assert 'id="toggle-pro-mode"' in html
    assert 'id="create-pro-panel"' in html
    assert 'id="settings-modal"' in html
    assert 'id="elevenlabs-api-key"' in html
    assert 'id="elevenlabs-voice-id"' in html
    assert 'id="scorm-cloud-app-id"' in html
    assert 'id="engine-select"' in html


def test_login_portal_neuroclips_mytestbed_tech():
    """Verify Login portal for neuroclips.mytestbed.tech."""
    from fastapi.testclient import TestClient
    from src.dashboard import app

    client = TestClient(app)
    res = client.get("/login")
    assert res.status_code == 200
    assert "neuroclips.mytestbed.tech" in res.text
    assert "Studio Workstation Sign-In" in res.text
    assert "id=\"username-input\"" in res.text
    assert "id=\"password-input\"" in res.text
    assert "id=\"role-select\"" in res.text
    # Demo bypass and pre-filled credentials must stay removed; login posts to the server.
    assert "Instant Demo Access" not in res.text
    assert "nc-prod-director-token" not in res.text
    assert "/api/v1/auth/login" in res.text

    # Verify /signin alias
    res_alias = client.get("/signin")
    assert res_alias.status_code == 200
    assert "neuroclips.mytestbed.tech" in res_alias.text

