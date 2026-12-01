/**
 * Unified Media Library Controller (Rendered Videos, Uploaded Clips, Voice/SCORM hooks)
 * Includes the 5-state HTML5 video lifecycle model & rendering-progress card state.
 */
import { apiFetch, apiUpload } from '../core/api.js';
import { $, escapeHtml, refreshIcons, withBusy } from '../core/dom.js';
import { getState, setState } from '../core/store.js';
import { confirmDialog, showToast } from '../core/toast.js';
import { openScormSimulator } from '../modals/scormSimulator.js';

export const VIDEO_STATES = {
    RENDERING: 'RENDERING',
    READY: 'READY',
    LOADING_VIDEO: 'LOADING_VIDEO',
    PLAYABLE: 'PLAYABLE',
    ERROR: 'ERROR',
};

let LAST_FETCHED_COMPLETED_JOB_ID = null;
let CACHED_GALLERY_FINGERPRINT = '';
let switchWorkspaceFn = null;
let onRecreateFn = null;
let currentLibScope = 'finals';

export function registerLibraryHooks({ switchWorkspace, onRecreate = null }) {
    switchWorkspaceFn = switchWorkspace;
    onRecreateFn = onRecreate;
}

export function setVideoCardState(cardId, nextState, detail = '') {
    const state = getState();
    state.videoStateCache[cardId] = nextState;
    const badge = $(`state-badge-${cardId}`);
    if (!badge) return;
    const map = {
        RENDERING: { text: 'Rendering', cls: 'bg-sky-500/20 text-sky-300 border-sky-500/30' },
        READY: { text: 'Ready', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30' },
        LOADING_VIDEO: { text: 'Loading', cls: 'bg-amber-500/20 text-amber-300 border-amber-500/30' },
        PLAYABLE: { text: 'Playable', cls: 'bg-emerald-500/25 text-emerald-200 border-emerald-400/40' },
        ERROR: { text: detail ? `Error: ${detail}` : 'Playback Error', cls: 'bg-rose-500/20 text-rose-300 border-rose-500/30' },
    };
    const meta = map[nextState] || map.READY;
    badge.innerText = meta.text;
    badge.className = `text-[10px] px-2 py-0.5 rounded-full border font-mono ${meta.cls}`;
}

export function onVideoLifecycleEvent(cardId, eventName) {
    if (eventName === 'loadedmetadata' || eventName === 'waiting') {
        setVideoCardState(cardId, VIDEO_STATES.LOADING_VIDEO);
    } else if (eventName === 'loadeddata' || eventName === 'canplay' || eventName === 'playing') {
        setVideoCardState(cardId, VIDEO_STATES.PLAYABLE);
    } else if (eventName === 'error') {
        setVideoCardState(cardId, VIDEO_STATES.ERROR, 'Codec/Source');
    }
}

export function updateVaultRenderingCard(job) {
    const grid = $('gallery-grid');
    if (!grid || !job) return;
    let card = $('rendering-job-card');
    if (!card) {
        card = document.createElement('div');
        card.id = 'rendering-job-card';
        card.className = 'surface-inset p-4 rounded-xl space-y-2.5 border border-sky-500/40';
        grid.prepend(card);
    }
    const pct = Math.max(0, Math.min(100, Number(job.progress_percent ?? job.progress ?? 0)));
    card.innerHTML = `
        <div class="flex items-center justify-between text-xs">
            <span class="font-semibold text-white truncate">${escapeHtml(job.topic || 'Active Render')}</span>
            <span class="text-[10px] px-2 py-0.5 rounded-full bg-sky-500/20 text-sky-300 font-mono">RENDERING ${pct}%</span>
        </div>
        <div class="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div class="h-full bg-sky-500 transition-all" style="width:${pct}%"></div>
        </div>
        <div class="text-[11px] font-mono text-slate-400 truncate">${escapeHtml(job.current_step || 'Synthesizing scenes...')}</div>
    `;
}

export function removeVaultRenderingCard() {
    $('rendering-job-card')?.remove();
}

export function markCompletedJobFetched(jobId) {
    LAST_FETCHED_COMPLETED_JOB_ID = jobId;
}

export function hasFetchedCompletedJob(jobId) {
    return Boolean(jobId && LAST_FETCHED_COMPLETED_JOB_ID === jobId);
}

function renderRecentOutputsStrip(videos) {
    const list = $('create-recent-list');
    if (!list) return;
    const recent = (videos || []).slice(0, 3);
    if (!recent.length) {
        list.innerHTML = '<div class="text-slate-500 text-[11px]">No renders in library yet.</div>';
        return;
    }
    list.innerHTML = recent.map((v) => {
        const isImg = v.filename.toLowerCase().endsWith('.png') || v.filename.toLowerCase().endsWith('.jpg');
        return `
            <div class="surface-inset rounded-lg px-2.5 py-2 flex items-center justify-between gap-2">
                <div class="min-w-0">
                    <div class="font-medium text-slate-200 truncate" title="${escapeHtml(v.filename)}">${escapeHtml(v.filename)}</div>
                    <div class="text-[10px] font-mono text-slate-500">${escapeHtml(v.size_mb)} MB</div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                    <a href="${escapeHtml(v.url)}" download class="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px]">Save</a>
                    ${!isImg ? `<button type="button" data-action="quick-scorm" data-file="${escapeHtml(v.filename)}" class="px-2 py-1 rounded bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 text-[11px] font-semibold">SCORM</button>` : ''}
                </div>
            </div>
        `;
    }).join('');
}

function syncVideoDropdowns(videos, uploadedAssets) {
    const scormSel = $('scorm-gen-video-select');
    if (scormSel) {
        const prev = scormSel.value;
        const mp4s = (videos || []).filter((v) => !v.filename.toLowerCase().endsWith('.png'));
        scormSel.innerHTML = '<option value="">Latest rendered video (auto-detect)</option>'
            + mp4s.map((v) => `<option value="${escapeHtml(v.filename)}">${escapeHtml(v.filename)} (${escapeHtml(v.size_mb)} MB)</option>`).join('');
        if (prev && mp4s.some((v) => v.filename === prev)) scormSel.value = prev;
    }

    ['intro-video-select', 'outro-video-select'].forEach((selId) => {
        const sel = $(selId);
        if (!sel) return;
        const prev = sel.value;
        sel.innerHTML = '<option value="">None</option>'
            + (uploadedAssets || []).map((a) => `<option value="${escapeHtml(a.url)}">${escapeHtml(a.filename)}</option>`).join('');
        if (prev) sel.value = prev;
    });
}

function bindVideoCardLifecycle(grid) {
    grid.querySelectorAll('video[data-card-id]').forEach((vid) => {
        const cardId = vid.dataset.cardId;
        ['loadedmetadata', 'loadeddata', 'canplay', 'waiting', 'playing', 'error'].forEach((evName) => {
            vid.addEventListener(evName, () => onVideoLifecycleEvent(cardId, evName));
        });
    });
}

function renderGalleryCards(videos) {
    const grid = $('gallery-grid');
    if (!grid) return;

    const filtered = (videos || []).filter((v) => {
        if (currentLibScope === 'finals') return v.is_final !== false;
        if (currentLibScope === 'favorites') return Boolean(v.favorited);
        return true;
    });

    if (!filtered.length) {
        const emptyMsg = currentLibScope === 'favorites'
            ? 'No favorited renders yet. Click the ★ button on any production to keep it here.'
            : 'No rendered outputs yet. Generate a video or slide in Create!';
        grid.innerHTML = `<div class="text-xs text-slate-500 col-span-full text-center py-8">${emptyMsg}</div>`;
        return;
    }

    grid.innerHTML = filtered.map((v, idx) => {
        const safeId = `gal_${idx}`;
        const isImg = v.filename.toLowerCase().endsWith('.png') || v.filename.toLowerCase().endsWith('.jpg');
        const isPortrait = v.aspect === '9:16';
        const frameClass = isPortrait ? 'aspect-[9/16] max-h-72 mx-auto' : 'aspect-video w-full';
        const titleLabel = v.metadata?.title || v.filename;
        const favCls = v.favorited
            ? 'text-amber-300 bg-amber-500/20 border-amber-400/40'
            : 'text-slate-400 bg-slate-800/80 border-slate-700 hover:text-amber-200';
        return `
            <div class="surface-inset p-3.5 rounded-xl space-y-2.5 flex flex-col justify-between" id="card-${safeId}">
                <div class="flex items-center justify-between gap-2 text-xs">
                    <span class="font-semibold text-slate-200 truncate" title="${escapeHtml(titleLabel)}">${escapeHtml(titleLabel)}</span>
                    <div class="flex items-center gap-1.5 shrink-0">
                        <button type="button" data-action="toggle-favorite" data-file="${escapeHtml(v.filename)}" data-fav="${v.favorited ? '1' : '0'}" title="Toggle Favorite" class="px-1.5 py-0.5 rounded border text-[11px] leading-none ${favCls}">&#9733;</button>
                        <span id="state-badge-${safeId}" class="text-[10px] px-2 py-0.5 rounded-full border font-mono bg-emerald-500/20 text-emerald-300 border-emerald-500/30">Ready</span>
                    </div>
                </div>
                <div class="rounded-lg bg-black overflow-hidden flex items-center justify-center ${frameClass}">
                    ${isImg
                        ? `<img src="${escapeHtml(v.url)}" alt="${escapeHtml(v.filename)}" class="w-full h-full object-contain">`
                        : `<video data-card-id="${safeId}" src="${escapeHtml(v.url)}" controls preload="metadata" class="w-full h-full object-contain"></video>`}
                </div>
                <div class="flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
                    <span class="font-mono text-slate-500">${escapeHtml(v.size_mb)} MB${v.aspect ? ` · ${escapeHtml(v.aspect)}` : ''}</span>
                    <div class="flex flex-wrap items-center gap-1.5">
                        ${v.metadata ? `<button type="button" data-action="recreate-gallery" data-file="${escapeHtml(v.filename)}" class="px-2 py-1 rounded bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 font-semibold">Recreate</button>` : ''}
                        <a href="${escapeHtml(v.url)}" download class="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200">Save</a>
                        ${v.srt_url ? `<a href="${escapeHtml(v.srt_url)}" download class="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-300">SRT</a>` : ''}
                        ${!isImg ? `<button type="button" data-action="export-scorm" data-file="${escapeHtml(v.filename)}" class="px-2 py-1 rounded bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 font-semibold">SCORM</button>` : ''}
                        <button type="button" data-action="delete-gallery" data-file="${escapeHtml(v.filename)}" class="px-2 py-1 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-300">Delete</button>
                    </div>
                </div>
            </div>
        `;
    }).join('');

    bindVideoCardLifecycle(grid);
    refreshIcons(grid);
}

export async function refreshGallery(force = false) {
    try {
        const data = await apiFetch('/api/v1/gallery');
        const videos = Array.isArray(data.videos) ? data.videos : [];
        const fingerprint = videos.map((v) => `${v.filename}:${v.size_mb}:${v.created_at}:${v.favorited ? 1 : 0}`).join('|');
        if (!force && fingerprint === CACHED_GALLERY_FINGERPRINT) return;
        CACHED_GALLERY_FINGERPRINT = fingerprint;

        setState({ gallery: videos });
        renderRecentOutputsStrip(videos.filter((v) => v.is_final !== false));
        syncVideoDropdowns(videos, getState().videoAssets);
        renderGalleryCards(videos);
    } catch (_) {}
}

export async function refreshVideoAssets() {
    try {
        const data = await apiFetch('/api/v1/assets/videos');
        const assets = Array.isArray(data.assets) ? data.assets : [];
        setState({ videoAssets: assets });
        syncVideoDropdowns(getState().gallery, assets);

        const grid = $('library-uploads-grid');
        if (!grid) return;
        if (!assets.length) {
            grid.innerHTML = '<div class="text-xs text-slate-500 col-span-full text-center py-8">No uploaded clips or bumpers yet.</div>';
            return;
        }
        grid.innerHTML = assets.map((a) => `
            <div class="surface-inset p-3.5 rounded-xl space-y-2.5 flex flex-col justify-between">
                <div class="flex items-center justify-between gap-2 text-xs">
                    <span class="font-semibold text-slate-200 truncate" title="${escapeHtml(a.filename)}">${escapeHtml(a.filename)}</span>
                    <span class="text-[10px] font-mono text-slate-400">${escapeHtml(a.size_mb || 0)} MB</span>
                </div>
                <div class="rounded-lg bg-black aspect-video overflow-hidden">
                    <video src="${escapeHtml(a.url)}" controls preload="metadata" class="w-full h-full object-contain"></video>
                </div>
                <div class="flex items-center justify-end gap-2 text-[11px]">
                    <button type="button" data-action="use-as-intro" data-url="${escapeHtml(a.url)}" class="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-sky-300">Use as Intro</button>
                    <button type="button" data-action="delete-asset" data-file="${escapeHtml(a.filename)}" class="px-2.5 py-1 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-300">Delete</button>
                </div>
            </div>
        `).join('');
    } catch (_) {}
}

export async function exportVideoAsScorm(filename) {
    try {
        const data = await apiFetch(`/api/v1/scorm/export/${encodeURIComponent(filename)}?module_id=1`, { method: 'POST' });
        if (data.status === 'ok') {
            showToast(`SCORM ZIP built (${data.size_mb} MB, ${data.questions_count} questions).`, 'success', {
                actionLabel: 'Simulate',
                onAction: () => openScormSimulator(data.package_name),
            });
            if ($('btn-refresh-scorm-packages')) $('btn-refresh-scorm-packages').click();
        }
    } catch (err) {
        showToast(`SCORM export failed: ${err.message}`, 'error');
    }
}

export function initLibraryTab() {
    $('btn-jump-library')?.addEventListener('click', () => {
        if (switchWorkspaceFn) switchWorkspaceFn('library');
    });

    document.querySelectorAll('.lib-filter-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            const target = btn.dataset.libFilter;
            document.querySelectorAll('.lib-filter-btn').forEach((b) => b.classList.remove('seg-btn-active'));
            btn.classList.add('seg-btn-active');
            const isUploads = target === 'uploads';
            $('gallery-grid')?.classList.toggle('hidden', isUploads);
            $('library-uploads-grid')?.classList.toggle('hidden', !isUploads);
            if (!isUploads) {
                currentLibScope = target;
                renderGalleryCards(getState().gallery);
            }
        });
    });

    $('asset-upload-input')?.addEventListener('change', async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        const fd = new FormData();
        fd.append('file', file);
        try {
            const data = await apiUpload('/api/v1/assets/upload-video', fd);
            showToast(`Uploaded clip: ${data.filename}`, 'success');
            await refreshVideoAssets();
        } catch (err) {
            showToast(`Upload failed: ${err.message}`, 'error');
        } finally {
            e.target.value = '';
        }
    });

    $('btn-clear-gallery')?.addEventListener('click', async () => {
        const ok = await confirmDialog({
            title: 'Clear All Rendered Outputs',
            message: 'Delete every rendered video and slide from output storage? Uploaded clips remain untouched.',
            confirmLabel: 'Clear All',
            danger: true,
        });
        if (!ok) return;
        await withBusy($('btn-clear-gallery'), 'Clearing...', async () => {
            try {
                await apiFetch('/api/v1/gallery/clear', { method: 'POST' });
                showToast('Rendered gallery cleared.', 'success');
                await refreshGallery(true);
            } catch (err) {
                showToast(`Clear failed: ${err.message}`, 'error');
            }
        });
    });

    $('gallery-grid')?.addEventListener('click', async (e) => {
        const favBtn = e.target.closest('[data-action="toggle-favorite"]');
        if (favBtn) {
            const filename = favBtn.dataset.file;
            const nextFav = favBtn.dataset.fav !== '1';
            try {
                await apiFetch('/api/v1/gallery/favorite', {
                    method: 'POST',
                    body: { filename, favorited: nextFav },
                });
                await refreshGallery(true);
            } catch (err) {
                showToast(`Favorite failed: ${err.message}`, 'error');
            }
            return;
        }
        const recBtn = e.target.closest('[data-action="recreate-gallery"]');
        if (recBtn) {
            const item = (getState().gallery || []).find((v) => v.filename === recBtn.dataset.file);
            if (item?.metadata && onRecreateFn) {
                onRecreateFn(item.metadata);
            }
            return;
        }
        const delBtn = e.target.closest('[data-action="delete-gallery"]');
        if (delBtn) {
            const filename = delBtn.dataset.file;
            try {
                await apiFetch(`/api/v1/gallery/${encodeURIComponent(filename)}`, { method: 'DELETE' });
                await refreshGallery(true);
                showToast(`Deleted ${filename}.`, 'info', {
                    durationMs: 6000,
                    actionLabel: 'Undo',
                    onAction: async () => {
                        try {
                            await apiFetch(`/api/v1/gallery/restore/${encodeURIComponent(filename)}`, { method: 'POST' });
                            await refreshGallery(true);
                            showToast(`Restored ${filename}.`, 'success');
                        } catch (reErr) {
                            showToast(`Restore failed: ${reErr.message}`, 'error');
                        }
                    },
                });
            } catch (err) {
                showToast(`Delete failed: ${err.message}`, 'error');
            }
            return;
        }
        const scormBtn = e.target.closest('[data-action="export-scorm"]');
        if (scormBtn) {
            await exportVideoAsScorm(scormBtn.dataset.file);
        }
    });

    $('create-recent-list')?.addEventListener('click', async (e) => {
        const btn = e.target.closest('[data-action="quick-scorm"]');
        if (btn) await exportVideoAsScorm(btn.dataset.file);
    });

    $('library-uploads-grid')?.addEventListener('click', async (e) => {
        const delBtn = e.target.closest('[data-action="delete-asset"]');
        if (delBtn) {
            const filename = delBtn.dataset.file;
            const ok = await confirmDialog({
                title: 'Delete Uploaded Clip',
                message: `Delete ${filename}?`,
                confirmLabel: 'Delete',
                danger: true,
            });
            if (!ok) return;
            try {
                await apiFetch(`/api/v1/assets/videos/${encodeURIComponent(filename)}`, { method: 'DELETE' });
                showToast(`Deleted ${filename}`, 'info');
                await refreshVideoAssets();
            } catch (err) {
                showToast(`Delete failed: ${err.message}`, 'error');
            }
            return;
        }
        const useBtn = e.target.closest('[data-action="use-as-intro"]');
        if (useBtn && $('intro-video-select')) {
            $('intro-video-select').value = useBtn.dataset.url;
            showToast('Selected clip as Intro Bumper in Pro Controls.', 'success');
            if (switchWorkspaceFn) switchWorkspaceFn('create');
        }
    });
}
