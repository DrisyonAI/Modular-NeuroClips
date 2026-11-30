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
    height: int = RENDER_HEIGHT
) -> str:
    """
    Renders dynamic multi-layer scene sequences using Remotion React video engine.

    `width`/`height` come from the job's resolution profile. They were previously
    fixed at RENDER_WIDTH x RENDER_HEIGHT, so this engine ignored the requested
    aspect ratio exactly as the FFmpeg path did.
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
        staged_scenes.append(sc_copy)

    staged_audio = ""
    if audio_path and Path(audio_path).is_file():
        aud_p = Path(audio_path)
        aud_name = f"audio_{aud_p.name}"
        shutil.copy2(aud_p, stage_dir / aud_name)
        staged_audio = f"renders/{job_slug}/{aud_name}"

    props_data = {
        "title": title,
        "artStylePreset": art_style_preset,
        "scenes": staged_scenes,
        "audioPath": staged_audio,
        # The composition needs the canvas too, so React layers lay out against the
        # real frame instead of assuming 16:9.
        "width": width,
        "height": height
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
        "--overwrite"
    ]

    try:
        result = subprocess.run(
            cmd,
            cwd=str(REMOTION_DIR),
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            timeout=180
        )

        if result.returncode != 0:
            raise RuntimeError(f"Remotion render failed: {result.stderr or result.stdout}")
    finally:
        shutil.rmtree(stage_dir, ignore_errors=True)

    return str(final_output_path)
