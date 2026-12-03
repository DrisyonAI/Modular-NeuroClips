import json
import shutil
import subprocess
from pathlib import Path
from typing import List, Dict, Any, Optional
from src.config import OUTPUT_DIR, ASSETS_DIR, RENDER_WIDTH, RENDER_HEIGHT

REMOTION_DIR = Path(__file__).resolve().parent.parent / "remotion"

def is_remotion_available() -> bool:
    """Checks if Node.js and Remotion packages are installed and available."""
    if not (REMOTION_DIR / "package.json").exists():
        return False
    if not (REMOTION_DIR / "node_modules").exists():
        return False
    return shutil.which("npx") is not None or shutil.which("node") is not None


def is_remotion_bundle_ready() -> bool:
    """Checks whether a pre-built Remotion bundle exists under remotion/build/."""
    return (REMOTION_DIR / "build" / "index.html").is_file()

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
    avatar_persona: str = "maya_fintech",
    theme_preset: str = "digital_grid",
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
    use_prebundle = is_remotion_bundle_ready()
    entry_target = "build" if use_prebundle else "src/index.ts"
    stage_base = (REMOTION_DIR / "build" / "public") if use_prebundle else (REMOTION_DIR / "public")
    stage_dir = stage_base / "renders" / job_slug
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
        ef = sc_copy.get("end_frame_path")
        if ef and Path(ef).is_file():
            ef_p = Path(ef)
            edest = f"ef_{idx}_{ef_p.name}"
            shutil.copy2(ef_p, stage_dir / edest)
            sc_copy["end_frame_path"] = f"renders/{job_slug}/{edest}"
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

    # Optional custom sprite pack (assets_library/avatars/<persona>/{idle,talking,excited,pointing,thinking}.png)
    mascot_sprites: Dict[str, str] = {}
    if avatar_persona and avatar_layout != "none":
        sprite_dir = ASSETS_DIR / "avatars" / avatar_persona
        if sprite_dir.is_dir():
            for pose in ("idle", "talking", "excited", "pointing", "thinking"):
                for ext in (".png", ".webp"):
                    cand = sprite_dir / f"{pose}{ext}"
                    if cand.is_file():
                        staged_pose = _stage_file(str(cand), f"pose_{pose}")
                        if staged_pose:
                            mascot_sprites[pose] = staged_pose
                        break

    total_duration_sec = sum(float(sc.get("duration_seconds", 4.0) or 4.0) for sc in staged_scenes) + 2.0
    render_timeout = max(180, int(total_duration_sec * 8) + 60)

    props_data = {
        "title": title,
        "artStylePreset": art_style_preset,
        "scenes": staged_scenes,
        "audioPath": staged_audio,
        "avatarPath": staged_avatar,
        "avatarLayout": avatar_layout,
        "avatarPersona": avatar_persona,
        "themePreset": theme_preset,
        "mascotSprites": mascot_sprites,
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
        entry_target,
        "MainVideo",
        str(final_output_path.resolve()),
        f"--props={props_file.resolve()}",
        f"--width={width}",
        f"--height={height}",
        "--overwrite",
    ]
    has_clip_audio = any(sc.get("keepOriginalAudio") and sc.get("videoUrl") for sc in staged_scenes)
    if not staged_audio and not staged_bgm and not staged_sfx and not has_clip_audio:
        cmd.append("--muted")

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
