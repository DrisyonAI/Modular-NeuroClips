/**
 * Batch & Voice Cloning Controller:
 * - Mic / Audio Upload Voice Cloning & Persona Management
 * - PPTX / XLSX Slide Deck Batch Audio
 * - Curriculum Batch Video Queue
 */
import { apiFetch, apiUpload } from '../core/api.js';
import { $, escapeHtml, withBusy } from '../core/dom.js';
import { loadVoicePersonas } from '../core/presets.js';
import { getState } from '../core/store.js';
import { confirmDialog, showToast } from '../core/toast.js';

let mediaRecorder = null;
let recordedChunks = [];
let clonedAudioBlob = null;
let curriculumPollTimer = null;

function setBatchSubtab(tab) {
    ['clone', 'slides', 'curriculum'].forEach((t) => {
        $(`batch-subtab-${t}`)?.classList.toggle('seg-btn-active', t === tab);
        $(`batch-panel-${t}`)?.classList.toggle('hidden', t !== tab);
    });
}

export function renderVoiceLibrary() {
    const grid = $('cloned-voice-library-grid');
    if (!grid) return;
    const { personas } = getState();
    const list = Array.isArray(personas) ? personas : [];
    if (!list.length) {
        grid.innerHTML = '<div class="text-slate-500 py-4 text-center">No personas registered yet.</div>';
        return;
    }

    grid.innerHTML = list.map((p) => `
        <div class="surface-inset p-2.5 rounded-xl flex items-center justify-between gap-2">
            <div class="min-w-0">
                <div class="font-semibold text-white truncate">${escapeHtml(p.display_name)}</div>
                <div class="text-[10px] font-mono text-slate-400">${escapeHtml(p.canonical_voice || 'Custom')}</div>
            </div>
            <div class="flex items-center gap-1.5 shrink-0">
                <button type="button" data-action="use-voice" data-voice="${escapeHtml(p.canonical_voice)}" data-name="${escapeHtml(p.display_name)}" class="px-2 py-1 rounded bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 text-[11px] font-semibold">Use</button>
                ${p.is_custom ? `<button type="button" data-action="delete-voice" data-id="${escapeHtml(p.persona_id)}" data-name="${escapeHtml(p.display_name)}" class="px-2 py-1 rounded bg-rose-500/15 hover:bg-rose-500/25 text-rose-300 text-[11px]">Delete</button>` : ''}
            </div>
        </div>
    `).join('');
}

async function toggleMicRecording() {
    const label = $('mic-record-label');
    if (mediaRecorder && mediaRecorder.state === 'recording') {
        mediaRecorder.stop();
        if (label) label.innerText = 'Record 15s Sample';
        return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        showToast('Microphone API unavailable in this browser context.', 'warn');
        return;
    }
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        recordedChunks = [];
        mediaRecorder = new MediaRecorder(stream);
        mediaRecorder.ondataavailable = (e) => { if (e.data.size > 0) recordedChunks.push(e.data); };
        mediaRecorder.onstop = () => {
            clonedAudioBlob = new Blob(recordedChunks, { type: 'audio/webm' });
            stream.getTracks().forEach((tr) => tr.stop());
            if ($('clone-sample-filename')) $('clone-sample-filename').innerText = 'Microphone capture ready';
            showToast('Microphone voice sample captured.', 'success');
        };
        mediaRecorder.start();
        if (label) label.innerText = 'Stop Recording...';
    } catch (err) {
        showToast(`Microphone denied: ${err.message}`, 'error');
    }
}

export function initBatchTab() {
    $('batch-subtab-clone')?.addEventListener('click', () => setBatchSubtab('clone'));
    $('batch-subtab-slides')?.addEventListener('click', () => setBatchSubtab('slides'));
    $('batch-subtab-curriculum')?.addEventListener('click', () => setBatchSubtab('curriculum'));

    $('btn-record-mic')?.addEventListener('click', toggleMicRecording);
    $('clone-file-upload')?.addEventListener('change', (e) => {
        const f = e.target.files?.[0];
        if (!f) return;
        clonedAudioBlob = f;
        if ($('clone-sample-filename')) $('clone-sample-filename').innerText = f.name;
    });

    $('btn-clone-voice')?.addEventListener('click', async () => {
        const displayName = $('clone-name-input')?.value.trim();
        if (!displayName) {
            showToast('Enter a persona display name.', 'warn');
            return;
        }
        if (!clonedAudioBlob) {
            showToast('Record or upload a voice sample first.', 'warn');
            return;
        }
        const fd = new FormData();
        fd.append('audio_file', clonedAudioBlob, clonedAudioBlob.name || 'sample.webm');
        fd.append('display_name', displayName);
        fd.append('gender', $('clone-gender-select')?.value || 'female');
        fd.append('target_locale', $('clone-locale-select')?.value || 'en-IN');

        await withBusy($('btn-clone-voice'), 'Cloning...', async () => {
            try {
                await apiUpload('/api/v1/voice/clone', fd);
                clonedAudioBlob = null;
                if ($('clone-name-input')) $('clone-name-input').value = '';
                if ($('clone-sample-filename')) $('clone-sample-filename').innerText = '.mp3, .wav, .m4a, .ogg';
                await loadVoicePersonas();
                renderVoiceLibrary();
                showToast(`Voice persona "${displayName}" registered across all tabs.`, 'success');
            } catch (err) {
                showToast(`Voice clone failed: ${err.message}`, 'error');
            }
        });
    });

    $('btn-refresh-personas')?.addEventListener('click', async () => {
        await loadVoicePersonas();
        renderVoiceLibrary();
    });

    $('cloned-voice-library-grid')?.addEventListener('click', async (e) => {
        const useBtn = e.target.closest('[data-action="use-voice"]');
        if (useBtn) {
            const voiceId = useBtn.dataset.voice;
            if ($('voice-select')) $('voice-select').value = voiceId;
            showToast(`Selected "${useBtn.dataset.name}" for Create tab.`, 'success');
            return;
        }
        const delBtn = e.target.closest('[data-action="delete-voice"]');
        if (delBtn) {
            const ok = await confirmDialog({
                title: 'Delete Voice Persona',
                message: `Delete cloned voice "${delBtn.dataset.name}"?`,
                confirmLabel: 'Delete',
                danger: true,
            });
            if (!ok) return;
            try {
                await apiFetch(`/api/v1/voice/personas/${encodeURIComponent(delBtn.dataset.id)}`, { method: 'DELETE' });
                await loadVoicePersonas();
                renderVoiceLibrary();
                showToast('Voice persona deleted.', 'info');
            } catch (err) {
                showToast(`Delete failed: ${err.message}`, 'error');
            }
        }
    });

    // Slide Deck Batch
    $('batch-slide-file-input')?.addEventListener('change', (e) => {
        const f = e.target.files?.[0];
        if ($('batch-slide-filename')) $('batch-slide-filename').innerText = f ? f.name : 'No file selected';
    });

    $('btn-batch-slides-run')?.addEventListener('click', async () => {
        const file = $('batch-slide-file-input')?.files?.[0];
        if (!file) {
            showToast('Select a .pptx or .xlsx deck first.', 'warn');
            return;
        }
        const fd = new FormData();
        fd.append('file', file);
        fd.append('module_num', $('batch-slide-module')?.value || '1');
        fd.append('persona_id', $('batch-slide-persona')?.value || 'maya_fintech');
        fd.append('slide_numbering', $('batch-slide-numbering')?.value || 'lesson_relative');
        fd.append('speech_rate', $('batch-slide-rate')?.value || '1.0');
        fd.append('skip_existing', $('batch-slide-skip-chk')?.checked ? 'true' : 'false');

        await withBusy($('btn-batch-slides-run'), 'Processing...', async () => {
            try {
                const res = await apiUpload('/api/v1/voice/batch-slides-upload', fd);
                const files = Array.isArray(res.files) ? res.files : [];
                if ($('batch-slide-results')) {
                    $('batch-slide-results').innerHTML = files.length
                        ? files.map((f) => `<div class="py-1 border-b border-slate-800/70 text-emerald-300 truncate">${escapeHtml(f)}</div>`).join('')
                        : 'No slide tracks generated.';
                }
                showToast(`Generated ${res.successful_slides}/${res.total_slides} slide tracks.`, 'success');
            } catch (err) {
                showToast(`Slide batch failed: ${err.message}`, 'error');
            }
        });
    });

    // Curriculum Video Batch
    const stopCurriculumPoll = () => {
        if (curriculumPollTimer) {
            clearInterval(curriculumPollTimer);
            curriculumPollTimer = null;
        }
    };

    $('btn-curriculum-batch-start')?.addEventListener('click', async () => {
        const courseId = $('curriculum-batch-course-id')?.value.trim() || 'COURSE_BATCH_01';
        const modId = parseInt($('curriculum-batch-module-id')?.value || '1', 10) || 1;
        await withBusy($('btn-curriculum-batch-start'), 'Queuing...', async () => {
            try {
                const res = await apiFetch('/api/v1/batch/curriculum', {
                    method: 'POST',
                    body: {
                        course_id: courseId,
                        module_id: modId,
                        resolution: $('curriculum-batch-res')?.value || '16:9_hd',
                        concurrency: parseInt($('curriculum-batch-concurrency')?.value || '2', 10) || 2,
                    },
                });
                if (res.status === 'queued') {
                    showToast(`Queued curriculum batch ${courseId} (Module ${modId}).`, 'success');
                    stopCurriculumPoll();
                    curriculumPollTimer = setInterval(async () => {
                        try {
                            const st = await apiFetch(`/api/v1/batch/curriculum/status/${encodeURIComponent(courseId)}`);
                            const pct = Number(st.progress_percent || 0);
                            if ($('curriculum-batch-pct')) $('curriculum-batch-pct').innerText = `${pct}%`;
                            if ($('curriculum-batch-progress')) $('curriculum-batch-progress').style.width = `${pct}%`;
                            if ($('curriculum-batch-status')) {
                                $('curriculum-batch-status').innerText = `Status: ${st.status} | Completed: ${st.completed || 0}/${st.total || 0}`;
                            }
                            if (st.status === 'completed' || st.status === 'failed') {
                                stopCurriculumPoll();
                            }
                        } catch (_) {
                            stopCurriculumPoll();
                        }
                    }, 3000);
                }
            } catch (err) {
                showToast(`Curriculum batch failed: ${err.message}`, 'error');
            }
        });
    });
}
