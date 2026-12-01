/**
 * Primary "Create" Workspace Controller:
 * Handles Video, Slide, Talking Head Avatar, and Audio synthesis with [Simple | Pro] disclosure.
 */
import { apiFetch, apiUpload } from '../core/api.js';
import { $, withBusy } from '../core/dom.js';
import { syncVoiceAndPersonaDropdowns } from '../core/presets.js';
import { getState, saveProMode, setState } from '../core/store.js';
import { promptDialog, showToast } from '../core/toast.js';
import { openStoryboardModal } from '../modals/storyboard.js';
import {
    hasFetchedCompletedJob,
    markCompletedJobFetched,
    refreshGallery,
    removeVaultRenderingCard,
    updateVaultRenderingCard,
} from './library.js';

let selectedAspect = '16:9_hd';
let selectedVoiceProvider = 'edge_tts';
let selectedCurtain = 'studio';
let selectedGesture = 'subtle';
let uploadedAvatarUrl = null;
let lastDocSpeechFile = null;

const STARTER_TEMPLATES = {
    hackathon: {
        prompt: 'MIND SPRINT 2K26 — 36-Hour National Hackathon at Vijayawada (Dec 11–12). ₹4L+ cash prize pool, 150+ virtual internships, tracks in AI & Automation, IoT & Robotics, and Open Domain. Early bird ₹1,200 for teams of 3.',
        aspect: '9:16_vertical',
        persona: 'anime_spark',
        artStyle: 'Deconstructed (Brody • High Energy Tech)',
        scenes: 4,
    },
    sap: {
        prompt: 'Welcome to Learn AI in SAP. Discover how SAP Business AI, Joule copilot, SAP BTP, and SAP AI Core ground large language models securely in enterprise business data.',
        aspect: '16:9_hd',
        persona: 'anime_sensei',
        artStyle: 'Digital Grid (Crouwel • Engineering & AI)',
        scenes: 4,
    },
    launch: {
        prompt: 'Introducing Neural Studio 3.0 — write once, render 9:16 reels and 16:9 explainers with synchronized captions, animated stat cards, and zero cloud lock-in.',
        aspect: '9:16_vertical',
        persona: 'anime_spark',
        artStyle: 'Maximalist Type (Scher • Launches & Social)',
        scenes: 3,
    },
};

function selectAspectProfile(resKey) {
    if (!resKey) return;
    selectedAspect = resKey;
    document.querySelectorAll('[data-aspect]').forEach((b) => {
        b.classList.toggle('seg-btn-active', b.dataset.aspect === resKey);
    });
    if ($('resolution-select')) $('resolution-select').value = resKey;
}

export function restoreCreateFromMetadata(meta) {
    if (!meta) return;
    setOutputType(meta.output_type || 'video');
    if ($('prompt-input')) $('prompt-input').value = meta.topic || meta.title || '';
    if (meta.resolution) selectAspectProfile(meta.resolution);
    if (meta.language && $('create-language-select')) $('create-language-select').value = meta.language;
    if (meta.voice && $('voice-select')) $('voice-select').value = meta.voice;
    if (meta.avatar_persona && $('avatar-persona-select')) $('avatar-persona-select').value = meta.avatar_persona;
    if (meta.art_style && $('art-style-select')) $('art-style-select').value = meta.art_style;
    if (meta.speech_rate && $('speed-slider')) {
        $('speed-slider').value = String(meta.speech_rate);
        if ($('speed-slider-val')) $('speed-slider-val').innerText = `${meta.speech_rate}x`;
    }
    if (Array.isArray(meta.scenes) && meta.scenes.length && $('scene-slider')) {
        $('scene-slider').value = String(meta.scenes.length);
        if ($('scene-slider-val')) $('scene-slider-val').innerText = String(meta.scenes.length);
    }
    if ($('burn-subtitles-chk') && typeof meta.burn_subtitles === 'boolean') {
        $('burn-subtitles-chk').checked = meta.burn_subtitles;
    }
    if ($('bgm-chk') && typeof meta.background_music === 'boolean') {
        $('bgm-chk').checked = meta.background_music;
    }
    updateScriptMetrics();
    showToast(`Loaded "${meta.title || 'run'}" settings — ready to tweak or render!`, 'success');
}

function updateScriptMetrics() {
    const txt = ($('script-input')?.value.trim() || $('prompt-input')?.value.trim() || '');
    const words = txt ? txt.split(/\s+/).length : 0;
    const mins = (words / 145).toFixed(1);
    if ($('script-stats')) $('script-stats').innerText = `${words} words • ~${mins}m`;
}

export function setProMode(isPro) {
    saveProMode(isPro);
    $('create-pro-panel')?.classList.toggle('hidden', !isPro);
    const simpleBtn = $('toggle-simple-mode');
    const proBtn = $('toggle-pro-mode');
    if (simpleBtn && proBtn) {
        simpleBtn.className = !isPro
            ? 'px-2.5 py-1 rounded-md text-[11px] font-semibold bg-sky-600/25 text-sky-200 border border-sky-500/40'
            : 'px-2.5 py-1 rounded-md text-[11px] font-semibold text-slate-400 hover:text-white';
        proBtn.className = isPro
            ? 'px-2.5 py-1 rounded-md text-[11px] font-semibold bg-sky-600/25 text-sky-200 border border-sky-500/40'
            : 'px-2.5 py-1 rounded-md text-[11px] font-semibold text-slate-400 hover:text-white';
    }
}

export function setOutputType(outputType) {
    const normalized = ['video', 'slide', 'avatar', 'audio'].includes(outputType) ? outputType : 'video';
    setState({ outputType: normalized });

    ['video', 'slide', 'avatar', 'audio'].forEach((t) => {
        $(`output-card-${t}`)?.classList.toggle('seg-btn-active', t === normalized);
    });

    const isAudio = normalized === 'audio';
    const isAvatar = normalized === 'avatar';
    $('create-avatar-panel')?.classList.toggle('hidden', !isAvatar);
    $('create-audio-panel')?.classList.toggle('hidden', !isAudio);
    $('create-aspect-row')?.classList.toggle('hidden', isAudio);
    $('captions-toggle-wrap')?.classList.toggle('hidden', isAudio);
    $('btn-storyboard-preview')?.classList.toggle('hidden', isAudio || isAvatar);

    const ctaLabels = {
        video: 'Generate Video',
        slide: 'Generate Slide',
        avatar: 'Generate Talking Head',
        audio: 'Synthesize Audio',
    };
    if ($('generate-btn-label')) $('generate-btn-label').innerText = ctaLabels[normalized];
}

function showStageOutput({ videoUrl = null, slideUrl = null, audioUrl = null, audioTitle = '', srtUrl = null, filename = '' }) {
    $('create-empty-stage')?.classList.add('hidden');
    const vidEl = $('director-video-player');
    const slideEl = $('director-slide-preview');
    const audStage = $('create-audio-stage');
    const audEl = $('create-audio-player');

    vidEl?.classList.add('hidden');
    slideEl?.classList.add('hidden');
    audStage?.classList.add('hidden');

    let primaryDownload = '#';
    if (videoUrl && vidEl) {
        vidEl.src = videoUrl;
        vidEl.classList.remove('hidden');
        primaryDownload = videoUrl;
    } else if (slideUrl && slideEl) {
        slideEl.src = slideUrl;
        slideEl.classList.remove('hidden');
        primaryDownload = slideUrl;
    } else if (audioUrl && audStage && audEl) {
        audEl.src = audioUrl;
        if ($('create-audio-title')) $('create-audio-title').innerText = audioTitle || filename || 'Audio Master';
        audStage.classList.remove('hidden');
        primaryDownload = audioUrl;
    }

    const dlBtn = $('director-download-btn');
    if (dlBtn) {
        dlBtn.href = primaryDownload;
        if (filename) dlBtn.download = filename;
    }
    const srtBtn = $('director-srt-btn');
    if (srtBtn) {
        if (srtUrl) {
            srtBtn.href = srtUrl;
            srtBtn.classList.remove('hidden');
        } else {
            srtBtn.classList.add('hidden');
        }
    }
    $('director-actions-row')?.classList.remove('hidden');
    $('btn-send-output-scorm')?.classList.toggle('hidden', !videoUrl);
    if ($('btn-send-output-scorm') && filename) {
        $('btn-send-output-scorm').dataset.file = filename;
    }
}

export function resetProjectCanvas() {
    if ($('prompt-input')) $('prompt-input').value = '';
    if ($('script-input')) $('script-input').value = '';
    if ($('director-ref-url')) $('director-ref-url').value = '';
    if ($('director-ref-status')) $('director-ref-status').classList.add('hidden');
    if ($('intro-video-select')) $('intro-video-select').value = '';
    if ($('outro-video-select')) $('outro-video-select').value = '';
    lastDocSpeechFile = null;

    $('director-video-player')?.classList.add('hidden');
    if ($('director-video-player')) $('director-video-player').src = '';
    $('director-slide-preview')?.classList.add('hidden');
    $('create-audio-stage')?.classList.add('hidden');
    $('create-empty-stage')?.classList.remove('hidden');
    $('director-actions-row')?.classList.add('hidden');
    $('create-progress-wrap')?.classList.add('hidden');
    if ($('director-pipeline-phase')) $('director-pipeline-phase').innerText = 'Ready';
    updateScriptMetrics();
    showToast('Started a clean project canvas.', 'info');
}

function toRenderUrl(rawPath) {
    if (!rawPath) return '';
    const s = String(rawPath).trim();
    if (s.startsWith('/static_') || s.startsWith('http://') || s.startsWith('https://')) return s;
    const fname = s.split(/[/\\]/).pop();
    return fname ? `/static_renders/${encodeURIComponent(fname)}` : '';
}

export function onCreateTelemetryUpdate(job) {
    if (!job) return;
    const pct = Math.max(0, Math.min(100, Number(job.progress_percent ?? job.progress ?? 0)));
    const status = String(job.status || '').toLowerCase();
    const phaseEl = $('director-pipeline-phase');
    const progWrap = $('create-progress-wrap');
    const progBar = $('create-progress-bar');
    const stageTxt = $('create-stage-text');

    if (['in_progress', 'running', 'queued', 'initializing'].includes(status)) {
        progWrap?.classList.remove('hidden');
        if (progBar) progBar.style.width = `${pct}%`;
        if (stageTxt) stageTxt.innerText = job.current_step || `Rendering ${pct}%`;
        if (phaseEl) phaseEl.innerText = `${pct}%`;
        updateVaultRenderingCard(job);
    } else if (status === 'complete' || status === 'completed') {
        if (progBar) progBar.style.width = '100%';
        if (stageTxt) stageTxt.innerText = 'Render complete!';
        if (phaseEl) phaseEl.innerText = 'Ready';
        removeVaultRenderingCard();

        if (!hasFetchedCompletedJob(job.job_id)) {
            markCompletedJobFetched(job.job_id);
            const rawOut = job.output_url || job.output_path || '';
            const isSlide = job.output_type === 'slide' || String(rawOut).endsWith('.png');
            const outUrl = toRenderUrl(rawOut);
            const srtUrl = job.srt_url || (job.srt_path ? toRenderUrl(job.srt_path) : null);
            const filename = rawOut ? rawOut.split(/[/\\]/).pop() : '';
            if (outUrl) {
                showStageOutput({
                    videoUrl: isSlide ? null : outUrl,
                    slideUrl: isSlide ? outUrl : null,
                    srtUrl,
                    filename,
                });
            }
            refreshGallery(true);
            showToast('Render completed!', 'success');
        }
    } else if (status === 'failed') {
        if (phaseEl) phaseEl.innerText = 'Failed';
        if (stageTxt) stageTxt.innerText = job.last_error || job.error || 'Pipeline failed';
        removeVaultRenderingCard();
    }
}

function collectGenerationPayload() {
    const mainText = $('prompt-input')?.value.trim() || '';
    const splitVoiceover = $('script-input')?.value.trim() || '';
    const { outputType, settings } = getState();
    const resVal = $('resolution-select')?.value || selectedAspect || '16:9_hd';

    return {
        topic: mainText,
        visual_prompt: mainText,
        voiceover_script: splitVoiceover || mainText,
        reference_media_url: $('director-ref-url')?.value || null,
        scenes: parseInt($('scene-slider')?.value || '3', 10) || 3,
        art_style: $('art-style-select')?.value || 'Cinematic 35mm (Volumetric Lighting)',
        resolution: resVal,
        language: $('create-language-select')?.value || 'en-US',
        voice: $('voice-select')?.value || 'en-IN-NeerjaNeural',
        speech_rate: parseFloat($('speed-slider')?.value || '1.0') || 1.0,
        compiler_engine: $('engine-select')?.value || 'remotion',
        avatar_persona: $('avatar-persona-select')?.value || 'maya_fintech',
        avatar_layout: $('avatar-layout-select')?.value || 'pip_bottom_right',
        burn_subtitles: Boolean($('burn-subtitles-chk')?.checked),
        auto_clean: Boolean($('auto-clean-chk')?.checked),
        intro_video_url: $('intro-video-select')?.value || null,
        outro_video_url: $('outro-video-select')?.value || null,
        pitch: `${parseInt($('pitch-slider')?.value || '0', 10) >= 0 ? '+' : ''}${parseInt($('pitch-slider')?.value || '0', 10)}Hz`,
        voice_provider: selectedVoiceProvider,
        elevenlabs_api_key: settings.elevenlabsKey || null,
        elevenlabs_voice_id: settings.elevenlabsVoiceId || null,
        stability: parseFloat($('stability-slider')?.value || '0.75'),
        similarity_boost: parseFloat($('similarity-slider')?.value || '0.75'),
        output_type: outputType === 'slide' ? 'slide' : 'video',
        motion_graphics: Boolean($('motion-graphics-chk')?.checked),
        background_music: Boolean($('bgm-chk')?.checked),
        chunking_mode: 'auto',
    };
}

async function handleGenerateClick() {
    const mainText = $('prompt-input')?.value.trim() || $('script-input')?.value.trim() || '';
    if (!mainText && !(getState().outputType === 'audio' && lastDocSpeechFile && $('audio-scorm-chk')?.checked)) {
        showToast('Enter a topic, script, or import a document first.', 'warn');
        $('prompt-input')?.focus();
        return;
    }

    const { outputType, settings } = getState();
    const btn = $('generate-btn');

    await withBusy(btn, 'Generating...', async () => {
        try {
            if (outputType === 'avatar') {
                if ($('director-pipeline-phase')) $('director-pipeline-phase').innerText = 'Synthesizing Avatar...';
                const res = await apiFetch('/api/v1/avatar/generate-video', {
                    method: 'POST',
                    body: {
                        script: mainText,
                        voice: $('voice-select')?.value || 'en-IN-NeerjaNeural',
                        speed: parseFloat($('speed-slider')?.value || '1.0'),
                        pitch: `${parseInt($('pitch-slider')?.value || '0', 10) >= 0 ? '+' : ''}${parseInt($('pitch-slider')?.value || '0', 10)}Hz`,
                        curtain_mode: selectedCurtain,
                        curtain_active: selectedCurtain !== 'studio',
                        hand_gestures: selectedGesture,
                        avatar_persona: $('avatar-persona-select')?.value || 'maya_fintech',
                        avatar_image_url: uploadedAvatarUrl,
                    },
                });
                const vidUrl = res.video_url || res.output_url;
                if (vidUrl) {
                    showStageOutput({ videoUrl: vidUrl, filename: vidUrl.split('/').pop() });
                    if ($('director-pipeline-phase')) $('director-pipeline-phase').innerText = 'Ready';
                    refreshGallery(true);
                    showToast('Talking Head video ready!', 'success');
                }
                return;
            }

            if (outputType === 'audio') {
                if ($('audio-scorm-chk')?.checked && lastDocSpeechFile) {
                    const fd = new FormData();
                    fd.append('file', lastDocSpeechFile);
                    fd.append('voice', $('voice-select')?.value || 'en-IN-NeerjaNeural');
                    fd.append('speech_rate', $('speed-slider')?.value || '1.0');
                    fd.append('pitch', `${parseInt($('pitch-slider')?.value || '0', 10) >= 0 ? '+' : ''}${parseInt($('pitch-slider')?.value || '0', 10)}Hz`);
                    fd.append('package_scorm', 'true');
                    const res = await apiUpload('/api/v1/voice/document-to-speech', fd);
                    showStageOutput({
                        audioUrl: res.master_audio_url,
                        audioTitle: res.document_title,
                        srtUrl: res.subtitles_srt_url,
                        filename: (res.master_audio_url || '').split('/').pop(),
                    });
                    showToast(`Synthesized ${res.total_scenes} scenes + SCORM package!`, 'success');
                    return;
                }

                const res = await apiFetch('/api/v1/voice/export', {
                    method: 'POST',
                    body: {
                        text: mainText,
                        voice: $('voice-select')?.value || 'en-IN-NeerjaNeural',
                        speech_rate: parseFloat($('speed-slider')?.value || '1.0'),
                        pitch: `${parseInt($('pitch-slider')?.value || '0', 10) >= 0 ? '+' : ''}${parseInt($('pitch-slider')?.value || '0', 10)}Hz`,
                        format: $('audio-format-select')?.value || 'mp3',
                        voice_provider: selectedVoiceProvider,
                        elevenlabs_api_key: settings.elevenlabsKey || null,
                        elevenlabs_voice_id: settings.elevenlabsVoiceId || null,
                    },
                });
                const audioUrl = res.audio_url || res.download_url;
                showStageOutput({
                    audioUrl,
                    audioTitle: `Master Audio (${res.format || 'mp3'})`,
                    srtUrl: res.subtitles_url || null,
                    filename: audioUrl ? audioUrl.split('/').pop() : 'master.mp3',
                });
                showToast('Audio master synthesized.', 'success');
                return;
            }

            // Video / Slide production pipeline
            const payload = collectGenerationPayload();
            const res = await apiFetch('/api/v1/generate', {
                method: 'POST',
                allow409: true,
                body: payload,
            });
            if (res.status === 'started') {
                $('create-progress-wrap')?.classList.remove('hidden');
                if ($('create-stage-text')) $('create-stage-text').innerText = 'Job queued...';
                showToast('Production pipeline started.', 'success');
            } else {
                showToast(res.detail || 'A render job is already active.', 'warn');
            }
        } catch (err) {
            showToast(`Generation error: ${err.message}`, 'error');
        }
    });
}

async function hydrateIdentities() {
    const sel = $('identity-preset-select');
    if (!sel) return;
    try {
        const data = await apiFetch('/api/v1/identity/list');
        const list = Array.isArray(data.identities) ? data.identities : [];
        sel.innerHTML = '<option value="">Saved Identities...</option>'
            + list.map((i) => `<option value="${i.name || i}">${i.name || i}</option>`).join('');
    } catch (_) {}
}

export function initCreateTab({ onSendToScorm }) {
    // Output switcher
    ['video', 'slide', 'avatar', 'audio'].forEach((type) => {
        $(`output-card-${type}`)?.addEventListener('click', () => setOutputType(type));
    });

    // Simple vs Pro toggle
    $('toggle-simple-mode')?.addEventListener('click', () => setProMode(false));
    $('toggle-pro-mode')?.addEventListener('click', () => setProMode(true));
    setProMode(getState().proMode);

    // Aspect ratio pills sync to resolution select
    document.querySelectorAll('[data-aspect]').forEach((btn) => {
        btn.addEventListener('click', () => selectAspectProfile(btn.dataset.aspect));
    });

    // 1-Click Starter Prompts
    document.querySelectorAll('.starter-chip').forEach((chip) => {
        chip.addEventListener('click', () => {
            const tpl = STARTER_TEMPLATES[chip.dataset.starter];
            if (!tpl) return;
            if ($('prompt-input')) $('prompt-input').value = tpl.prompt;
            if (tpl.aspect) selectAspectProfile(tpl.aspect);
            if (tpl.persona && $('avatar-persona-select')) $('avatar-persona-select').value = tpl.persona;
            if (tpl.artStyle && $('art-style-select')) $('art-style-select').value = tpl.artStyle;
            if (tpl.scenes && $('scene-slider')) {
                $('scene-slider').value = String(tpl.scenes);
                if ($('scene-slider-val')) $('scene-slider-val').innerText = String(tpl.scenes);
            }
            updateScriptMetrics();
            $('prompt-input')?.focus();
        });
    });

    // Cmd/Ctrl + Enter quick submit from script box
    ['prompt-input', 'script-input'].forEach((id) => {
        $(id)?.addEventListener('keydown', (e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                e.preventDefault();
                handleGenerateClick();
            }
        });
    });

    // Pick existing uploaded/cached asset as Reference
    $('btn-pick-existing-ref')?.addEventListener('click', async () => {
        const tray = $('ref-picker-tray');
        if (!tray) return;
        const willOpen = tray.classList.contains('hidden');
        tray.classList.toggle('hidden');
        if (!willOpen) return;
        try {
            const data = await apiFetch('/api/v1/assets/picker');
            const items = Array.isArray(data.assets) ? data.assets.slice(0, 12) : [];
            if (!items.length) {
                tray.innerHTML = '<div class="col-span-full text-[11px] text-slate-500 py-2">No uploads or keyframes yet.</div>';
                return;
            }
            tray.innerHTML = items.map((a) => `
                <button type="button" data-pick-url="${a.url}" data-pick-name="${a.filename}" class="group rounded-lg overflow-hidden border border-slate-700 hover:border-sky-400 bg-slate-900 text-left">
                    ${a.kind === 'image'
                        ? `<img src="${a.url}" alt="${a.filename}" class="w-full h-12 object-cover">`
                        : `<div class="w-full h-12 flex items-center justify-center bg-slate-950 text-[10px] text-sky-300 font-mono">MP4</div>`}
                    <div class="px-1.5 py-0.5 text-[10px] text-slate-300 truncate">${a.filename}</div>
                </button>
            `).join('');
            tray.querySelectorAll('[data-pick-url]').forEach((btn) => {
                btn.addEventListener('click', () => {
                    if ($('director-ref-url')) $('director-ref-url').value = btn.dataset.pickUrl;
                    if ($('director-ref-status')) {
                        $('director-ref-status').innerText = `Picked: ${btn.dataset.pickName}`;
                        $('director-ref-status').classList.remove('hidden');
                    }
                    tray.classList.add('hidden');
                    showToast(`Attached ${btn.dataset.pickName}`, 'info');
                });
            });
        } catch (err) {
            showToast(`Asset picker failed: ${err.message}`, 'error');
        }
    });

    // Speech cues toggle & insertion
    $('btn-toggle-cues')?.addEventListener('click', () => {
        $('speech-cues-bar')?.classList.toggle('hidden');
    });
    document.querySelectorAll('[data-cue]').forEach((btn) => {
        btn.addEventListener('click', () => {
            const ta = $('prompt-input');
            if (!ta) return;
            const start = ta.selectionStart || ta.value.length;
            const tag = btn.dataset.cue || '';
            ta.value = ta.value.slice(0, start) + tag + ta.value.slice(ta.selectionEnd || start);
            ta.focus();
            updateScriptMetrics();
        });
    });

    $('prompt-input')?.addEventListener('input', updateScriptMetrics);
    $('script-input')?.addEventListener('input', updateScriptMetrics);
    $('create-language-select')?.addEventListener('change', syncVoiceAndPersonaDropdowns);

    // Sliders feedback
    $('scene-slider')?.addEventListener('input', (e) => {
        if ($('scene-slider-val')) $('scene-slider-val').innerText = e.target.value;
    });
    $('speed-slider')?.addEventListener('input', (e) => {
        if ($('speed-slider-val')) $('speed-slider-val').innerText = `${Number(e.target.value).toFixed(2)}x`;
    });
    $('pitch-slider')?.addEventListener('input', (e) => {
        const v = parseInt(e.target.value, 10) || 0;
        if ($('pitch-slider-val')) $('pitch-slider-val').innerText = `${v >= 0 ? '+' : ''}${v}Hz`;
    });
    $('stability-slider')?.addEventListener('input', (e) => {
        if ($('stability-val')) $('stability-val').innerText = `${Math.round(e.target.value * 100)}%`;
    });
    $('similarity-slider')?.addEventListener('input', (e) => {
        if ($('similarity-val')) $('similarity-val').innerText = `${Math.round(e.target.value * 100)}%`;
    });

    // Voice Provider Switcher
    [$('engine-tab-edgetts'), $('engine-tab-elevenlabs')].forEach((btn) => {
        btn?.addEventListener('click', () => {
            selectedVoiceProvider = btn.dataset.provider || 'edge_tts';
            $('engine-tab-edgetts')?.classList.toggle('seg-btn-active', selectedVoiceProvider === 'edge_tts');
            $('engine-tab-elevenlabs')?.classList.toggle('seg-btn-active', selectedVoiceProvider === 'elevenlabs');
            $('elevenlabs-prosody-controls')?.classList.toggle('hidden', selectedVoiceProvider !== 'elevenlabs');
        });
    });

    // Curtain & Gesture toggles
    document.querySelectorAll('.curtain-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            selectedCurtain = btn.dataset.curtain || 'studio';
            document.querySelectorAll('.curtain-btn').forEach((b) => b.classList.remove('seg-btn-active'));
            btn.classList.add('seg-btn-active');
        });
    });
    document.querySelectorAll('.gesture-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            selectedGesture = btn.dataset.gesture || 'subtle';
            document.querySelectorAll('.gesture-btn').forEach((b) => b.classList.remove('seg-btn-active'));
            btn.classList.add('seg-btn-active');
        });
    });

    // Uploads: Document (PPTX/PDF/DOCX/TXT/etc), Reference Media, Avatar Portrait
    $('script-file-upload')?.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        lastDocSpeechFile = file;
        const fd = new FormData();
        fd.append('file', file);
        try {
            const res = await apiUpload('/api/v1/script/upload-document', fd);
            if ($('prompt-input')) $('prompt-input').value = res.content || '';
            if ($('scene-slider') && res.suggested_scenes) {
                $('scene-slider').value = String(res.suggested_scenes);
                if ($('scene-slider-val')) $('scene-slider-val').innerText = String(res.suggested_scenes);
            }
            updateScriptMetrics();
            showToast(`Imported ${res.filename} (${res.word_count} words).`, 'success');
        } catch (err) {
            showToast(`Import failed: ${err.message}`, 'error');
        } finally {
            e.target.value = '';
        }
    });

    $('director-ref-upload')?.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const fd = new FormData();
        fd.append('file', file);
        try {
            const res = await apiUpload('/api/v1/director/upload-reference', fd);
            if ($('director-ref-url')) $('director-ref-url').value = res.url || '';
            if ($('director-ref-status')) {
                $('director-ref-status').innerText = `Attached: ${file.name}`;
                $('director-ref-status').classList.remove('hidden');
            }
            showToast(`Attached reference: ${file.name}`, 'success');
        } catch (err) {
            showToast(`Reference upload failed: ${err.message}`, 'error');
        } finally {
            e.target.value = '';
        }
    });

    $('avatar-page-file-input')?.addEventListener('change', async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;
        const fd = new FormData();
        fd.append('file', file);
        try {
            const res = await apiUpload('/api/v1/avatar/upload', fd);
            uploadedAvatarUrl = res.url || res.avatar_url || `/static_renders/${res.filename}`;
            if ($('avatar-portrait-img')) {
                $('avatar-portrait-img').src = uploadedAvatarUrl;
                $('avatar-portrait-img').classList.remove('hidden');
                $('avatar-portrait-placeholder')?.classList.add('hidden');
            }
            showToast('Custom presenter portrait ready.', 'success');
        } catch (err) {
            showToast(`Avatar upload failed: ${err.message}`, 'error');
        } finally {
            e.target.value = '';
        }
    });

    // Voice Audition & AI Expand
    $('btn-audition-voice')?.addEventListener('click', async () => {
        const line = ($('prompt-input')?.value.trim() || 'Testing Modular NeuroClips studio voice quality.').slice(0, 260);
        const { settings } = getState();
        await withBusy($('btn-audition-voice'), '...', async () => {
            try {
                const res = await apiFetch('/api/v1/voice-director/audition', {
                    method: 'POST',
                    body: {
                        text: line,
                        voice: $('voice-select')?.value || 'en-IN-NeerjaNeural',
                        speech_rate: parseFloat($('speed-slider')?.value || '1.0'),
                        pitch: `${parseInt($('pitch-slider')?.value || '0', 10) >= 0 ? '+' : ''}${parseInt($('pitch-slider')?.value || '0', 10)}Hz`,
                        voice_provider: selectedVoiceProvider,
                        elevenlabs_api_key: settings.elevenlabsKey || null,
                        elevenlabs_voice_id: settings.elevenlabsVoiceId || null,
                    },
                });
                const aud = $('audition-audio-player');
                if (aud && res.audio_url) {
                    aud.src = res.audio_url;
                    aud.classList.remove('hidden');
                    aud.play().catch(() => {});
                }
            } catch (err) {
                showToast(`Audition failed: ${err.message}`, 'error');
            }
        });
    });

    $('btn-expand-script')?.addEventListener('click', async () => {
        const prompt = $('prompt-input')?.value.trim();
        if (!prompt) {
            showToast('Enter a short topic first to expand.', 'warn');
            return;
        }
        await withBusy($('btn-expand-script'), 'Expanding...', async () => {
            try {
                const res = await apiFetch('/api/v1/voice/expand-prompt', {
                    method: 'POST',
                    body: {
                        prompt,
                        persona: $('avatar-persona-select')?.value || 'maya_fintech',
                        scenes_count: parseInt($('scene-slider')?.value || '3', 10) || 3,
                    },
                });
                if (res.expanded_script && $('prompt-input')) {
                    $('prompt-input').value = res.expanded_script;
                    updateScriptMetrics();
                    showToast('Script expanded.', 'success');
                }
            } catch (err) {
                showToast(`Expand failed: ${err.message}`, 'error');
            }
        });
    });

    // Identity save / load
    hydrateIdentities();
    $('btn-save-identity')?.addEventListener('click', async () => {
        const name = await promptDialog({
            title: 'Save Presenter Identity',
            message: 'Name this voice & avatar preset:',
            placeholder: 'e.g. Executive Host',
        });
        if (!name || !name.trim()) return;
        try {
            await apiFetch('/api/v1/identity/save', {
                method: 'POST',
                body: {
                    name: name.trim(),
                    avatar_persona: $('avatar-persona-select')?.value || 'maya_fintech',
                    avatar_layout: $('avatar-layout-select')?.value || 'pip_bottom_right',
                    voice: $('voice-select')?.value || 'en-IN-NeerjaNeural',
                    language: $('create-language-select')?.value || 'en-US',
                },
            });
            await hydrateIdentities();
            showToast(`Identity "${name.trim()}" saved.`, 'success');
        } catch (err) {
            showToast(`Save identity failed: ${err.message}`, 'error');
        }
    });

    $('identity-preset-select')?.addEventListener('change', async (e) => {
        const name = e.target.value;
        if (!name) return;
        try {
            const data = await apiFetch(`/api/v1/identity/load/${encodeURIComponent(name)}`);
            const idObj = data.identity || data;
            if (idObj.avatar_persona && $('avatar-persona-select')) $('avatar-persona-select').value = idObj.avatar_persona;
            if (idObj.avatar_layout && $('avatar-layout-select')) $('avatar-layout-select').value = idObj.avatar_layout;
            if (idObj.voice && $('voice-select')) $('voice-select').value = idObj.voice;
            showToast(`Loaded identity "${name}".`, 'info');
        } catch (err) {
            showToast(`Load failed: ${err.message}`, 'error');
        }
    });

    // Storyboard & Generate
    $('btn-storyboard-preview')?.addEventListener('click', () => {
        const topic = $('prompt-input')?.value.trim();
        if (!topic) {
            showToast('Enter a topic or script before opening Storyboard.', 'warn');
            return;
        }
        openStoryboardModal(collectGenerationPayload());
    });

    $('generate-btn')?.addEventListener('click', handleGenerateClick);

    $('btn-send-output-scorm')?.addEventListener('click', (e) => {
        const file = e.currentTarget.dataset.file || '';
        if (onSendToScorm) onSendToScorm(file);
    });
}
