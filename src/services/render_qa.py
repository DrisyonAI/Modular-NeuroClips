"""
Post-render media normalization & verification gate.
Applies audio-only -14 LUFS loudness normalization (-c:v copy) and validates rendered MP4s with ffprobe.
"""
import json
import re
import shutil
import subprocess
from pathlib import Path
from typing import Any, Dict, Optional, Union


def normalize_video_loudness(
    video_path: Union[str, Path],
    target_i: float = -14.0,
    target_tp: float = -1.5,
    target_lra: float = 11.0,
) -> bool:
    """
    Audio-only -14 LUFS loudness normalization preserving the video bitstream untouched (-c:v copy).
    Returns True when normalized safely, False if skipped/unavailable.
    """
    src = Path(video_path)
    if not src.is_file() or src.stat().st_size < 10_000 or not shutil.which("ffmpeg"):
        return False

    tmp = src.with_name(f".norm_{src.name}")
    try:
        proc = subprocess.run(
            [
                "ffmpeg",
                "-y",
                "-i",
                str(src),
                "-c:v",
                "copy",
                "-af",
                f"loudnorm=I={target_i}:TP={target_tp}:LRA={target_lra}",
                "-c:a",
                "aac",
                "-b:a",
                "192k",
                "-movflags",
                "+faststart",
                str(tmp),
            ],
            capture_output=True,
            text=True,
            timeout=60,
        )
        if proc.returncode == 0 and tmp.is_file() and tmp.stat().st_size > 10_000:
            shutil.move(str(tmp), str(src))
            return True
    except Exception:
        pass
    finally:
        tmp.unlink(missing_ok=True)
    return False


def _measure_integrated_lufs(path: Path) -> Optional[float]:
    if not shutil.which("ffmpeg"):
        return None
    try:
        proc = subprocess.run(
            ["ffmpeg", "-nostats", "-i", str(path), "-af", "ebur128=framelog=quiet", "-f", "null", "-"],
            capture_output=True,
            text=True,
            timeout=25,
        )
        matches = re.findall(r"I:\s*(-?\d+(?:\.\d+)?)\s*LUFS", proc.stderr or "")
        if matches:
            return round(float(matches[-1]), 2)
    except Exception:
        pass
    return None


def verify_rendered_video(
    video_path: Union[str, Path],
    expected_min_dur: float = 1.0,
    expect_audio: bool = True,
) -> Dict[str, Any]:
    """
    Runs ffprobe on a rendered MP4 to verify video stream integrity, expected duration,
    and audio stream presence/sync. Raises RuntimeError on broken outputs.
    """
    path = Path(video_path)
    if not path.is_file() or path.stat().st_size < 10_000:
        raise RuntimeError(f"Render QA failed: output missing or too small ({path})")

    proc = subprocess.run(
        [
            "ffprobe",
            "-v",
            "error",
            "-show_entries",
            "stream=codec_type,codec_name,width,height,r_frame_rate,duration",
            "-show_entries",
            "format=duration,size",
            "-of",
            "json",
            str(path),
        ],
        capture_output=True,
        text=True,
        timeout=20,
    )
    if proc.returncode != 0:
        raise RuntimeError(f"Render QA failed: ffprobe exited {proc.returncode}: {proc.stderr.strip()}")

    data = json.loads(proc.stdout or "{}")
    streams = data.get("streams") or []
    fmt = data.get("format") or {}
    v_stream = next((s for s in streams if s.get("codec_type") == "video"), None)
    a_stream = next((s for s in streams if s.get("codec_type") == "audio"), None)

    if not v_stream:
        raise RuntimeError("Render QA failed: missing video stream")

    width = int(v_stream.get("width") or 0)
    height = int(v_stream.get("height") or 0)
    if width <= 0 or height <= 0:
        raise RuntimeError(f"Render QA failed: invalid dimensions {width}x{height}")

    fmt_dur = float(fmt.get("duration") or v_stream.get("duration") or 0.0)
    if fmt_dur < max(0.5, expected_min_dur * 0.7):
        raise RuntimeError(
            f"Render QA failed: output truncated ({fmt_dur:.2f}s < expected ~{expected_min_dur:.2f}s)"
        )

    if expect_audio and not a_stream:
        raise RuntimeError("Render QA failed: missing audio stream")

    if a_stream and v_stream.get("duration") and a_stream.get("duration"):
        v_dur = float(v_stream["duration"])
        a_dur = float(a_stream["duration"])
        if abs(v_dur - a_dur) > 2.5:
            raise RuntimeError(
                f"Render QA failed: A/V stream duration drift {abs(v_dur - a_dur):.2f}s exceeds 2.5s"
            )

    lufs = _measure_integrated_lufs(path) if a_stream else None

    return {
        "ok": True,
        "width": width,
        "height": height,
        "duration_sec": round(fmt_dur, 3),
        "size_bytes": int(fmt.get("size") or path.stat().st_size),
        "codec_video": v_stream.get("codec_name"),
        "codec_audio": a_stream.get("codec_name") if a_stream else None,
        "r_frame_rate": v_stream.get("r_frame_rate"),
        "integrated_lufs": lufs,
    }
