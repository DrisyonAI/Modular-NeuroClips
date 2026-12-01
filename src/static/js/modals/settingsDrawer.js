/**
 * System Ops Drawer (VRAM/CPU telemetry, Restart, Purge VRAM, Logs) & Settings Drawer.
 */
import { apiFetch } from '../core/api.js';
import { $, withBusy } from '../core/dom.js';
import { getState, saveStudioSettings } from '../core/store.js';
import { confirmDialog, showToast } from '../core/toast.js';

export function initSettingsAndOpsDrawers() {
    const opsDrawer = $('ops-drawer');
    const settingsModal = $('settings-modal');

    $('header-ops-btn')?.addEventListener('click', () => opsDrawer?.classList.remove('hidden'));
    $('btn-close-ops')?.addEventListener('click', () => opsDrawer?.classList.add('hidden'));

    $('btn-restart-pipeline')?.addEventListener('click', async () => {
        const confirmed = await confirmDialog({
            title: 'Restart Active Pipeline',
            message: 'Reset active job locks? Any currently queued generation will stop.',
            confirmLabel: 'Restart',
            danger: true,
        });
        if (!confirmed) return;
        await withBusy($('btn-restart-pipeline'), 'Restarting...', async () => {
            try {
                await apiFetch('/api/v1/jobs/restart', { method: 'POST' });
                showToast('Pipeline state reset.', 'success');
            } catch (err) {
                showToast(`Restart failed: ${err.message}`, 'error');
            }
        });
    });

    $('btn-purge-vram')?.addEventListener('click', async () => {
        await withBusy($('btn-purge-vram'), 'Purging...', async () => {
            try {
                await apiFetch('/api/v1/telemetry/purge-vram', { method: 'POST' });
                showToast('VRAM cache purged.', 'success');
            } catch (err) {
                showToast(`VRAM purge failed: ${err.message}`, 'error');
            }
        });
    });

    $('btn-copy-logs')?.addEventListener('click', async () => {
        const text = $('terminal-logs')?.innerText || '';
        try {
            if (navigator.clipboard) {
                await navigator.clipboard.writeText(text);
                showToast('Pipeline logs copied.', 'success');
                return;
            }
        } catch (_) {}
        showToast('Clipboard unavailable.', 'warn');
    });

    // Settings Drawer
    const hydrateSettingsFields = () => {
        const { settings } = getState();
        if ($('elevenlabs-api-key')) $('elevenlabs-api-key').value = settings.elevenlabsKey || '';
        if ($('elevenlabs-voice-id')) $('elevenlabs-voice-id').value = settings.elevenlabsVoiceId || '21m00Tcm4TlvDq8ikWAM';
        if ($('scorm-cloud-app-id')) $('scorm-cloud-app-id').value = settings.scormAppId || '';
        if ($('scorm-cloud-secret-key')) $('scorm-cloud-secret-key').value = settings.scormSecretKey || '';
        if ($('default-compiler-select') && $('engine-select')) {
            $('default-compiler-select').value = $('engine-select').value || 'remotion';
        }
    };

    $('btn-open-settings')?.addEventListener('click', () => {
        hydrateSettingsFields();
        settingsModal?.classList.remove('hidden');
    });
    const closeSettings = () => settingsModal?.classList.add('hidden');
    $('btn-close-settings')?.addEventListener('click', closeSettings);
    $('btn-cancel-settings')?.addEventListener('click', closeSettings);

    $('btn-save-settings')?.addEventListener('click', () => {
        const compiler = $('default-compiler-select')?.value || 'remotion';
        saveStudioSettings({
            elevenlabsKey: $('elevenlabs-api-key')?.value.trim() || '',
            elevenlabsVoiceId: $('elevenlabs-voice-id')?.value.trim() || '21m00Tcm4TlvDq8ikWAM',
            scormAppId: $('scorm-cloud-app-id')?.value.trim() || '',
            scormSecretKey: $('scorm-cloud-secret-key')?.value.trim() || '',
        });
        if ($('engine-select')) $('engine-select').value = compiler;
        closeSettings();
        showToast('Studio settings saved.', 'success');
    });
}
