/**
 * Local SCORM 1.2 / 2004 Simulator Modal powered by scorm-again with built-in offline shim fallback.
 */
import { apiFetch } from '../core/api.js';
import { $, escapeHtml, refreshIcons } from '../core/dom.js';
import { promptDialog, showToast } from '../core/toast.js';

let activeScormSimMeta = null;
let scormSimCommits = 0;

function appendLog(method, detail, level = 'info') {
    const logEl = $('scorm-sim-log');
    if (!logEl) return;
    if (logEl.children.length === 1 && logEl.textContent.includes('Launch a SCORM package')) {
        logEl.innerHTML = '';
    }
    const styles = {
        info: 'text-sky-300 border-slate-800',
        ok: 'text-emerald-300 border-emerald-500/30',
        warn: 'text-amber-300 border-amber-500/30',
        err: 'text-rose-300 border-rose-500/30',
    };
    const row = document.createElement('div');
    row.className = `p-1.5 rounded bg-slate-900/90 border ${styles[level] || styles.info}`;
    const ts = new Date().toLocaleTimeString();
    row.innerHTML = `<span class="text-slate-500">[${escapeHtml(ts)}]</span> <span class="font-bold">${escapeHtml(method)}</span> <span class="text-slate-300 break-all">${escapeHtml(detail)}</span>`;
    logEl.prepend(row);
    while (logEl.children.length > 80) {
        logEl.removeChild(logEl.lastChild);
    }
}

function updateBadges({ status, score, location, suspend, commitsIncrement = 0, readyText = null }) {
    if (status !== undefined && status !== null && $('scorm-sim-status')) {
        $('scorm-sim-status').innerText = String(status);
    }
    if (score !== undefined && score !== null && score !== '' && $('scorm-sim-score')) {
        $('scorm-sim-score').innerText = `${score}%`;
    }
    if (location !== undefined && location !== null && location !== '' && $('scorm-sim-location')) {
        $('scorm-sim-location').innerText = String(location);
    }
    if (suspend !== undefined && suspend !== null && suspend !== '' && $('scorm-sim-suspend')) {
        $('scorm-sim-suspend').innerText = String(suspend);
    }
    if (commitsIncrement > 0 && $('scorm-sim-commits')) {
        scormSimCommits += commitsIncrement;
        $('scorm-sim-commits').innerText = String(scormSimCommits);
    }
    if (readyText && $('scorm-sim-ready-pill')) {
        const pill = $('scorm-sim-ready-pill');
        pill.innerText = readyText;
        pill.className = 'text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-mono border border-emerald-500/30';
    }
}

function createFallbackScormAPI(is2004) {
    const store = {
        'cmi.core.lesson_status': 'not attempted',
        'cmi.completion_status': 'unknown',
        'cmi.core.student_name': 'NeuroClips QA Reviewer',
        'cmi.learner_name': 'NeuroClips QA Reviewer',
    };
    const onSet = (el, val) => {
        store[el] = String(val);
        appendLog(is2004 ? 'SetValue' : 'LMSSetValue', `${el} = ${val}`, 'info');
        if (['cmi.core.lesson_status', 'cmi.completion_status', 'cmi.success_status'].includes(el)) {
            updateBadges({ status: val });
        } else if (el === 'cmi.core.score.raw' || el === 'cmi.score.raw') {
            updateBadges({ score: val });
        } else if (el === 'cmi.core.lesson_location' || el === 'cmi.location') {
            updateBadges({ location: val });
        } else if (el === 'cmi.suspend_data') {
            updateBadges({ suspend: val });
        }
    };

    if (is2004) {
        return {
            Initialize: () => { appendLog('Initialize', '"" -> true', 'ok'); updateBadges({ readyText: 'Initialized' }); return 'true'; },
            GetValue: (el) => store[el] || '',
            SetValue: (el, val) => { onSet(el, val); return 'true'; },
            Commit: () => { appendLog('Commit', 'Persisted CMI state', 'ok'); updateBadges({ commitsIncrement: 1 }); return 'true'; },
            Terminate: () => { appendLog('Terminate', 'Session ended cleanly', 'ok'); return 'true'; },
            GetLastError: () => '0',
            GetErrorString: () => 'No error',
            GetDiagnostic: () => '',
        };
    }
    return {
        LMSInitialize: () => { appendLog('LMSInitialize', '"" -> true', 'ok'); updateBadges({ readyText: 'Initialized' }); return 'true'; },
        LMSGetValue: (el) => store[el] || '',
        LMSSetValue: (el, val) => { onSet(el, val); return 'true'; },
        LMSCommit: () => { appendLog('LMSCommit', 'Persisted CMI state', 'ok'); updateBadges({ commitsIncrement: 1 }); return 'true'; },
        LMSFinish: () => { appendLog('LMSFinish', 'Session ended cleanly', 'ok'); return 'true'; },
        LMSGetLastError: () => '0',
        LMSGetErrorString: () => 'No error',
        LMSGetDiagnostic: () => '',
    };
}

function initRuntime(scormVersion) {
    const is2004 = String(scormVersion || '1.2').startsWith('2004');
    scormSimCommits = 0;
    if ($('scorm-sim-status')) $('scorm-sim-status').innerText = 'not attempted';
    if ($('scorm-sim-score')) $('scorm-sim-score').innerText = '--';
    if ($('scorm-sim-location')) $('scorm-sim-location').innerText = '--';
    if ($('scorm-sim-commits')) $('scorm-sim-commits').innerText = '0';
    if ($('scorm-sim-suspend')) $('scorm-sim-suspend').innerText = '--';

    const pill = $('scorm-sim-ready-pill');
    if (pill) {
        pill.innerText = 'Waiting';
        pill.className = 'text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-400 font-mono';
    }

    const settings = { autocommit: true, autocommitSeconds: 30, logLevel: 4 };
    const engineBadge = $('scorm-sim-engine-badge');
    const hasScormAgain = is2004
        ? typeof window.Scorm2004API === 'function'
        : typeof window.Scorm12API === 'function';

    if (hasScormAgain) {
        try {
            if (engineBadge) engineBadge.innerText = 'scorm-again';
            const api = is2004 ? new window.Scorm2004API(settings) : new window.Scorm12API(settings);
            const bind = (ev, fn) => { if (typeof api.on === 'function') api.on(ev, fn); };

            if (is2004) {
                window.API_1484_11 = api;
                window.API = createFallbackScormAPI(false);
                if (typeof api.loadFromJSON === 'function') {
                    api.loadFromJSON({ 'cmi.learner_id': 'reviewer_01', 'cmi.learner_name': 'NeuroClips Reviewer', 'cmi.entry': 'ab-initio' });
                }
                bind('Initialize', () => { appendLog('Initialize', 'scorm-again SCORM 2004 ready', 'ok'); updateBadges({ readyText: 'Initialized' }); });
                bind('SetValue.cmi.completion_status', (el, v) => { appendLog('SetValue', `${el} = ${v}`, 'info'); updateBadges({ status: v }); });
                bind('SetValue.cmi.success_status', (el, v) => { appendLog('SetValue', `${el} = ${v}`, 'ok'); updateBadges({ status: v }); });
                bind('SetValue.cmi.score.raw', (el, v) => { appendLog('SetValue', `${el} = ${v}`, 'ok'); updateBadges({ score: v }); });
                bind('SetValue.cmi.location', (el, v) => { appendLog('SetValue', `${el} = ${v}`, 'info'); updateBadges({ location: v }); });
                bind('SetValue.cmi.suspend_data', (el, v) => { appendLog('SetValue', `${el} (${String(v || '').length} bytes)`, 'info'); updateBadges({ suspend: v }); });
                bind('Commit', () => { appendLog('Commit', 'CMI committed', 'ok'); updateBadges({ commitsIncrement: 1 }); });
                bind('Terminate', () => appendLog('Terminate', 'Session terminated', 'ok'));
            } else {
                window.API = api;
                window.API_1484_11 = createFallbackScormAPI(true);
                if (typeof api.loadFromJSON === 'function') {
                    api.loadFromJSON({ 'cmi.core.student_id': 'reviewer_01', 'cmi.core.student_name': 'NeuroClips Reviewer' });
                }
                bind('LMSInitialize', () => { appendLog('LMSInitialize', 'scorm-again SCORM 1.2 ready', 'ok'); updateBadges({ readyText: 'Initialized' }); });
                bind('LMSSetValue.cmi.core.lesson_status', (el, v) => { appendLog('LMSSetValue', `${el} = ${v}`, 'ok'); updateBadges({ status: v }); });
                bind('LMSSetValue.cmi.core.score.raw', (el, v) => { appendLog('LMSSetValue', `${el} = ${v}`, 'ok'); updateBadges({ score: v }); });
                bind('LMSSetValue.cmi.core.lesson_location', (el, v) => { appendLog('LMSSetValue', `${el} = ${v}`, 'info'); updateBadges({ location: v }); });
                bind('LMSSetValue.cmi.suspend_data', (el, v) => { appendLog('LMSSetValue', `${el} (${String(v || '').length} bytes)`, 'info'); updateBadges({ suspend: v }); });
                bind('LMSCommit', () => { appendLog('LMSCommit', 'CMI committed', 'ok'); updateBadges({ commitsIncrement: 1 }); });
                bind('LMSFinish', () => appendLog('LMSFinish', 'Session terminated', 'ok'));
            }
            return;
        } catch (err) {
            appendLog('scorm-again', `Fallback activated: ${err.message}`, 'warn');
        }
    }

    if (engineBadge) engineBadge.innerText = 'Built-in Shim';
    window.API = createFallbackScormAPI(false);
    window.API_1484_11 = createFallbackScormAPI(true);
    appendLog('Runtime', 'Using built-in SCORM shim', 'warn');
}

export async function openScormSimulator(packageName) {
    if (!packageName) return;
    const modal = $('scorm-simulator-modal');
    const logEl = $('scorm-sim-log');
    const iframe = $('scorm-sim-iframe');
    if (!modal || !iframe) return;

    if (logEl) logEl.innerHTML = '<div class="text-slate-400">Extracting and validating SCORM package...</div>';
    iframe.src = 'about:blank';
    modal.classList.remove('hidden');

    try {
        const data = await apiFetch(`/api/v1/scorm/preview/${encodeURIComponent(packageName)}`, { method: 'POST' });
        activeScormSimMeta = data;
        if ($('scorm-sim-title')) $('scorm-sim-title').innerText = data.title || data.package_name;
        if ($('scorm-sim-version-badge')) $('scorm-sim-version-badge').innerText = `SCORM ${data.scorm_version}`;

        const manBadge = $('scorm-sim-manifest-badge');
        if (manBadge) {
            manBadge.innerText = data.manifest_valid ? `Manifest OK (${data.files_count} files)` : 'Manifest Warning';
            manBadge.className = data.manifest_valid
                ? 'text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 font-mono border border-emerald-500/30'
                : 'text-[10px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-mono border border-amber-500/30';
        }
        if ($('scorm-sim-download-link')) {
            $('scorm-sim-download-link').href = data.download_url;
            $('scorm-sim-download-link').download = data.package_name;
        }

        if (logEl) logEl.innerHTML = '';
        initRuntime(data.scorm_version);
        appendLog('Launch', `${data.launch_href} (${data.package_name})`, 'info');
        iframe.src = `${data.launch_url}?t=${Date.now()}`;
        refreshIcons(modal);
    } catch (err) {
        appendLog('Preview Error', err.message, 'err');
        showToast(`Failed to launch SCORM simulator: ${err.message}`, 'error');
    }
}

export function initScormSimulatorModal() {
    $('btn-scorm-sim-reload')?.addEventListener('click', () => {
        if (!activeScormSimMeta) return;
        appendLog('Reload', 'Reloading SCO frame', 'info');
        $('scorm-sim-iframe').src = `${activeScormSimMeta.launch_url}?t=${Date.now()}`;
    });

    $('btn-scorm-sim-reset')?.addEventListener('click', () => {
        if (!activeScormSimMeta) return;
        $('scorm-sim-log').innerHTML = '';
        initRuntime(activeScormSimMeta.scorm_version);
        appendLog('Reset', 'Cleared CMI state and restarted session', 'warn');
        $('scorm-sim-iframe').src = `${activeScormSimMeta.launch_url}?t=${Date.now()}`;
    });

    $('btn-scorm-sim-share')?.addEventListener('click', async () => {
        if (!activeScormSimMeta) return;
        const shareUrl = `${window.location.origin}/scorm?scorm_sim=${encodeURIComponent(activeScormSimMeta.package_name)}&ref=studio_share`;
        const status = $('scorm-sim-status')?.innerText || 'not attempted';
        const score = $('scorm-sim-score')?.innerText || '--';
        const summary = [
            `SCORM Review: ${activeScormSimMeta.title} (SCORM ${activeScormSimMeta.scorm_version})`,
            `Package: ${activeScormSimMeta.package_name}`,
            `Simulator Check -> Status: ${status} | Score: ${score} | Commits: ${scormSimCommits}`,
            `Open Simulator: ${shareUrl}`,
        ].join('\n');

        try {
            if (navigator.clipboard && navigator.clipboard.writeText) {
                await navigator.clipboard.writeText(summary);
                appendLog('Share', 'Copied review summary & link', 'ok');
                showToast('Copied SCORM review summary & deep link.', 'success');
                return;
            }
        } catch (_) {}
        await promptDialog({
            title: 'Copy SCORM Review Summary',
            message: 'Clipboard access unavailable over insecure origin—copy below:',
            defaultValue: summary,
            confirmLabel: 'Done',
        });
    });

    $('btn-scorm-sim-close')?.addEventListener('click', () => {
        $('scorm-simulator-modal')?.classList.add('hidden');
        if ($('scorm-sim-iframe')) $('scorm-sim-iframe').src = 'about:blank';
    });
}
