/**
 * Interactive Storyboard & Per-Scene Keyframe Editor Modal.
 */
import { apiFetch } from '../core/api.js';
import { $, escapeHtml, withBusy } from '../core/dom.js';
import { showToast } from '../core/toast.js';

let currentStoryboardData = null;
let storyboardConfig = null;

function renderScenesList() {
    const container = $('storyboard-scenes-list');
    if (!container) return;
    const scenes = (currentStoryboardData && currentStoryboardData.scenes) || [];
    if (!scenes.length) {
        container.innerHTML = '<div class="text-slate-500 text-center py-8">No scenes generated yet.</div>';
        return;
    }

    container.innerHTML = scenes.map((sc, idx) => `
        <div class="surface-inset rounded-xl p-4 space-y-3" data-scene-idx="${idx}">
            <div class="flex flex-wrap items-center justify-between gap-2">
                <div class="font-bold text-white">Scene ${idx + 1}</div>
                <div class="flex items-center gap-2">
                    <button type="button" data-action="preview-keyframe" data-idx="${idx}" class="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-sky-300 border border-slate-700 text-[11px] font-semibold">
                        Preview Keyframe
                    </button>
                </div>
            </div>
            <div class="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                <div class="md:col-span-4 space-y-2">
                    <div id="sb-preview-box-${idx}" class="rounded-lg bg-slate-900 border border-slate-800 aspect-video flex items-center justify-center overflow-hidden text-[11px] text-slate-500">
                        ${sc.keyframe_url ? `<img src="${escapeHtml(sc.keyframe_url)}" alt="Scene keyframe" class="w-full h-full object-cover">` : 'No keyframe preview'}
                    </div>
                </div>
                <div class="md:col-span-8 space-y-2">
                    <input type="text" data-field="title" data-idx="${idx}" value="${escapeHtml(sc.title || `Scene ${idx + 1}`)}" class="sb-field w-full bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white font-semibold" placeholder="Scene title">
                    <textarea rows="2" data-field="visual_prompt" data-idx="${idx}" class="sb-field w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-xs text-slate-200" placeholder="Visual prompt">${escapeHtml(sc.visual_prompt || '')}</textarea>
                    <textarea rows="2" data-field="narration" data-idx="${idx}" class="sb-field w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-xs text-slate-200" placeholder="Voiceover narration">${escapeHtml(sc.narration || '')}</textarea>
                </div>
            </div>
        </div>
    `).join('');
}

export async function openStoryboardModal(config) {
    const modal = $('storyboard-modal');
    const container = $('storyboard-scenes-list');
    if (!modal || !container) return;

    storyboardConfig = config;
    container.innerHTML = '<div class="text-slate-400 text-center py-8">Drafting storyboard scenes...</div>';
    modal.classList.remove('hidden');

    try {
        const data = await apiFetch('/api/v1/storyboard/preview', {
            method: 'POST',
            body: {
                topic: config.topic,
                scenes: config.scenes,
                art_style: config.art_style,
                avatar_persona: config.avatar_persona,
                output_type: config.output_type,
                chunking_mode: config.chunking_mode || 'auto',
            },
        });
        currentStoryboardData = data.script || { title: config.topic, scenes: [] };
        renderScenesList();
    } catch (err) {
        container.innerHTML = `<div class="text-rose-400 text-center py-8">Storyboard preview failed: ${escapeHtml(err.message)}</div>`;
        showToast(`Storyboard preview failed: ${err.message}`, 'error');
    }
}

export function initStoryboardModal() {
    const modal = $('storyboard-modal');
    const close = () => modal?.classList.add('hidden');
    $('btn-close-storyboard')?.addEventListener('click', close);
    $('btn-cancel-storyboard')?.addEventListener('click', close);

    $('storyboard-scenes-list')?.addEventListener('input', (e) => {
        const target = e.target.closest('.sb-field');
        if (!target || !currentStoryboardData || !currentStoryboardData.scenes) return;
        const idx = parseInt(target.dataset.idx, 10);
        const field = target.dataset.field;
        if (currentStoryboardData.scenes[idx] && field) {
            currentStoryboardData.scenes[idx][field] = target.value;
        }
    });

    $('storyboard-scenes-list')?.addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-action="preview-keyframe"]');
        if (!btn || !currentStoryboardData) return;
        const idx = parseInt(btn.dataset.idx, 10);
        const scene = currentStoryboardData.scenes[idx];
        if (!scene) return;

        await withBusy(btn, 'Rendering...', async () => {
            try {
                const res = await apiFetch('/api/v1/image/generate', {
                    method: 'POST',
                    body: {
                        prompt: scene.visual_prompt || scene.narration || scene.title,
                        art_style: storyboardConfig?.art_style || 'Cinematic 35mm (Volumetric Lighting)',
                        resolution: storyboardConfig?.resolution || '16:9_hd',
                        persona_id: storyboardConfig?.avatar_persona || 'maya_fintech',
                        include_persona_anchor: false,
                    },
                });
                const imgUrl = res.image_url || res.url;
                if (imgUrl) {
                    scene.keyframe_url = imgUrl;
                    const box = $(`sb-preview-box-${idx}`);
                    if (box) box.innerHTML = `<img src="${escapeHtml(imgUrl)}" alt="Scene keyframe" class="w-full h-full object-cover">`;
                    showToast(`Keyframe ready for Scene ${idx + 1}.`, 'success');
                }
            } catch (err) {
                showToast(`Keyframe preview failed: ${err.message}`, 'error');
            }
        });
    });

    $('btn-render-storyboard')?.addEventListener('click', async () => {
        if (!currentStoryboardData || !storyboardConfig) return;
        const btn = $('btn-render-storyboard');
        await withBusy(btn, 'Starting Render...', async () => {
            try {
                const res = await apiFetch('/api/v1/generate/from-storyboard', {
                    method: 'POST',
                    allow409: true,
                    body: {
                        title: currentStoryboardData.title || storyboardConfig.topic,
                        art_style: storyboardConfig.art_style,
                        resolution: storyboardConfig.resolution,
                        language: storyboardConfig.language,
                        voice: storyboardConfig.voice,
                        speech_rate: storyboardConfig.speech_rate,
                        compiler_engine: storyboardConfig.compiler_engine,
                        avatar_persona: storyboardConfig.avatar_persona,
                        avatar_layout: storyboardConfig.avatar_layout,
                        burn_subtitles: storyboardConfig.burn_subtitles,
                        auto_clean: storyboardConfig.auto_clean,
                        intro_video_url: storyboardConfig.intro_video_url,
                        outro_video_url: storyboardConfig.outro_video_url,
                        pitch: storyboardConfig.pitch,
                        volume: '+0%',
                        voice_provider: storyboardConfig.voice_provider,
                        elevenlabs_api_key: storyboardConfig.elevenlabs_api_key,
                        elevenlabs_voice_id: storyboardConfig.elevenlabs_voice_id,
                        stability: storyboardConfig.stability,
                        similarity_boost: storyboardConfig.similarity_boost,
                        output_type: storyboardConfig.output_type,
                        motion_graphics: storyboardConfig.motion_graphics,
                        background_music: storyboardConfig.background_music,
                        scenes: currentStoryboardData.scenes,
                    },
                });
                if (res.status === 'started') {
                    close();
                    showToast('Storyboard render started.', 'success');
                } else {
                    showToast(res.detail || 'Could not start storyboard render.', 'warn');
                }
            } catch (err) {
                showToast(`Render failed: ${err.message}`, 'error');
            }
        });
    });
}
