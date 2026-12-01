"""
Autonomous Director Decision Engine.
Analyzes script beats, aspect ratio, persona type, and visual keywords to assign
non-repetitive scene archetypes, named designer themes, mandatory avatar/full-screen
rotation, mascot poses, and camera FX.
"""
import re
from typing import Any, Dict, List


_STAT_RE = re.compile(
    r"(?:₹|[$€])\s?\d[\d,.]*\s?(?:L\+|Lakhs?\+?|K\+|M\+|Cr\+?)?|\b\d{2,4}\+|%",
    re.IGNORECASE,
)

_CRITICAL_TOKEN_RE = re.compile(
    r"(?:₹|[$€])\s?\d[\d,.]*\s?(?:L\+|Lakhs?\+?|K\+|M\+|Cr\+?)?"
    r"|\b\d{2,4}\+"
    r"|\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2}(?:[–-]\d{1,2})?(?:,\s*\d{4})?"
    r"|\b\d+(?:\.\d+)?%",
    re.IGNORECASE,
)

# Adapted from battle-tested editorial design systems (zero paid API lock-in)
DESIGN_THEMES: Dict[str, Dict[str, Any]] = {
    "deconstructed": {
        "id": "deconstructed",
        "label": "Deconstructed (Brody • High Energy Tech)",
        "mood": "Urgent, industrial, hackathon & product drops",
        "transition": "white_flash",
    },
    "swiss_pulse": {
        "id": "swiss_pulse",
        "label": "Swiss Pulse (Müller-Brockmann • Data & Analytics)",
        "mood": "Clinical, sharp grid, stat & SAP business cases",
        "transition": "grid_wipe",
    },
    "digital_grid": {
        "id": "digital_grid",
        "label": "Digital Grid (Crouwel • Engineering & AI)",
        "mood": "Systematic, futuristic teal telemetry",
        "transition": "grid_wipe",
    },
    "maximalist_type": {
        "id": "maximalist_type",
        "label": "Maximalist Type (Scher • Launches & Social)",
        "mood": "Loud kinetic display, rapid impact cuts",
        "transition": "snap_cut",
    },
    "velvet_standard": {
        "id": "velvet_standard",
        "label": "Velvet Standard (Vignelli • Executive & Story)",
        "mood": "Refined studio contrast, soft dissolves",
        "transition": "dissolve",
    },
}


def resolve_theme_preset(art_style: str = "", explicit_theme: str = "") -> str:
    """Resolve an art_style or theme identifier to one of our 5 designer Remotion themes."""
    clean_explicit = (explicit_theme or "").strip().lower()
    if clean_explicit in DESIGN_THEMES:
        return clean_explicit
    s = (art_style or "").strip().lower()
    for key in DESIGN_THEMES:
        if key in s or DESIGN_THEMES[key]["label"].split("(")[0].strip().lower() in s:
            return key
    if any(k in s for k in ("neon", "cyber", "anime", "dark", "pulse")):
        return "deconstructed"
    if any(k in s for k in ("data", "fintech", "hologram", "vector", "minimalist")):
        return "swiss_pulse"
    if any(k in s for k in ("corporate", "blueprint", "isometric", "tech")):
        return "digital_grid"
    if any(k in s for k in ("bold", "vibrant", "pixar")):
        return "maximalist_type"
    return "velvet_standard" if "cinematic" in s else "digital_grid"


def extract_critical_text(scene: Dict[str, Any]) -> List[str]:
    """Preserve literal numbers, prizes, dates & percentages verbatim on screen."""
    existing = scene.get("critical_text")
    if isinstance(existing, list) and existing:
        return [str(x).strip() for x in existing if str(x).strip()][:4]
    raw = f"{scene.get('title', '')} {scene.get('narration', '')}"
    found = [m.strip() for m in _CRITICAL_TOKEN_RE.findall(raw) if m.strip()]
    deduped: List[str] = []
    seen = set()
    for token in found:
        norm = token.lower()
        if norm not in seen:
            seen.add(norm)
            deduped.append(token)
    return deduped[:4]


def _infer_archetype(
    scene: Dict[str, Any],
    idx: int,
    total: int,
    prev_archetype: str,
) -> str:
    explicit = str(scene.get("archetype") or "").strip().lower()
    if explicit in {"hook", "stat", "pills", "cta", "workflow"}:
        return explicit

    title = str(scene.get("title") or "").strip()
    narration = str(scene.get("narration") or "").strip()
    combined = f"{title} {narration}"

    if idx == 0:
        return "hook"
    if idx == total - 1 and total >= 2:
        return "cta"
    if _STAT_RE.search(combined) and prev_archetype != "stat":
        return "stat"
    if any(sep in title for sep in ("•", "|", ",")) and prev_archetype != "pills":
        return "pills"
    return "workflow" if prev_archetype != "workflow" else "pills"


def _infer_emotion(scene: Dict[str, Any], archetype: str) -> str:
    explicit = str(scene.get("mascot_emotion") or "").strip().lower()
    if explicit in {"neutral", "excited", "pointing", "thinking"}:
        return explicit

    narration = str(scene.get("narration") or "")
    if archetype in {"pills", "cta"}:
        return "pointing"
    if archetype in {"hook", "stat"} or "!" in narration:
        return "excited"
    if "?" in narration:
        return "thinking"
    return "neutral"


def _infer_mascot_layout(
    scene: Dict[str, Any],
    idx: int,
    total: int,
    archetype: str,
    avatar_persona: str,
    avatar_layout: str,
) -> str:
    if avatar_layout == "none":
        return "hidden"
    explicit = str(scene.get("mascot_layout") or "").strip().lower()
    if explicit in {"hero_spotlight", "pip_corner", "hidden"}:
        return explicit
    if str(scene.get("output_type") or "").lower() == "slide":
        return "hidden"

    is_anime = str(avatar_persona or "").startswith("anime_")
    if not is_anime:
        return "hidden"

    # Mandatory A-Roll / Full-Screen Motion-Graphics rotation:
    # Step presenter off middle data/stat scenes (>= 3 scenes) so full-screen motion graphics shine
    if total >= 3 and 0 < idx < total - 1 and archetype in {"stat", "workflow"}:
        return "hidden"
    if idx == 0 or archetype == "cta":
        return "hero_spotlight"
    return "pip_corner"


def _infer_visual_mode(scene: Dict[str, Any], art_style: str) -> str:
    explicit = str(scene.get("visual_mode") or "").strip().lower()
    if explicit in {"broll", "anime_keyframe", "motion_graphics", "slide_diagram"}:
        return explicit
    if str(scene.get("output_type") or "").lower() == "slide":
        return "slide_diagram"
    style_lower = (art_style or "").lower()
    if "anime" in style_lower or "manga" in style_lower:
        return "anime_keyframe"
    return "broll"


def _infer_camera_fx(archetype: str, emotion: str, is_portrait: bool) -> str:
    if archetype == "stat" or (archetype == "hook" and emotion == "excited"):
        return "speed_lines"
    if archetype == "cta" or (is_portrait and archetype == "pills"):
        return "whip_zoom"
    return "slow_drift"


def decide_scene_direction(
    scenes: List[Dict[str, Any]],
    width: int = 1280,
    height: int = 720,
    avatar_persona: str = "maya_fintech",
    avatar_layout: str = "pip_bottom_right",
    art_style: str = "",
) -> List[Dict[str, Any]]:
    """
    Stamps cohesive directorial choices (`archetype`, `visual_mode`, `theme_preset`,
    `critical_text`, `mascot_layout`, `mascot_emotion`, `camera_fx`) onto each scene.
    """
    is_portrait = height > width
    total = max(1, len(scenes))
    theme_preset = resolve_theme_preset(art_style)
    prev_archetype = ""

    for idx, scene in enumerate(scenes):
        archetype = _infer_archetype(scene, idx, total, prev_archetype)
        emotion = _infer_emotion(scene, archetype)
        mascot_layout = _infer_mascot_layout(
            scene, idx, total, archetype, avatar_persona, avatar_layout
        )
        visual_mode = _infer_visual_mode(scene, art_style)
        camera_fx = str(scene.get("camera_fx") or _infer_camera_fx(archetype, emotion, is_portrait))

        scene["archetype"] = archetype
        scene["mascot_emotion"] = emotion
        scene["mascot_layout"] = mascot_layout
        scene["visual_mode"] = visual_mode
        scene["camera_fx"] = camera_fx
        scene["theme_preset"] = str(scene.get("theme_preset") or theme_preset)
        scene["critical_text"] = extract_critical_text(scene)
        prev_archetype = archetype

    return scenes
