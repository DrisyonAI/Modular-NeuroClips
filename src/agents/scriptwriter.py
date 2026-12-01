"""
Scriptwriter Sub-Agent.
Transforms raw curriculum queries and ingested documents into pedagogical multi-scene scripts.
"""
import re
import json
import time
import urllib.request
from typing import List, Optional
from src.contracts.persona import PersonaIdentityContract, RegionLocaleEnum
from src.contracts.script_contract import ScriptScene, ScriptContract

_OLLAMA_SKIP_UNTIL = 0.0


class ScriptwriterAgent:
    """
    Specialized agent responsible for curriculum structuring, scene division,
    narration pacing, and visual prompt description.
    """

    def __init__(self, ollama_host: str = "http://localhost:11434", model_name: str = "gemma3:4b"):
        self.ollama_host = ollama_host.rstrip("/")
        self.model_name = model_name

    def _resolve_ollama_model(self) -> Optional[str]:
        """Discover a live Ollama chat model (skipping embedding models) with 60s failure circuit breaker."""
        global _OLLAMA_SKIP_UNTIL
        if time.monotonic() < _OLLAMA_SKIP_UNTIL:
            return None
        try:
            req = urllib.request.Request(f"{self.ollama_host}/api/tags", method="GET")
            with urllib.request.urlopen(req, timeout=2.5) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            names = [m.get("name", "") for m in (data.get("models") or []) if m.get("name")]
            chat_models = [n for n in names if "embed" not in n.lower()]
            if not chat_models:
                return None
            if self.model_name in chat_models:
                return self.model_name
            for pref in ("gemma3:4b", "gemma4:12b", "llama3.1:8b", "qwen2.5-coder:3b"):
                if pref in chat_models:
                    return pref
            return chat_models[0]
        except Exception:
            _OLLAMA_SKIP_UNTIL = time.monotonic() + 60.0
            return None

    def _generate_scenes_via_ollama(
        self,
        topic: str,
        scene_count: int,
        persona: PersonaIdentityContract,
        art_style: str,
    ) -> Optional[List[ScriptScene]]:
        """Use local Ollama LLM to craft crisp, hook-first storyboard scenes."""
        model = self._resolve_ollama_model()
        if not model:
            return None
        prompt = (
            f"You are an expert short-form video director and scriptwriter.\n"
            f"Persona: {persona.display_name} ({persona.industry_domain}).\n"
            f"Visual style: {art_style}.\n"
            f"Task: Break this topic into EXACTLY {scene_count} crisp scenes.\n"
            f"Rules:\n"
            f"- Scene 1 MUST open with a bold scroll-stopping hook (NEVER 'Welcome to this overview').\n"
            f"- Keep all exact numbers, prices, percentages, dates, and product/event names verbatim.\n"
            f"- Each scene title must be 3 to 7 punchy words.\n"
            f"- Each narration must be 12 to 24 natural spoken words with zero bracket tags or emojis.\n"
            f"- Each visual_prompt must be 4 to 8 concrete visual keywords suitable for stock B-roll or AI scene search.\n"
            f'Return ONLY valid JSON: {{"course_title": "...", "scenes": [{{"title": "...", "narration": "...", "visual_prompt": "...", "motion_prompt": "..."}}]}}\n'
            f"Topic:\n{topic[:1800]}"
        )
        try:
            body = json.dumps({
                "model": model,
                "prompt": prompt,
                "format": "json",
                "stream": False,
                "options": {"temperature": 0.4},
            }).encode("utf-8")
            req = urllib.request.Request(
                f"{self.ollama_host}/api/generate",
                data=body,
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=35) as resp:
                outer = json.loads(resp.read().decode("utf-8"))
            parsed = json.loads(outer.get("response", "{}"))
            raw_scenes = parsed.get("scenes") or []
            if not raw_scenes:
                return None

            out: List[ScriptScene] = []
            for idx, item in enumerate(raw_scenes[:scene_count], start=1):
                narr = self.clean_text_segment(str(item.get("narration") or ""))
                title_txt = self.clean_text_segment(str(item.get("title") or f"Key Concept {idx}"))[:64]
                vis = self.clean_text_segment(str(item.get("visual_prompt") or title_txt))
                mot = self.clean_text_segment(str(item.get("motion_prompt") or "Smooth cinematic push in"))
                if not narr:
                    continue
                est_dur = max(round(len(narr.split()) / (145 * persona.default_speed) * 60, 1), 3.5)
                out.append(
                    ScriptScene(
                        scene_id=idx,
                        title=title_txt,
                        narration=narr,
                        visual_description=f"{vis}, {art_style}",
                        motion_prompt=mot,
                        estimated_duration_sec=est_dur,
                    )
                )
            return out or None
        except Exception as exc:
            print(f"[Ollama Scriptwriter Notice] Falling back to rule chunker ({exc})")
            return None

    def clean_text_segment(self, text: str) -> str:
        """Cleans and sanitizes raw text fragments."""
        cleaned = re.sub(r"[\r\n\t]+", " ", text).strip()
        cleaned = re.sub(r"\s+", " ", cleaned)
        return cleaned

    def distill_visual_prompt(self, narrative_text: str, max_words: int = 25) -> str:
        """Distills visual intent keywords from narration sentences."""
        clean = re.sub(r"[^\w\s]", "", narrative_text)
        words = clean.split()
        stop_words = {
            "the", "a", "an", "and", "or", "but", "is", "are", "was", "were", "in", "on", "at", "to",
            "for", "with", "by", "about", "against", "between", "into", "through", "during", "before",
            "after", "above", "below", "from", "up", "down", "in", "out", "on", "off", "over", "under",
            "again", "further", "then", "once", "here", "there", "when", "where", "why", "how", "all",
            "any", "both", "each", "few", "more", "most", "other", "some", "such", "no", "nor", "not",
            "only", "own", "same", "so", "than", "too", "very", "s", "t", "can", "will", "just", "don",
            "should", "now", "we", "our", "you", "your", "welcome", "this", "session", "tutorial"
        }
        keywords = [w for w in words if w.lower() not in stop_words and len(w) > 2]
        distilled = " ".join(keywords[:max_words]) if keywords else narrative_text[:100]
        return f"High quality scene visualization depicting: {distilled}"

    def decompose_query_to_scenes(
        self,
        topic: str,
        scene_count: int,
        persona: PersonaIdentityContract,
        art_style: str,
        voiceover_script: Optional[str] = None
    ) -> List[ScriptScene]:
        """
        Decomposes input topic into pedagogical scene chunks with director cues.
        Separates visual intent (from topic) and narration audio (from voiceover_script).
        """
        lower = topic.lower()

        camera_presets = [
            "Slow cinematic tracking shot forward, volumetric studio lighting",
            "Dynamic sweeping lateral pan across modern interfaces",
            "Slow motion close-up focus pull with crystal clear detail",
            "Wide establishing cinematic angle, dramatic contrast and depth"
        ]

        # 1. Explicit Empty Script -> 100% Silent video (zero spoken narration)
        if voiceover_script is not None and not voiceover_script.strip():
            topic_sentences = [s.strip() for s in re.split(r"[.!?]+", topic) if len(s.strip()) > 5]
            if not topic_sentences:
                topic_sentences = [topic.strip()]
            scenes: List[ScriptScene] = []
            for i in range(scene_count):
                st = topic_sentences[i % len(topic_sentences)]
                visual_prompt = f"{self.distill_visual_prompt(st)}, {art_style}, ultra high definition"
                motion = camera_presets[i % len(camera_presets)]
                scenes.append(
                    ScriptScene(
                        scene_id=i + 1,
                        title=f"Visual Scene {i + 1}",
                        narration="",
                        visual_description=visual_prompt,
                        motion_prompt=motion,
                        estimated_duration_sec=4.5
                    )
                )
            return scenes

        # 2. Explicit Voiceover Script Provided -> Narrations strictly chunked from voiceover_script
        if voiceover_script is not None and voiceover_script.strip():
            v_sentences = [s.strip() for s in re.split(r"[.!?\n]+", voiceover_script) if len(s.strip()) > 3]
            if not v_sentences:
                v_sentences = [voiceover_script.strip()]
            topic_sentences = [s.strip() for s in re.split(r"[.!?]+", topic) if len(s.strip()) > 5]
            if not topic_sentences:
                topic_sentences = [topic.strip()]
            scenes = []
            for i in range(scene_count):
                v_text = v_sentences[i] if i < len(v_sentences) else (v_sentences[i % len(v_sentences)] if len(v_sentences) > 0 else "")
                t_text = topic_sentences[i % len(topic_sentences)]
                visual_prompt = f"{self.distill_visual_prompt(t_text)}, {art_style}, ultra high definition"
                motion = camera_presets[i % len(camera_presets)]
                est_duration = max(round(len(v_text.split()) / (140 * persona.default_speed) * 60, 1), 4.0)
                scenes.append(
                    ScriptScene(
                        scene_id=i + 1,
                        title=f"Module Scene {i + 1}",
                        narration=v_text,
                        visual_description=visual_prompt,
                        motion_prompt=motion,
                        estimated_duration_sec=est_duration
                    )
                )
            return scenes

        # 3. Domain Specific Tutorial Fast-Path (backward compatibility when voiceover_script is None)
        if "goal seek" in lower or "excel" in lower:
            return [
                ScriptScene(
                    scene_id=1,
                    title="What is Goal Seek?",
                    narration="Welcome to this tutorial on Microsoft Excel Goal Seek. [pause 500ms] Goal Seek is a powerful What-If Analysis tool that determines the input value needed to achieve your target profit.",
                    visual_description="Close up modern computer monitor displaying an open Microsoft Excel spreadsheet with revenue model, price, units sold, and target profit cells highlighted in neon green, high resolution, ultra clear UI screenshot",
                    motion_prompt="Slow cinematic push-in towards the target profit cell in Excel",
                    estimated_duration_sec=6.0
                ),
                ScriptScene(
                    scene_id=2,
                    title="Accessing What-If Analysis",
                    narration="To launch it, navigate to the Data tab on your ribbon, [pause 500ms] click What-If Analysis, and select Goal Seek from the dropdown menu.",
                    visual_description="Detailed Microsoft Excel ribbon menu focusing on the Data tab, clicking What-If Analysis dropdown button and selecting Goal Seek, crisp 4k software interface",
                    motion_prompt="Smooth pan across the Excel Data ribbon towards the What-If Analysis menu",
                    estimated_duration_sec=5.5
                ),
                ScriptScene(
                    scene_id=3,
                    title="Configuring Goal Seek Parameters",
                    narration="In the dialog box, define your Set Cell with the formula, enter your target value in 'To Value', [pause 500ms] and select your variable cell in 'By Changing Cell'.",
                    visual_description="The Excel Goal Seek dialog popup box with three parameters: Set cell, To value, and By changing cell filled with financial variables, sharp typography, 8k UI design",
                    motion_prompt="Steady macro focus on the Goal Seek dialog box showing the three parameter inputs",
                    estimated_duration_sec=6.5
                ),
                ScriptScene(
                    scene_id=4,
                    title="Executing & Analyzing Results",
                    narration="Click OK, and Excel automatically iterates to find the exact required input value to hit your goal. [protip] You can now apply Goal Seek across your financial and operational models.",
                    visual_description="Microsoft Excel spreadsheet instantly updating the calculation, displaying the exact target output reached with a green checkmark confirmation, modern corporate office background",
                    motion_prompt="Slow zoom-out showing the successfully calculated financial model",
                    estimated_duration_sec=6.0
                )
            ]

        # Dynamic LLM Scene Decomposition via local Ollama (with deterministic fallback)
        llm_scenes = self._generate_scenes_via_ollama(
            topic=topic, scene_count=scene_count, persona=persona, art_style=art_style
        )
        if llm_scenes:
            return llm_scenes

        # Deterministic Fallback Chunking
        sentences = [s.strip() for s in re.split(r"[.!?]+", topic) if len(s.strip()) > 8]
        if not sentences:
            sentences = [topic.strip()]

        camera_presets = [
            "Slow cinematic tracking shot forward, volumetric studio lighting",
            "Dynamic sweeping lateral pan across modern interfaces",
            "Slow motion close-up focus pull with crystal clear detail",
            "Wide establishing cinematic angle, dramatic contrast and depth"
        ]

        scenes: List[ScriptScene] = []
        for i in range(scene_count):
            sentence = sentences[i] if i < len(sentences) else sentences[i % len(sentences)]
            sentence_clean = self.clean_text_segment(sentence)
            
            # Add directorial cues
            if i == 0:
                narration = f"Welcome to this overview. [pause 500ms] {sentence_clean}"
            elif i == scene_count - 1:
                narration = f"{sentence_clean}. [protip] Keep these principles in mind for your workflows."
            else:
                narration = f"Next, [pause 500ms] {sentence_clean}."

            visual_prompt = f"{self.distill_visual_prompt(sentence_clean)}, {art_style}, ultra high definition"
            motion = camera_presets[i % len(camera_presets)]
            est_duration = max(round(len(narration.split()) / (140 * persona.default_speed) * 60, 1), 4.0)

            scenes.append(
                ScriptScene(
                    scene_id=i + 1,
                    title=f"Module Concept {i + 1}",
                    narration=narration,
                    visual_description=visual_prompt,
                    motion_prompt=motion,
                    estimated_duration_sec=est_duration
                )
            )

        return scenes

    def generate_script(
        self,
        topic: str,
        scene_count: int,
        persona: PersonaIdentityContract,
        art_style: str = "Photorealistic 8K (Corporate / Tech)",
        target_locale: RegionLocaleEnum = RegionLocaleEnum.EN_US,
        voiceover_script: Optional[str] = None
    ) -> ScriptContract:
        """
        Executes scriptwriting contract generation.
        """
        scenes = self.decompose_query_to_scenes(
            topic=topic,
            scene_count=max(min(scene_count, 16), 1),
            persona=persona,
            art_style=art_style,
            voiceover_script=voiceover_script
        )
        
        words = sum(len(s.narration.split()) for s in scenes)
        est_total_sec = sum(s.estimated_duration_sec for s in scenes)
        
        # Derive title
        title_words = [w for w in topic.split() if len(w) > 3][:5]
        course_title = (" ".join(title_words) + ": Executive Masterclass").title() if title_words else "Corporate Video Course"

        return ScriptContract(
            course_title=course_title,
            persona_id=persona.persona_id,
            target_locale=target_locale,
            art_style_preset=art_style,
            total_word_count=words,
            estimated_total_runtime_sec=est_total_sec,
            scenes=scenes
        )
