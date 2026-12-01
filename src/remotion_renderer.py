import json
import shutil
import subprocess
from pathlib import Path
from typing import List, Dict, Any, Optional
from src.config import OUTPUT_DIR, RENDER_WIDTH, RENDER_HEIGHT

REMOTION_DIR = Path(__file__).resolve().parent.parent / "remotion"

def is_remotion_available() -> bool:
    """Checks if Node.js and Remotion packages are installed and available."""
    if not (REMOTION_DIR / "package.json").exists():
        return False
    if not (REMOTION_DIR / "node_modules").exists():
        return False
    return shutil.which("npx") is not None or shutil.which("node") is not None

def render_with_remotion(
    title: str,
    art_style_preset: str,
    scenes: List[Dict[str, Any]],
    output_filename: str = "final_production_remotion.mp4",
    audio_path: Optional[str] = None,
    width: int = RENDER_WIDTH,
    height: int = RENDER_HEIGHT,
    burn_subtitles: bool = True,
    avatar_image_path: Optional[str] = None,
    avatar_layout: str = "pip_bottom_right",
    bgm_path: Optional[str] = None,
    sfx_path: Optional[str] = None,
    clip_paths: Optional[List[str]] = None,
) -> str:
    """
    Renders dynamic multi-layer scene sequences using Remotion React video engine.
    Stages local assets (keyframes, MP4 clips, audio, avatar, BGM) into public/renders/
    and sets a duration-scaled render timeout.
    """
    final_output_path = OUTPUT_DIR / output_filename
    job_slug = Path(output_filename).stem
    stage_dir = REMOTION_DIR / "public" / "renders" / job_slug
    stage_dir.mkdir(parents=True, exist_ok=True)

    staged_scenes = []
    for idx, sc in enumerate(scenes):
        sc_copy = dict(sc)
        kf = sc_copy.get("keyframe_path")
        if kf and Path(kf).is_file():
            kf_p = Path(kf)
            dest_name = f"kf_{idx}_{kf_p.name}"
            shutil.copy2(kf_p, stage_dir / dest_name)
            sc_copy["keyframe_path"] = f"renders/{job_slug}/{dest_name}"
        clip_src = sc_copy.get("clip_path") or (clip_paths[idx] if clip_paths and idx < len(clip_paths) else None)
        if clip_src and Path(clip_src).is_file() and Path(clip_src).stat().st_size > 1024:
            cp = Path(clip_src)
            cdest = f"clip_{idx}_{cp.name}"
            shutil.copy2(cp, stage_dir / cdest)
            sc_copy["clip_path"] = f"renders/{job_slug}/{cdest}"
        staged_scenes.append(sc_copy)

    def _stage_file(src_path: Optional[str], prefix: str) -> str:
        if src_path and Path(src_path).is_file() and Path(src_path).stat().st_size > 100:
            p = Path(src_path)
            name = f"{prefix}_{p.name}"
            shutil.copy2(p, stage_dir / name)
            return f"renders/{job_slug}/{name}"
        return ""

    staged_audio = _stage_file(audio_path, "audio")
    staged_avatar = _stage_file(avatar_image_path, "avatar") if avatar_layout != "none" else ""
    staged_bgm = _stage_file(bgm_path, "bgm")
    staged_sfx = _stage_file(sfx_path, "sfx")

    total_duration_sec = sum(float(sc.get("duration_seconds", 4.0) or 4.0) for sc in staged_scenes) + 2.0
    render_timeout = max(180, int(total_duration_sec * 8) + 60)

    props_data = {
        "title": title,
        "artStylePreset": art_style_preset,
        "scenes": staged_scenes,
        "audioPath": staged_audio,
        "avatarPath": staged_avatar,
        "avatarLayout": avatar_layout,
        "burnSubtitles": bool(burn_subtitles),
        "bgmPath": staged_bgm,
        "sfxPath": staged_sfx,
        "width": width,
        "height": height,
    }

    props_file = OUTPUT_DIR / f"remotion_props_{job_slug}.json"
    with open(props_file, "w", encoding="utf-8") as f:
        json.dump(props_data, f, indent=2)

    cmd = [
        "npx", "remotion", "render",
        "src/index.ts",
        "MainVideo",
        str(final_output_path.resolve()),
        f"--props={props_file.resolve()}",
        f"--width={width}",
        f"--height={height}",
        "--overwrite",
    ]

    try:
        result = subprocess.run(
            cmd,
            cwd=str(REMOTION_DIR),
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            timeout=render_timeout,
        )

        if result.returncode != 0:
            raise RuntimeError(f"Remotion render failed: {result.stderr or result.stdout}")
    finally:
        shutil.rmtree(stage_dir, ignore_errors=True)
        props_file.unlink(missing_ok=True)

    return str(final_output_path)
