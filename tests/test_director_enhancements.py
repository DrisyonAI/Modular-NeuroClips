"""Tests for Director Page Functional Redesign & Enhancements.

Covers:
1. Aspect ratios (including 4:5 portrait & SD profiles)
2. Instructional slide generation (high-contrast card with title & bullet points)
3. Motion graphics toggle (motion enabled vs static loop)
4. Background music track generation and ducking mixing
5. Request schemas and endpoints for output_type, motion_graphics, and background_music
"""
import os
import sys
from pathlib import Path
import pytest
from PIL import Image

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from src.config import RESOLUTION_PROFILES, ASSETS_DIR, OUTPUT_DIR
from src.pipeline import MediaGenerationEngine
from src.compiler import ensure_ambient_bgm_track, compile_final_video


def test_4_5_resolution_profiles():
    """Verify 4:5 aspect ratio profiles are correctly registered in config."""
    assert "4:5_portrait" in RESOLUTION_PROFILES
    assert "4:5_sd" in RESOLUTION_PROFILES

    hd = RESOLUTION_PROFILES["4:5_portrait"]
    assert hd["width"] == 1080
    assert hd["height"] == 1350
    assert hd["width"] / hd["height"] == pytest.approx(4 / 5)
    assert hd["orientation"] == "portrait"

    sd = RESOLUTION_PROFILES["4:5_sd"]
    assert sd["width"] == 576
    assert sd["height"] == 720
    assert sd["width"] / sd["height"] == pytest.approx(4 / 5)
    assert sd["orientation"] == "portrait"


def test_generate_instructional_slide(tmp_path):
    """Verify MediaGenerationEngine renders a valid instructional slide image."""
    engine = MediaGenerationEngine()
    out_file = tmp_path / "test_slide.png"

    ok = engine.generate_instructional_slide(
        title="Core Principles of Liquidity Pools",
        content="• Constant product market maker formula: x * y = k\n• Impermanent loss risks across volatility regimes\n• Automated rebalancing and fee tier distribution",
        output_path=out_file,
        resolution="16:9_hd",
        badge_text="FinTech AI Architecture"
    )

    assert ok is True
    assert out_file.exists()
    img = Image.open(out_file)
    assert img.size == (1280, 720)
    assert img.format == "PNG"


def test_generate_instructional_slide_portrait(tmp_path):
    """Verify instructional slide renders correctly in 4:5 portrait mode."""
    engine = MediaGenerationEngine()
    out_file = tmp_path / "test_slide_portrait.png"

    ok = engine.generate_instructional_slide(
        title="Key Formula",
        content="x * y = k\nAutomated Market Depth",
        output_path=out_file,
        resolution="4:5_portrait",
        badge_text="Module Summary"
    )

    assert ok is True
    assert out_file.exists()
    img = Image.open(out_file)
    assert img.size == (1080, 1350)


def test_ensure_ambient_bgm_track():
    """Verify ambient background music generator produces an audio file."""
    bgm_path = ensure_ambient_bgm_track()
    assert Path(bgm_path).exists()
    assert Path(bgm_path).stat().st_size > 0


def test_director_fastapi_endpoints():
    """Test API models and endpoints if FastAPI is available."""
    try:
        from src.dashboard import (
            GenerationRequest,
            FromStoryboardRequest,
            StoryboardPreviewRequest,
            app
        )
        from fastapi.testclient import TestClient
    except ImportError:
        pytest.skip("FastAPI not installed in current environment")

    gen_req = GenerationRequest(
        topic="FinTech AI",
        output_type="slide",
        motion_graphics=False,
        background_music=True,
        chunking_mode="auto"
    )
    assert gen_req.output_type == "slide"
    assert gen_req.motion_graphics is False
    assert gen_req.background_music is True
    assert gen_req.chunking_mode == "auto"

    client = TestClient(app)
    response = client.post(
        "/api/v1/storyboard/preview",
        json={
            "topic": "Overview of Automated Settlement in Distributed Ledger Networks",
            "scenes": 2,
            "art_style": "Cinematic 35mm (Volumetric Lighting)",
            "avatar_persona": "maya_fintech",
            "output_type": "slide"
        }
    )
    assert response.status_code == 200
    data = response.json()
    assert data["status"] == "ok"
    scenes = data["script"]["scenes"]
    assert len(scenes) >= 1
    assert scenes[0]["output_type"] == "slide"


def test_vault_video_state_model_in_dashboard_ui():
    """Verify that Media Library JS contains the 5-state video lifecycle model and guards."""
    root = Path(__file__).resolve().parent.parent
    lib_js = (root / "src" / "static" / "js" / "tabs" / "library.js").read_text(encoding="utf-8")

    # Verify State Machine presence
    assert "setVideoCardState" in lib_js
    assert "onVideoLifecycleEvent" in lib_js
    assert "updateVaultRenderingCard" in lib_js
    assert "removeVaultRenderingCard" in lib_js

    # Verify 5 distinct states
    for state in ["RENDERING", "READY", "LOADING_VIDEO", "PLAYABLE", "ERROR"]:
        assert state in lib_js

    # Verify HTML5 lifecycle events hooked
    for event in ["loadedmetadata", "loadeddata", "canplay", "waiting", "playing", "error"]:
        assert event in lib_js

    # Verify single completion fetch guard
    assert "LAST_FETCHED_COMPLETED_JOB_ID" in lib_js
    assert "CACHED_GALLERY_FINGERPRINT" in lib_js


def test_slide_mode_skips_video_rendering(tmp_path, monkeypatch):
    """Verify that when Slide mode is selected, only slide output is generated (no video clips / ffmpeg)."""
    from src.services.job_manager import JobManager
    from src.services.pipeline_runner import run_production_pipeline
    import src.services.pipeline_runner as pr_mod

    jm = JobManager(max_history=5)
    monkeypatch.setattr(pr_mod, "job_manager", jm)

    job_id = jm.create_job(
        topic="Algorithmic Order Types",
        scene_count=2,
        art_style="Corporate Modern",
        resolution="16:9_hd",
        voice="en-IN-NeerjaNeural",
        output_type="slide"
    )

    scenes = [
        {
            "scene_id": 1,
            "title": "Iceberg Orders",
            "visual_prompt": "Automated iceberg order slicing across fragmented liquidity",
            "narration": "Iceberg orders disguise large institutional trade volume.",
            "duration_seconds": 3,
            "output_type": "slide"
        },
        {
            "scene_id": 2,
            "title": "TWAP vs VWAP",
            "visual_prompt": "Volume weighted average price vs time weighted execution curves",
            "narration": "Execution benchmarks minimize market impact.",
            "duration_seconds": 3,
            "output_type": "slide"
        }
    ]

    # Run pipeline in pure slide mode
    run_production_pipeline(
        job_id=job_id,
        title="Algorithmic Order Types",
        scenes=scenes,
        art_style="Corporate Modern",
        resolution="16:9_hd",
        language="en-US",
        voice="en-IN-NeerjaNeural",
        speech_rate=1.0,
        compiler_engine="ffmpeg",
        avatar_persona="maya_fintech",
        avatar_layout="pip_bottom_right",
        burn_subtitles=True,
        output_type="slide",
        motion_graphics=False,
        background_music=False
    )

    job = jm.get_job(job_id)
    assert job["status"] == "complete"
    assert job["output_type"] == "slide"
    # Ensure NO video clips were generated
    assert len(job["clip_paths"]) == 0
    # Ensure slide output was generated and saved
    assert job["output_path"].endswith(".png")
    assert Path(job["output_path"]).exists()
    assert len(job["keyframe_paths"]) == 2


def test_director_scene_decisions_and_anime_personas():
    """Verify autonomous Director scene classification and anime persona catalog registration."""
    from src.contracts.persona import PERSONA_CATALOG, get_persona_contract
    from src.services.director_decisions import decide_scene_direction

    assert "anime_spark" in PERSONA_CATALOG
    assert "anime_sensei" in PERSONA_CATALOG
    assert get_persona_contract("anime_spark").canonical_voice == "en-IN-NeerjaNeural"

    scenes = [
        {"scene_id": 1, "title": "MIND SPRINT 2K26", "narration": "Ready for 36 hours of coding!"},
        {"scene_id": 2, "title": "₹4L+ Prizes & 150+ Internships", "narration": "Huge rewards await!"},
        {"scene_id": 3, "title": "AI • IoT • Open Domain", "narration": "Pick your track."},
        {"scene_id": 4, "title": "Register Today", "narration": "Grab your team pass!"},
    ]
    out = decide_scene_direction(
        scenes,
        width=720,
        height=1280,
        avatar_persona="anime_spark",
        avatar_layout="pip_bottom_right",
        art_style="Deconstructed (Brody • High Energy Tech)",
    )
    assert [s["archetype"] for s in out] == ["hook", "stat", "pills", "cta"]
    assert out[0]["mascot_layout"] == "hero_spotlight"
    assert out[1]["mascot_layout"] == "hidden"  # Mandatory [NO AVATAR] scene rotation on data beats
    assert out[1]["critical_text"] == ["₹4L+", "150+"]
    assert out[1]["theme_preset"] == "deconstructed"
    assert out[1]["camera_fx"] == "speed_lines"
    assert out[2]["mascot_layout"] == "pip_corner"
    assert out[3]["mascot_emotion"] == "pointing"


def test_render_qa_gate_rejects_broken_outputs(tmp_path):
    """Verify post-render ffprobe QA gate catches empty/corrupt outputs cleanly."""
    from src.services.render_qa import verify_rendered_video

    missing = tmp_path / "missing.mp4"
    with pytest.raises(RuntimeError, match="missing or too small"):
        verify_rendered_video(missing)

    tiny = tmp_path / "tiny.mp4"
    tiny.write_bytes(b"0000")
    with pytest.raises(RuntimeError, match="missing or too small"):
        verify_rendered_video(tiny)


def test_theme_matched_bgm_and_custom_stem(tmp_path, monkeypatch):
    """Verify theme-matched upbeat WAV synthesis and ASSETS_DIR/music custom stem precedence."""
    bgm = ensure_ambient_bgm_track("deconstructed")
    assert bgm is not None and bgm.name == "upbeat_tech_pulse_v1.wav"
    assert bgm.exists() and bgm.stat().st_size > 10_000

    monkeypatch.setattr("src.compiler.ASSETS_DIR", tmp_path)
    music_dir = tmp_path / "music"
    music_dir.mkdir(parents=True)
    custom = music_dir / "deconstructed_promo.wav"
    custom.write_bytes(b"RIFF" + b"\x00" * 100)
    picked = ensure_ambient_bgm_track("deconstructed")
    assert picked == custom


def test_render_qa_loudness_normalization(tmp_path):
    """Verify -14 LUFS loudness normalization updates integrated loudness on MP4 audio."""
    import subprocess
    from src.services.render_qa import normalize_video_loudness, verify_rendered_video

    sample = tmp_path / "quiet.mp4"
    subprocess.run(
        [
            "ffmpeg", "-y",
            "-f", "lavfi", "-i", "color=c=black:s=160x90:r=15:d=2",
            "-f", "lavfi", "-i", "sine=frequency=440:duration=2",
            "-af", "volume=-18dB",
            "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest",
            str(sample),
        ],
        capture_output=True,
        check=True,
    )
    assert normalize_video_loudness(sample) is True
    report = verify_rendered_video(sample, expected_min_dur=1.0, expect_audio=True)
    assert report["ok"] is True
    assert report["integrated_lufs"] is not None
    assert -16.5 <= report["integrated_lufs"] <= -11.5


def test_scriptwriter_ollama_model_resolution(monkeypatch):
    """Verify Ollama model discovery skips embedding models and falls back across installed chat models."""
    import io
    import json
    from src.agents import scriptwriter

    monkeypatch.setattr(scriptwriter, "_OLLAMA_SKIP_UNTIL", 0.0)

    class _FakeResp(io.BytesIO):
        def __enter__(self):
            return self
        def __exit__(self, *args):
            return False

    payload = json.dumps({
        "models": [
            {"name": "nomic-embed-text:latest"},
            {"name": "qwen2.5-coder:3b"},
        ]
    }).encode("utf-8")
    monkeypatch.setattr(scriptwriter.urllib.request, "urlopen", lambda req, timeout=2.5: _FakeResp(payload))

    agent = scriptwriter.ScriptwriterAgent(ollama_host="http://127.0.0.1:11434", model_name="missing:latest")
    assert agent._resolve_ollama_model() == "qwen2.5-coder:3b"


