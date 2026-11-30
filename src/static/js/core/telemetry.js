/**
 * Resilient SSE telemetry stream with exponential backoff, tab visibility pause,
 * and append-only log streaming for the Ops Drawer.
 */
import { $, escapeHtml } from './dom.js';
import { getState, setState } from './store.js';

let evtSource = null;
let retryDelayMs = 1500;
let reconnectTimer = null;
let renderedLogCount = 0;
let lastLoggedJobId = null;

export function appendTerminalLine(lineText) {
    const term = $('terminal-logs');
    if (!term) return;
    if (term.dataset.placeholder === '1') {
        term.innerHTML = '';
        delete term.dataset.placeholder;
    }
    const row = document.createElement('div');
    const lower = String(lineText).toLowerCase();
    const cls = lower.includes('error') || lower.includes('fail')
        ? 'text-rose-400'
        : (lower.includes('complete') || lower.includes('ready') || lower.includes('saved') ? 'text-emerald-400' : 'text-slate-300');
    row.className = `${cls} leading-relaxed break-words`;
    row.innerText = lineText;
    term.appendChild(row);
    while (term.children.length > 200) {
        term.removeChild(term.firstChild);
    }
    term.scrollTop = term.scrollHeight;
}

export function handleTelemetryPayload(data, onJobUpdate) {
    if (!data || !data.telemetry) return;
    const { gpu, system } = data.telemetry;

    if (gpu) {
        const vramTxt = `${gpu.used_mb} / ${gpu.total_mb} MB`;
        if ($('ops-vram-stat')) $('ops-vram-stat').innerText = vramTxt;
        if ($('header-gpu-label')) $('header-gpu-label').innerText = `GPU ${gpu.used_mb}/${gpu.total_mb}MB`;
    }
    if (system && $('ops-cpu-stat')) {
        $('ops-cpu-stat').innerText = `${system.cpu_percent}%`;
    }

    const activeJob = data.active_job;
    if (!activeJob) {
        if ($('header-status-label')) $('header-status-label').innerText = 'Idle';
        return;
    }

    if (activeJob.job_id !== lastLoggedJobId) {
        lastLoggedJobId = activeJob.job_id;
        renderedLogCount = 0;
        setState({ activeJobId: activeJob.job_id });
    }

    if (Array.isArray(activeJob.logs) && activeJob.logs.length > renderedLogCount) {
        activeJob.logs.slice(renderedLogCount).forEach(appendTerminalLine);
        renderedLogCount = activeJob.logs.length;
    }

    const status = String(activeJob.status || 'idle');
    if ($('header-status-label')) {
        $('header-status-label').innerText = status === 'completed' ? 'Ready' : status;
    }

    if (typeof onJobUpdate === 'function') {
        onJobUpdate(activeJob);
    }
}

export function startTelemetryStream(onJobUpdate) {
    if (evtSource || document.hidden) return;
    if (reconnectTimer) {
        clearTimeout(reconnectTimer);
        reconnectTimer = null;
    }

    evtSource = new EventSource('/api/v1/telemetry/stream');
    evtSource.onopen = () => {
        retryDelayMs = 1500;
    };
    evtSource.onmessage = (event) => {
        try {
            const payload = JSON.parse(event.data);
            handleTelemetryPayload(payload, onJobUpdate);
        } catch (_) {}
    };
    evtSource.onerror = () => {
        stopTelemetryStream();
        if (!document.hidden) {
            const delay = retryDelayMs;
            retryDelayMs = Math.min(retryDelayMs * 2, 15000);
            reconnectTimer = setTimeout(() => startTelemetryStream(onJobUpdate), delay);
        }
    };
}

export function stopTelemetryStream() {
    if (evtSource) {
        evtSource.close();
        evtSource = null;
    }
}

export function initTelemetryLifecycle(onJobUpdate) {
    startTelemetryStream(onJobUpdate);
    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            stopTelemetryStream();
        } else {
            startTelemetryStream(onJobUpdate);
        }
    });
}
