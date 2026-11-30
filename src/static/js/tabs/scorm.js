/**
 * Unified SCORM & LMS Controller:
 * - Standard Video Course Packager (Library source OR direct MP4/ZIP upload via single CTA)
 * - NeuroBranch Interactive Decision Scenario Builder
 * - SCORM Package Vault with Simulate (scorm-again) & SCORM Cloud Dispatch
 */
import { apiFetch, apiUpload } from '../core/api.js';
import { $, escapeHtml, withBusy } from '../core/dom.js';
import { getState, setState } from '../core/store.js';
import { confirmDialog, promptDialog, showToast } from '../core/toast.js';
import { openQuizBankModal } from '../modals/quizBank.js';
import { openScormSimulator } from '../modals/scormSimulator.js';

let scormMediaSource = 'vault'; // 'vault' | 'upload'
let activeScenarioDag = null;

export async function refreshScormPackages() {
    const container = $('scorm-packages-table');
    if (!container) return;
    try {
        const data = await apiFetch('/api/v1/scorm/packages');
        const packages = Array.isArray(data.packages) ? data.packages : [];
        setState({ scormPackages: packages });
        if (!packages.length) {
            container.innerHTML = '<div class="text-slate-500 text-center py-6">No SCORM packages built yet.</div>';
            return;
        }
        container.innerHTML = packages.map((p) => `
            <div class="surface-inset p-3 rounded-xl flex items-center justify-between gap-2 text-xs font-mono">
                <div class="min-w-0">
                    <div class="font-semibold text-slate-200 truncate" title="${escapeHtml(p.filename)}">${escapeHtml(p.filename)}</div>
                    <div class="text-[10px] text-slate-500">${escapeHtml(p.size_mb)} MB</div>
                </div>
                <div class="flex items-center gap-1.5 shrink-0">
                    <button type="button" data-action="simulate-scorm" data-pkg="${escapeHtml(p.filename)}" class="px-2 py-1 rounded bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 font-semibold">Simulate</button>
                    <button type="button" data-action="cloud-deploy-scorm" data-pkg="${escapeHtml(p.filename)}" class="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700">Cloud</button>
                    <a href="${escapeHtml(p.download_url)}" download class="px-2 py-1 rounded bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 border border-indigo-500/30 font-semibold">ZIP</a>
                </div>
            </div>
        `).join('');
    } catch (_) {}
}

function setScormSubtab(tab) {
    $('scorm-subtab-standard')?.classList.toggle('seg-btn-active', tab === 'standard');
    $('scorm-subtab-branching')?.classList.toggle('seg-btn-active', tab === 'branching');
    $('scorm-panel-standard')?.classList.toggle('hidden', tab !== 'standard');
    $('scorm-panel-branching')?.classList.toggle('hidden', tab !== 'branching');
}

function setMediaSource(source) {
    scormMediaSource = source === 'upload' ? 'upload' : 'vault';
    const vaultBtn = $('scorm-source-vault-btn');
    const uploadBtn = $('scorm-source-upload-btn');
    if (vaultBtn && uploadBtn) {
        vaultBtn.className = scormMediaSource === 'vault'
            ? 'px-2.5 py-1 rounded text-[11px] font-semibold bg-sky-600/25 text-sky-200'
            : 'px-2.5 py-1 rounded text-[11px] font-semibold text-slate-400';
        uploadBtn.className = scormMediaSource === 'upload'
            ? 'px-2.5 py-1 rounded text-[11px] font-semibold bg-sky-600/25 text-sky-200'
            : 'px-2.5 py-1 rounded text-[11px] font-semibold text-slate-400';
    }
    $('scorm-source-vault-pane')?.classList.toggle('hidden', scormMediaSource !== 'vault');
    $('scorm-source-upload-pane')?.classList.toggle('hidden', scormMediaSource !== 'upload');
}

async function handleBuildStandardScorm() {
    const courseTitle = $('scorm-gen-course-title')?.value.trim() || 'Untitled Course';
    const courseId = $('scorm-gen-course-id')?.value.trim() || 'COURSE_01';
    const modNum = $('scorm-gen-module-number')?.value.trim() || '1';
    const modName = $('scorm-gen-module-name')?.value.trim() || 'Foundations';
    const lesNum = $('scorm-gen-lesson-number')?.value.trim() || `${modNum}.1`;
    const lesName = $('scorm-gen-lesson-name')?.value.trim() || modName;
    const passPct = parseInt($('scorm-gen-pass')?.value || '70', 10);
    const scormVer = $('scorm-gen-version')?.value || '1.2';
    const includeQuiz = Boolean($('scorm-upload-quiz')?.checked);
    const btn = $('scorm-build-primary-btn');

    await withBusy(btn, 'Packaging SCORM...', async () => {
        try {
            let data;
            if (scormMediaSource === 'upload') {
                const file = $('scorm-upload-file')?.files?.[0];
                if (!file) {
                    showToast('Select an .mp4 or .zip file first.', 'warn');
                    return;
                }
                const fd = new FormData();
                fd.append('file', file);
                fd.append('course_title', courseTitle);
                fd.append('course_id', courseId);
                fd.append('module_title', `Module ${modNum}: ${modName}`);
                fd.append('topic', `${lesNum} ${lesName}`);
                fd.append('module_id', String(parseInt(modNum, 10) || 1));
                fd.append('module_number', modNum);
                fd.append('module_name', modName);
                fd.append('lesson_number', lesNum);
                fd.append('lesson_name', lesName);
                fd.append('pass_percentage', String(passPct));
                fd.append('scorm_version', scormVer);
                fd.append('include_quiz', includeQuiz ? 'true' : 'false');
                data = await apiUpload('/api/v1/scorm/build-from-upload', fd);
            } else {
                const videoFile = $('scorm-gen-video-select')?.value || '';
                const introVideo = $('scorm-gen-intro-video')?.value.trim() || null;
                const contextText = $('scorm-context-paste-input')?.value.trim() || null;
                data = await apiFetch('/api/v1/scorm/custom-build', {
                    method: 'POST',
                    body: {
                        course_title: courseTitle,
                        course_id: courseId,
                        module_title: `Module ${modNum}: ${modName}`,
                        module_id: parseInt($('scorm-gen-module-id')?.value || modNum, 10) || 1,
                        module_number: modNum,
                        module_name: modName,
                        lesson_title: `${lesNum}: ${lesName}`,
                        lesson_number: lesNum,
                        lesson_name: lesName,
                        lesson_id: `L${modNum}01`,
                        topic: `${lesNum} ${lesName}`,
                        video_filename: videoFile || null,
                        intro_video_filename: introVideo,
                        context_text: contextText,
                        pass_percentage: passPct,
                        scorm_version: scormVer,
                    },
                });
            }

            if (data.status === 'ok') {
                await refreshScormPackages();
                showToast(`Built ${data.package_name} (${data.size_mb} MB).`, 'success', {
                    actionLabel: 'Open Simulator',
                    onAction: () => openScormSimulator(data.package_name),
                });
            }
        } catch (err) {
            showToast(`SCORM packaging failed: ${err.message}`, 'error');
        }
    });
}

export function initScormTab() {
    $('scorm-subtab-standard')?.addEventListener('click', () => setScormSubtab('standard'));
    $('scorm-subtab-branching')?.addEventListener('click', () => setScormSubtab('branching'));
    $('scorm-source-vault-btn')?.addEventListener('click', () => setMediaSource('vault'));
    $('scorm-source-upload-btn')?.addEventListener('click', () => setMediaSource('upload'));

    $('scorm-upload-file')?.addEventListener('change', (e) => {
        const f = e.target.files?.[0];
        if ($('scorm-upload-label')) {
            $('scorm-upload-label').innerText = f ? f.name : 'Choose .mp4, .mov, .webm or .zip archive of videos';
        }
    });

    $('scorm-gen-pass')?.addEventListener('input', (e) => {
        if ($('scorm-gen-pass-val')) $('scorm-gen-pass-val').innerText = `${e.target.value}%`;
    });

    $('scorm-build-primary-btn')?.addEventListener('click', handleBuildStandardScorm);
    $('btn-refresh-scorm-packages')?.addEventListener('click', refreshScormPackages);
    $('btn-open-quiz-bank')?.addEventListener('click', openQuizBankModal);

    // NeuroBranch Scenario Builder
    $('scenario-generate-btn')?.addEventListener('click', async () => {
        const topic = $('scenario-topic-input')?.value.trim();
        if (!topic) {
            showToast('Enter a scenario topic first.', 'warn');
            return;
        }
        const btn = $('scenario-generate-btn');
        await withBusy(btn, 'Generating Graph...', async () => {
            try {
                const data = await apiFetch('/api/v1/scenario/generate', {
                    method: 'POST',
                    body: {
                        topic,
                        domain: $('scenario-domain-input')?.value.trim() || 'Enterprise Operations',
                        presenter_persona: $('scenario-persona-select')?.value || 'srinivas_cloud',
                        depth: 2,
                    },
                });
                activeScenarioDag = data.scenario || data.scenario_dag || data;
                const exportBtn = $('scenario-export-btn');
                if (exportBtn) {
                    exportBtn.disabled = false;
                    exportBtn.classList.remove('opacity-50', 'cursor-not-allowed');
                }
                const box = $('scenario-preview-box');
                if (box) {
                    const nodeCount = activeScenarioDag.nodes ? Object.keys(activeScenarioDag.nodes).length : (data.total_nodes || 0);
                    box.innerText = `Generated decision DAG for "${topic}" (${nodeCount} interactive nodes). Ready to export.`;
                    box.classList.remove('hidden');
                }
                showToast('Branching decision graph ready.', 'success');
            } catch (err) {
                showToast(`Scenario generation failed: ${err.message}`, 'error');
            }
        });
    });

    $('scenario-export-btn')?.addEventListener('click', async () => {
        if (!activeScenarioDag) return;
        const passPct = parseInt($('scorm-gen-pass')?.value || '70', 10);
        await withBusy($('scenario-export-btn'), 'Exporting...', async () => {
            try {
                const data = await apiFetch('/api/v1/scenario/export-scorm', {
                    method: 'POST',
                    body: { scenario_dag: activeScenarioDag, pass_percentage: passPct },
                });
                await refreshScormPackages();
                showToast(`Branching SCORM built (${data.size_mb} MB).`, 'success', {
                    actionLabel: 'Open Simulator',
                    onAction: () => openScormSimulator(data.package_name),
                });
            } catch (err) {
                showToast(`Scenario export failed: ${err.message}`, 'error');
            }
        });
    });

    // Package Vault actions
    $('scorm-packages-table')?.addEventListener('click', async (e) => {
        const simBtn = e.target.closest('[data-action="simulate-scorm"]');
        if (simBtn) {
            openScormSimulator(simBtn.dataset.pkg);
            return;
        }
        const cloudBtn = e.target.closest('[data-action="cloud-deploy-scorm"]');
        if (cloudBtn) {
            const pkgName = cloudBtn.dataset.pkg;
            const courseId = await promptDialog({
                title: 'Deploy to SCORM Cloud',
                message: 'Enter the target SCORM Cloud Course ID:',
                defaultValue: `COURSE_${pkgName.replace(/[^a-zA-Z0-9]/g, '_').slice(0, 24)}`,
                confirmLabel: 'Deploy',
            });
            if (!courseId) return;
            const { settings } = getState();
            if (!settings.scormAppId || !settings.scormSecretKey) {
                const proceedMock = await confirmDialog({
                    title: 'SCORM Cloud Credentials Not Set',
                    message: 'Add SCORM Cloud App ID & Secret in Settings for live LMS dispatch, or run a simulated dispatch check.',
                    confirmLabel: 'Run Check',
                });
                if (!proceedMock) return;
            }
            try {
                const res = await apiFetch('/api/v1/scorm/deploy-cloud', {
                    method: 'POST',
                    body: {
                        course_id: courseId,
                        package_filename: pkgName,
                        scorm_app_id: settings.scormAppId || undefined,
                        scorm_secret_key: settings.scormSecretKey || undefined,
                    },
                });
                showToast(`Cloud dispatch (${res.status}): ${res.course_id}`, 'success');
            } catch (err) {
                showToast(`Cloud deploy failed: ${err.message}`, 'error');
            }
        }
    });
}
