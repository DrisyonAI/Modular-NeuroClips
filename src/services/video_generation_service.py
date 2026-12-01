"""
Video Generation Service and Model Adapter Architecture.
Provides modular, decoupled abstractions for:
- TextToVideo
- ImageToVideo
- ReferenceVideo
- ModelAdapter
Supports configurable model backends (Cloud AI Flux/SDXL, Reference Media Conforming, Diffusers, Procedural).
"""
import hashlib
import json
import os
import re
import math
import time
import shutil
import random
import subprocess
import urllib.error
import urllib.parse
import urllib.request
from abc import ABC, abstractmethod
from pathlib import Path
from typing import Optional, Dict, Any, Tuple

from PIL import Image, ImageDraw, ImageOps

from src.config import OUTPUT_DIR, ASSETS_DIR, get_resolution_dimensions
from src.pipeline import _load_ttf_font

_POLLINATIONS_SKIP_UNTIL = 0.0
_HTTP_USER_AGENT = (
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
    "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36"
)


def _http_get_bytes(url: str, headers: Optional[Dict[str, str]] = None, timeout: int = 20) -> bytes:
    """Download URL bytes with a standard browser User-Agent so CDNs don't reject Python-urllib."""
    req_headers = {"User-Agent": _HTTP_USER_AGENT, "Accept": "*/*"}
    if headers:
        req_headers.update(headers)
    req = urllib.request.Request(url, headers=req_headers)
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def _pexels_search(
    endpoint: str,
    query: str,
    width: int,
    height: int,
    pexels_key: str,
    per_page: int = 8,
) -> Dict[str, Any]:
    """Query Pexels photo or video search API and return parsed JSON."""
    orientation = "portrait" if height > width else ("square" if height == width else "landscape")
    url = f"https://api.pexels.com/{endpoint}?query={urllib.parse.quote(query)}&per_page={per_page}&orientation={orientation}"
    raw = _http_get_bytes(url, headers={"Authorization": pexels_key, "Accept": "application/json"}, timeout=12)
    return json.loads(raw.decode("utf-8"))


def _pick_best_pexels_item(
    items: list,
    target_w: int,
    target_h: int,
    query: str,
    used_ids: Optional[set] = None,
) -> Optional[Dict[str, Any]]:
    """Score Pexels photo/video candidates by orientation match, HD resolution, and non-duplication."""
    if not items:
        return None
    want_portrait = target_h > target_w
    q_terms = set(query.lower().split())
    best_item = None
    best_score = -1e9
    for rank, item in enumerate(items):
        item_id = item.get("id")
        if used_ids is not None and item_id in used_ids:
            continue
        iw = int(item.get("width") or target_w)
        ih = int(item.get("height") or target_h)
        dur = float(item.get("duration") or 6.0)
        is_portrait = ih > iw
        orient_score = 40.0 if (is_portrait == want_portrait) else -25.0
        min_side = min(iw, ih)
        res_score = 20.0 if min_side >= 720 else (-15.0 if min_side < 480 else 5.0)
        dur_score = 10.0 if 3.0 <= dur <= 20.0 else 0.0
        meta_text = f"{item.get('alt', '')} {item.get('url', '')}".lower()
        kw_hits = sum(1 for t in q_terms if len(t) > 2 and t in meta_text)
        score = orient_score + res_score + dur_score + (kw_hits * 8.0) - (rank * 1.5)
        if score > best_score:
            best_score = score
            best_item = item
    return best_item or items[0]


def _is_valid_image_bytes(raw: bytes) -> bool:
    if not raw or len(raw) < 1024:
        return False
    return (
        raw.startswith(b"\x89PNG\r\n\x1a\n")
        or raw.startswith(b"\xff\xd8\xff")
        or raw[:4] == b"RIFF"
    )


def _extract_stock_keywords(prompt: str, max_terms: int = 4) -> str:
    stop = {"a", "an", "the", "with", "and", "or", "for", "of", "in", "on", "to", "from", "cinematic", "scene", "ultra", "sharp", "4k", "8k", "high", "resolution"}
    words = [w.lower() for w in re.findall(r"[A-Za-z]{3,}", prompt or "") if w.lower() not in stop]
    return " ".join(words[:max_terms]) or "technology abstract"


class BaseModelAdapter(ABC):
    """Abstract interface for video generation model adapters."""

    @abstractmethod
    def generate_keyframe(
        self,
        prompt: str,
        reference_media_path: Optional[str] = None,
        width: int = 1280,
        height: int = 720,
        art_style: str = "Photorealistic 8K (Corporate / Tech)",
        scene_id: int = 1,
        job_id: str = "fresh",
        used_ids: Optional[set] = None,
    ) -> str:
        """Generates a keyframe image adhering to prompt and optional reference media."""
        pass

    @abstractmethod
    def generate_video_clip(
        self,
        keyframe_path: str,
        motion_prompt: str,
        duration_sec: float = 4.0,
        width: int = 1280,
        height: int = 720,
        reference_media_path: Optional[str] = None,
        motion_graphics: bool = True,
        scene_id: int = 1,
        job_id: str = "fresh"
    ) -> str:
        """Animates keyframe or reference video into a conformed MP4 clip."""
        pass


class ContextAdherentModelAdapter(BaseModelAdapter):
    """
    Production-grade model adapter prioritizing:
    1. Semantic prompt adherence (context, objects, concepts)
    2. Reference media continuity (user uploaded images/videos)
    3. Temporal consistency and smooth camera kinematics
    4. Reliable offline & cloud execution
    """

    def __init__(self, output_dir: Path = OUTPUT_DIR):
        self.output_dir = output_dir
        self.output_dir.mkdir(parents=True, exist_ok=True)

    def _conform_reference_image(
        self,
        ref_path: Path,
        target_path: Path,
        width: int,
        height: int
    ) -> bool:
        """
        Loads user-provided reference image, performs smart center-crop and resize
        to maintain aspect ratio without stretching, and saves to target_path.
        """
        try:
            with Image.open(ref_path) as img:
                img_rgb = img.convert("RGB")
                conformed = ImageOps.fit(
                    img_rgb,
                    (width, height),
                    method=Image.Resampling.LANCZOS,
                    centering=(0.5, 0.5)
                )
                conformed.save(target_path, "PNG")
                return target_path.exists() and target_path.stat().st_size > 500
        except Exception as e:
            print(f"[Reference Image Error] Failed to conform reference image ({e})")
            return False

    def _fetch_fal_flux_keyframe(
        self,
        prompt: str,
        output_path: Path,
        width: int,
        height: int,
    ) -> bool:
        """Synthesizes keyframe via Fal.ai FLUX.1 [schnell] when FAL_KEY is configured."""
        fal_key = os.getenv("FAL_KEY", "").strip()
        if not fal_key:
            return False
        try:
            payload = {
                "prompt": prompt[:600],
                "image_size": {"width": width, "height": height},
                "num_inference_steps": 4,
                "num_images": 1,
                "enable_safety_checker": True,
            }
            req = urllib.request.Request(
                "https://fal.run/fal-ai/flux/schnell",
                data=json.dumps(payload).encode("utf-8"),
                headers={
                    "Authorization": f"Key {fal_key}",
                    "Content-Type": "application/json",
                },
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=30) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            images = data.get("images") or []
            img_url = images[0].get("url") if images else None
            if not img_url:
                return False
            raw = _http_get_bytes(img_url, timeout=20)
            if _is_valid_image_bytes(raw):
                output_path.write_bytes(raw)
                return True
        except Exception as exc:
            print(f"[Fal FLUX Notice] Fallback from Fal API ({exc})")
        return False

    def _fetch_cloudflare_flux_keyframe(
        self,
        prompt: str,
        output_path: Path,
    ) -> bool:
        """Synthesizes keyframe via free-tier Cloudflare Workers AI FLUX.1 [schnell] when configured."""
        cf_account = os.getenv("CLOUDFLARE_ACCOUNT_ID", "").strip()
        cf_token = os.getenv("CLOUDFLARE_API_TOKEN", "").strip()
        if not (cf_account and cf_token):
            return False
        try:
            url = f"https://api.cloudflare.com/client/v4/accounts/{cf_account}/ai/run/@cf/blackforestlabs/flux-1-schnell"
            payload = json.dumps({"prompt": prompt[:600], "num_steps": 4}).encode("utf-8")
            req = urllib.request.Request(
                url,
                data=payload,
                headers={
                    "Authorization": f"Bearer {cf_token}",
                    "Content-Type": "application/json",
                    "User-Agent": _HTTP_USER_AGENT,
                },
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=25) as resp:
                raw = resp.read()
            if _is_valid_image_bytes(raw):
                output_path.write_bytes(raw)
                return True
            try:
                data = json.loads(raw.decode("utf-8"))
                b64 = (data.get("result") or {}).get("image")
                if b64:
                    import base64
                    decoded = base64.b64decode(b64)
                    if _is_valid_image_bytes(decoded):
                        output_path.write_bytes(decoded)
                        return True
            except Exception:
                pass
        except Exception as exc:
            print(f"[Cloudflare FLUX Notice] Fallback ({exc})")
        return False

    def _fetch_pexels_stock_photo(
        self,
        prompt: str,
        output_path: Path,
        width: int,
        height: int,
        used_ids: Optional[set] = None,
    ) -> bool:
        """Fetches cached HD stock photography via Pexels API when PEXELS_API_KEY is configured."""
        pexels_key = os.getenv("PEXELS_API_KEY", "").strip()
        if not pexels_key:
            return False
        query = _extract_stock_keywords(prompt)
        cache_dir = ASSETS_DIR / "stock_cache"
        cache_dir.mkdir(parents=True, exist_ok=True)
        try:
            data = _pexels_search("v1/search", query, width, height, pexels_key, per_page=8)
            photos = data.get("photos") or []
            chosen = _pick_best_pexels_item(photos, width, height, query, used_ids=used_ids)
            if not chosen:
                return False
            photo_id = chosen.get("id")
            if used_ids is not None and photo_id is not None:
                used_ids.add(photo_id)
            cached = cache_dir / f"pexels_{photo_id}_{width}x{height}.jpg"
            if cached.is_file() and cached.stat().st_size > 3000:
                return self._conform_reference_image(cached, output_path, width, height)
            src_url = (chosen.get("src") or {}).get("large2x") or (chosen.get("src") or {}).get("large")
            if not src_url:
                return False
            raw = _http_get_bytes(src_url, timeout=20)
            if _is_valid_image_bytes(raw):
                cached.write_bytes(raw)
                return self._conform_reference_image(cached, output_path, width, height)
        except Exception as exc:
            print(f"[Pexels Photo Notice] {exc}")
        return False

    def try_fetch_stock_broll_clip(
        self,
        prompt: str,
        output_clip_path: Path,
        duration_sec: float,
        width: int,
        height: int,
        trim_with_ffmpeg: bool = False,
        used_ids: Optional[set] = None,
    ) -> Optional[str]:
        """Downloads and caches HD stock MP4 B-roll from Pexels (or Pixabay) cleanly without forced FFmpeg re-encode."""
        pexels_key = os.getenv("PEXELS_API_KEY", "").strip()
        if not pexels_key:
            return None
        query = _extract_stock_keywords(prompt)
        cache_dir = ASSETS_DIR / "stock_cache"
        cache_dir.mkdir(parents=True, exist_ok=True)
        raw_vid = None
        try:
            data = _pexels_search("videos/search", query, width, height, pexels_key, per_page=8)
            videos = data.get("videos") or []
            chosen = _pick_best_pexels_item(videos, width, height, query, used_ids=used_ids)
            if not chosen:
                return None
            vid_id = chosen.get("id")
            if used_ids is not None and vid_id is not None:
                used_ids.add(vid_id)
            raw_vid = cache_dir / f"pexels_vid_{vid_id}_{width}x{height}.mp4"
            if not (raw_vid.is_file() and raw_vid.stat().st_size > 10_000):
                raw_files = [
                    vf for vf in (chosen.get("video_files") or [])
                    if vf.get("link") and vf.get("file_type", "video/mp4") == "video/mp4"
                ] or (chosen.get("video_files") or [])
                vfiles = sorted(
                    raw_files,
                    key=lambda vf: abs((vf.get("width") or 1280) - width),
                )
                link = vfiles[0].get("link") if vfiles else None
                if not link:
                    return None
                raw = _http_get_bytes(link, timeout=30)
                if raw and len(raw) > 10_000:
                    raw_vid.write_bytes(raw)
        except Exception as exc:
            print(f"[Pexels Video Notice] {exc}")
            return None

        if raw_vid and raw_vid.is_file() and raw_vid.stat().st_size > 10_000:
            if not trim_with_ffmpeg:
                return str(raw_vid)
            dur_str = f"{max(1.0, float(duration_sec)):.2f}"
            res = subprocess.run(
                [
                    "ffmpeg", "-y", "-stream_loop", "-1", "-i", str(raw_vid.resolve()),
                    "-t", dur_str,
                    "-vf", f"scale={width}:{height}:force_original_aspect_ratio=increase,crop={width}:{height},fps=30,format=yuv420p",
                    "-c:v", "libx264", "-preset", "fast", "-crf", "22", "-an",
                    str(output_clip_path),
                ],
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
            )
            if res.returncode == 0 and output_clip_path.is_file() and output_clip_path.stat().st_size > 1024:
                return str(output_clip_path)
        return None

    def _fetch_cloud_keyframe(
        self,
        prompt: str,
        output_path: Path,
        width: int = 1280,
        height: int = 720,
        art_style: str = "",
        used_ids: Optional[set] = None,
    ) -> bool:
        """
        Fetches contextually adherent visual keyframe matching the prompt:
        Fal FLUX Schnell (if FAL_KEY) -> Cloudflare FLUX Schnell (free tier) -> Pexels Stock Photo (if PEXELS_API_KEY) -> Pollinations Flux/Turbo.
        Validates magic image bytes so HTML error pages never slip through.
        """
        clean_prompt = prompt.strip()
        if art_style and art_style.lower() not in clean_prompt.lower():
            enriched_prompt = f"{clean_prompt}, {art_style}, ultra sharp, high resolution, detailed composition"
        else:
            enriched_prompt = f"{clean_prompt}, ultra sharp, high resolution, detailed composition"

        if self._fetch_fal_flux_keyframe(enriched_prompt, output_path, width, height):
            return True
        if self._fetch_cloudflare_flux_keyframe(enriched_prompt, output_path):
            return True
        if self._fetch_pexels_stock_photo(clean_prompt, output_path, width, height, used_ids=used_ids):
            return True

        encoded = urllib.parse.quote(enriched_prompt[:380])
        seed = random.randint(1000, 999999)
        urls = [
            f"https://image.pollinations.ai/prompt/{encoded}?width={width}&height={height}&model=flux&nologo=true&seed={seed}",
            f"https://image.pollinations.ai/prompt/{encoded}?width={width}&height={height}&model=turbo&nologo=true&seed={seed}"
        ]

        global _POLLINATIONS_SKIP_UNTIL
        if time.monotonic() < _POLLINATIONS_SKIP_UNTIL:
            return False

        for u in urls:
            try:
                req = urllib.request.Request(
                    u,
                    headers={
                        "User-Agent": "Mozilla/5.0 Modular-NeuroClips/2.7",
                        "Accept": "image/webp,image/png,image/*;q=0.8"
                    }
                )
                with urllib.request.urlopen(req, timeout=20) as resp:
                    if resp.status == 200:
                        content = resp.read()
                        if _is_valid_image_bytes(content):
                            output_path.write_bytes(content)
                            return True
            except urllib.error.HTTPError as exc:
                if exc.code in (401, 402, 403):
                    print(f"[Cloud Keyframe Notice] Pollinations unavailable (HTTP {exc.code}); tripping 5m circuit breaker.")
                    _POLLINATIONS_SKIP_UNTIL = time.monotonic() + 300.0
                    break
                print(f"[Cloud Keyframe Warning] Retry on {exc}")
                time.sleep(0.4)
            except Exception as exc:
                print(f"[Cloud Keyframe Warning] Retry on {exc}")
                time.sleep(0.4)
        return False

    def _create_procedural_keyframe(
        self,
        prompt: str,
        output_path: Path,
        width: int = 1280,
        height: int = 720,
        title: str = "Scene Visualization"
    ) -> str:
        """
        Creates a clean obsidian motion-ready visual card with TrueType fonts
        when external synthesis APIs are unavailable.
        """
        img = Image.new("RGB", (width, height), (9, 13, 22))
        draw = ImageDraw.Draw(img)

        for y in range(height):
            t = y / max(1, height)
            r = int(9 + t * 14)
            g = int(13 + t * 24)
            b = int(22 + t * 48)
            draw.line([(0, y), (width, y)], fill=(r, g, b))

        pad = max(32, int(min(width, height) * 0.06))
        accent_w = max(4, int(width * 0.004))
        draw.rectangle([(pad, pad), (pad + accent_w, pad + int(height * 0.16))], fill=(56, 189, 248))

        font_title = _load_ttf_font(max(24, int(height * 0.048)), bold=True)
        font_body = _load_ttf_font(max(16, int(height * 0.028)), bold=False)

        headline = (title or "Visual Concept").strip()[:64]
        draw.text((pad + accent_w + 18, pad + 6), headline, fill=(248, 250, 252), font=font_title)

        prompt_words = prompt.strip().split()
        lines = []
        curr = []
        max_chars = max(28, int(width / 22))
        for w in prompt_words[:40]:
            if len(" ".join(curr + [w])) > max_chars:
                lines.append(" ".join(curr))
                curr = [w]
            else:
                curr.append(w)
        if curr:
            lines.append(" ".join(curr))

        y_offset = pad + int(height * 0.11)
        for line in lines[:4]:
            draw.text((pad + accent_w + 18, y_offset), line, fill=(148, 163, 184), font=font_body)
            y_offset += max(26, int(height * 0.045))

        img.save(output_path)
        return str(output_path)

    def generate_keyframe(
        self,
        prompt: str,
        reference_media_path: Optional[str] = None,
        width: int = 1280,
        height: int = 720,
        art_style: str = "Photorealistic 8K (Corporate / Tech)",
        scene_id: int = 1,
        job_id: str = "fresh",
        used_ids: Optional[set] = None,
    ) -> str:
        keyframe_path = self.output_dir / f"scene_{scene_id}_{job_id}_keyframe.png"

        # 1. Reference Media Priority
        if reference_media_path:
            ref = Path(reference_media_path)
            if not ref.is_absolute():
                cand1 = self.output_dir / ref.name
                cand2 = ASSETS_DIR / ref.name
                if cand1.exists():
                    ref = cand1
                elif cand2.exists():
                    ref = cand2

            if ref.exists() and ref.is_file():
                ext = ref.suffix.lower()
                if ext in [".jpg", ".jpeg", ".png", ".webp", ".bmp"]:
                    print(f"[Reference Image] Conforming user reference: {ref.name} -> {width}x{height}")
                    if self._conform_reference_image(ref, keyframe_path, width, height):
                        return str(keyframe_path)
                elif ext in [".mp4", ".mov", ".mkv", ".webm"]:
                    print(f"[Reference Video] Extracting keyframe thumbnail from: {ref.name}")
                    cmd = [
                        "ffmpeg", "-y",
                        "-i", str(ref.resolve()),
                        "-ss", "00:00:00.500",
                        "-vframes", "1",
                        "-vf", f"scale={width}:{height}:force_original_aspect_ratio=decrease,pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:color=black",
                        str(keyframe_path)
                    ]
                    subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                    if keyframe_path.exists() and keyframe_path.stat().st_size > 500:
                        return str(keyframe_path)

        # 2. Semantic Prompt Generation via Cloud AI
        if prompt and prompt.strip():
            print(f"[TextToImage] Synthesizing context-aware keyframe for: '{prompt[:60]}...'")
            if self._fetch_cloud_keyframe(prompt, keyframe_path, width=width, height=height, art_style=art_style, used_ids=used_ids):
                return str(keyframe_path)

        # 3. Procedural Fallback
        self._create_procedural_keyframe(
            prompt or "Visual Scene Context",
            keyframe_path,
            width=width,
            height=height,
            title=f"Scene #{scene_id}"
        )
        return str(keyframe_path)

    def generate_video_clip(
        self,
        keyframe_path: str,
        motion_prompt: str,
        duration_sec: float = 4.0,
        width: int = 1280,
        height: int = 720,
        reference_media_path: Optional[str] = None,
        motion_graphics: bool = True,
        scene_id: int = 1,
        job_id: str = "fresh"
    ) -> str:
        clip_path = self.output_dir / f"clip_{scene_id}_{job_id}.mp4"
        duration_sec = max(1.0, float(duration_sec))
        dur_str = f"{duration_sec:.2f}"

        # 1. If reference is an existing video, conform it directly
        if reference_media_path:
            ref = Path(reference_media_path)
            if not ref.is_absolute():
                cand1 = self.output_dir / ref.name
                cand2 = ASSETS_DIR / ref.name
                if cand1.exists():
                    ref = cand1
                elif cand2.exists():
                    ref = cand2

            if ref.exists() and ref.suffix.lower() in [".mp4", ".mov", ".mkv", ".webm"]:
                print(f"[Reference Video Clip] Normalizing user video: {ref.name} ({duration_sec}s)")
                cmd = [
                    "ffmpeg", "-y",
                    "-stream_loop", "-1",
                    "-i", str(ref.resolve()),
                    "-t", dur_str,
                    "-vf", f"scale={width}:{height}:force_original_aspect_ratio=decrease,pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1",
                    "-c:v", "libx264",
                    "-pix_fmt", "yuv420p",
                    "-preset", "fast",
                    "-an",
                    str(clip_path)
                ]
                subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                if clip_path.exists() and clip_path.stat().st_size > 1000:
                    return str(clip_path)

        # 2. Image-To-Video Animation from Keyframe
        kf = Path(keyframe_path)
        if not kf.exists():
            raise FileNotFoundError(f"Keyframe image not found: {keyframe_path}")

        # Static loop if motion graphics is disabled
        if not motion_graphics:
            cmd = [
                "ffmpeg", "-y",
                "-loop", "1",
                "-i", str(kf.resolve()),
                "-t", dur_str,
                "-vf", f"scale={width}:{height}:force_original_aspect_ratio=decrease,pad={width}:{height}:(ow-iw)/2:(oh-ih)/2:color=black,setsar=1",
                "-c:v", "libx264",
                "-pix_fmt", "yuv420p",
                "-preset", "ultrafast",
                "-an",
                str(clip_path)
            ]
            subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
            return str(clip_path)

        # Dynamic cinematic motion (Ken Burns pan/zoom aligned to 30fps)
        fps = 30
        total_frames = max(30, int(round(duration_sec * fps)))

        m_lower = (motion_prompt or "").lower()
        if "zoom" in m_lower or "push" in m_lower or "in" in m_lower:
            zoom_expr = f"zoompan=z='min(zoom+0.0015,1.25)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={total_frames}:s={width}x{height}:fps={fps}"
        elif "pan" in m_lower or "track" in m_lower or "lateral" in m_lower:
            zoom_expr = f"zoompan=z='1.12':x='if(lte(on,1),(iw-iw/zoom)/2,x+0.5)':y='ih/2-(ih/zoom/2)':d={total_frames}:s={width}x{height}:fps={fps}"
        else:
            zoom_expr = f"zoompan=z='min(zoom+0.0010,1.18)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d={total_frames}:s={width}x{height}:fps={fps}"

        cmd = [
            "ffmpeg", "-y",
            "-loop", "1",
            "-i", str(kf.resolve()),
            "-vf", zoom_expr,
            "-t", dur_str,
            "-c:v", "libx264",
            "-pix_fmt", "yuv420p",
            "-preset", "fast",
            "-an",
            str(clip_path)
        ]
        res = subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        if res.returncode == 0 and clip_path.exists() and clip_path.stat().st_size > 1000:
            return str(clip_path)

        # Fallback to static clip
        cmd_fallback = [
            "ffmpeg", "-y",
            "-loop", "1",
            "-i", str(kf.resolve()),
            "-t", dur_str,
            "-vf", f"scale={width}:{height}",
            "-c:v", "libx264",
            "-pix_fmt", "yuv420p",
            "-preset", "ultrafast",
            "-an",
            str(clip_path)
        ]
        subprocess.run(cmd_fallback, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        return str(clip_path)


class VideoGenerationService:
    """
    Unified Orchestrator for Video Generation.
    Provides decoupled methods for:
    - text_to_video
    - image_to_video
    - reference_video
    Supports runtime model adapter swapping.
    """

    def __init__(self, adapter: Optional[BaseModelAdapter] = None):
        self.adapter = adapter or ContextAdherentModelAdapter()

    def set_adapter(self, adapter: BaseModelAdapter) -> None:
        """Sets a new model generation adapter."""
        self.adapter = adapter

    def get_adapter(self) -> BaseModelAdapter:
        return self.adapter

    def text_to_video(
        self,
        prompt: str,
        duration_sec: float = 4.0,
        resolution: str = "16:9_hd",
        art_style: str = "Photorealistic 8K (Corporate / Tech)",
        motion_prompt: str = "Slow cinematic camera pan",
        scene_id: int = 1,
        job_id: str = "fresh",
        motion_graphics: bool = True
    ) -> Tuple[str, str]:
        """
        Executes Text-to-Video generation adhering to the prompt semantic context.
        Returns (keyframe_path, clip_path).
        """
        width, height = get_resolution_dimensions(resolution)
        keyframe_path = self.adapter.generate_keyframe(
            prompt=prompt,
            reference_media_path=None,
            width=width,
            height=height,
            art_style=art_style,
            scene_id=scene_id,
            job_id=job_id
        )
        clip_path = self.adapter.generate_video_clip(
            keyframe_path=keyframe_path,
            motion_prompt=motion_prompt,
            duration_sec=duration_sec,
            width=width,
            height=height,
            reference_media_path=None,
            motion_graphics=motion_graphics,
            scene_id=scene_id,
            job_id=job_id
        )
        return (keyframe_path, clip_path)

    def image_to_video(
        self,
        reference_image_path: str,
        prompt: str = "",
        duration_sec: float = 4.0,
        resolution: str = "16:9_hd",
        art_style: str = "Photorealistic 8K (Corporate / Tech)",
        motion_prompt: str = "Slow cinematic camera pan",
        scene_id: int = 1,
        job_id: str = "fresh",
        motion_graphics: bool = True
    ) -> Tuple[str, str]:
        """
        Executes Image-to-Video generation using the uploaded image as the visual reference.
        Returns (keyframe_path, clip_path).
        """
        width, height = get_resolution_dimensions(resolution)
        keyframe_path = self.adapter.generate_keyframe(
            prompt=prompt,
            reference_media_path=reference_image_path,
            width=width,
            height=height,
            art_style=art_style,
            scene_id=scene_id,
            job_id=job_id
        )
        clip_path = self.adapter.generate_video_clip(
            keyframe_path=keyframe_path,
            motion_prompt=motion_prompt,
            duration_sec=duration_sec,
            width=width,
            height=height,
            reference_media_path=reference_image_path,
            motion_graphics=motion_graphics,
            scene_id=scene_id,
            job_id=job_id
        )
        return (keyframe_path, clip_path)

    def reference_media_to_video(
        self,
        reference_media_path: str,
        prompt: str = "",
        duration_sec: float = 4.0,
        resolution: str = "16:9_hd",
        art_style: str = "Photorealistic 8K (Corporate / Tech)",
        motion_prompt: str = "Slow cinematic push-in",
        scene_id: int = 1,
        job_id: str = "fresh",
        motion_graphics: bool = True
    ) -> Tuple[str, str]:
        """
        Executes reference media video generation (image or video input).
        Returns (keyframe_path, clip_path).
        """
        width, height = get_resolution_dimensions(resolution)
        keyframe_path = self.adapter.generate_keyframe(
            prompt=prompt,
            reference_media_path=reference_media_path,
            width=width,
            height=height,
            art_style=art_style,
            scene_id=scene_id,
            job_id=job_id
        )
        clip_path = self.adapter.generate_video_clip(
            keyframe_path=keyframe_path,
            motion_prompt=motion_prompt,
            duration_sec=duration_sec,
            width=width,
            height=height,
            reference_media_path=reference_media_path,
            motion_graphics=motion_graphics,
            scene_id=scene_id,
            job_id=job_id
        )
        return (keyframe_path, clip_path)


# Global singleton instance
video_gen_service = VideoGenerationService()
