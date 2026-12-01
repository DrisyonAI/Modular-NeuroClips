/**
 * Main Bootstrapper for Modular-NeuroClips Studio v2.7.
 */
import { apiFetch } from './core/api.js';
import { $, refreshIcons } from './core/dom.js';
import { loadBackendPresets, loadVoicePersonas } from './core/presets.js';
import { setState } from './core/store.js';
import { initTelemetryLifecycle } from './core/telemetry.js';
import { showToast } from './core/toast.js';
import { initQuizBankModal } from './modals/quizBank.js';
import { initScormSimulatorModal, openScormSimulator } from './modals/scormSimulator.js';
import { initSettingsAndOpsDrawers } from './modals/settingsDrawer.js';
import { initStoryboardModal } from './modals/storyboard.js';
import { initBatchTab, renderVoiceLibrary } from './tabs/batch.js';
import { initCreateTab, onCreateTelemetryUpdate, resetProjectCanvas, restoreCreateFromMetadata, setOutputType } from './tabs/create.js';
import { initLibraryTab, refreshGallery, refreshVideoAssets, registerLibraryHooks } from './tabs/library.js';
import { initScormTab, refreshScormPackages } from './tabs/scorm.js';

export function switchWorkspace(mode) {
    const valid = ['create', 'batch', 'scorm', 'library'].includes(mode) ? mode : 'create';
    setState({ mode: valid });

    ['create', 'batch', 'scorm', 'library'].forEach((m) => {
        const btn = $(`mode-btn-${m}`);
        const sec = $(`mode-${m}-section`);
        btn?.classList.toggle('nav-tab-active', m === valid);
        sec?.classList.toggle('hidden', m !== valid);
    });

    if (valid === 'batch') renderVoiceLibrary();
    if (valid === 'scorm') refreshScormPackages();
    if (valid === 'library') {
        refreshGallery(true);
        refreshVideoAssets();
    }
}

async function hydrateAuthHeader() {
    try {
        const data = await apiFetch('/api/v1/auth/me');
        const user = data && data.user;
        if (user) {
            const badge = $('header-user-badge');
            if (badge) {
                badge.innerText = user;
                badge.classList.remove('hidden');
            }
            $('header-login-link')?.classList.add('hidden');
            $('header-logout-btn')?.classList.remove('hidden');
        }
    } catch (_) {}
}

window.addEventListener('DOMContentLoaded', async () => {
    refreshIcons(document);

    // Tab navigation buttons
    ['create', 'batch', 'scorm', 'library'].forEach((m) => {
        $(`mode-btn-${m}`)?.addEventListener('click', () => switchWorkspace(m));
    });

    $('btn-new-project')?.addEventListener('click', () => {
        switchWorkspace('create');
        resetProjectCanvas();
    });

    $('header-logout-btn')?.addEventListener('click', async () => {
        try {
            await apiFetch('/api/v1/auth/logout', { method: 'POST' });
        } catch (_) {}
        window.location.href = '/login';
    });

    registerLibraryHooks({
        switchWorkspace,
        onRecreate: (meta) => {
            switchWorkspace('create');
            restoreCreateFromMetadata(meta);
        },
    });
    initSettingsAndOpsDrawers();
    initStoryboardModal();
    initScormSimulatorModal();
    initQuizBankModal();
    initCreateTab({
        onSendToScorm: (filename) => {
            switchWorkspace('scorm');
            if (filename && $('scorm-gen-video-select')) {
                $('scorm-gen-video-select').value = filename;
            }
            showToast('Selected video inside SCORM Courseware Builder.', 'info');
        },
    });
    initBatchTab();
    initLibraryTab();
    initScormTab();

    // Determine initial tab/output from server template or deep link
    const bodyMode = document.body.dataset.initialMode || 'create';
    const bodyOutput = document.body.dataset.initialOutput || 'video';
    setOutputType(bodyOutput);
    switchWorkspace(bodyMode);

    await Promise.allSettled([
        hydrateAuthHeader(),
        loadBackendPresets(),
        loadVoicePersonas().then(renderVoiceLibrary),
        refreshGallery(true),
        refreshVideoAssets(),
        refreshScormPackages(),
    ]);

    initTelemetryLifecycle(onCreateTelemetryUpdate);

    const simPkg = new URLSearchParams(window.location.search).get('scorm_sim');
    if (simPkg) {
        switchWorkspace('scorm');
        openScormSimulator(simPkg);
    }
});
