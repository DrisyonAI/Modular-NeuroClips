/**
 * Lightweight pub/sub store coordinating Create, Batch, SCORM, and Library workspaces.
 */

function readBoolStorage(key, fallback = false) {
    try {
        const raw = localStorage.getItem(key);
        return raw === null ? fallback : raw === '1';
    } catch (_) {
        return fallback;
    }
}

function readJsonStorage(key, fallback) {
    try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
    } catch (_) {
        return fallback;
    }
}

const state = {
    mode: 'create',            // 'create' | 'batch' | 'scorm' | 'library'
    outputType: 'video',       // 'video' | 'slide' | 'avatar' | 'audio'
    proMode: readBoolStorage('nc_pro_mode', false),
    activeJobId: null,
    lastFetchedCompletedJobId: null,
    cachedGalleryFingerprint: '',
    presets: null,
    personas: [],
    gallery: [],
    videoAssets: [],
    scormPackages: [],
    videoStateCache: {},
    settings: readJsonStorage('nc_studio_settings', {
        elevenlabsKey: '',
        elevenlabsVoiceId: '21m00Tcm4TlvDq8ikWAM',
        scormAppId: '',
        scormSecretKey: '',
    }),
};

const listeners = new Set();

export function getState() {
    return state;
}

export function setState(patch) {
    const changedKeys = Object.keys(patch);
    Object.assign(state, patch);
    listeners.forEach(({ keys, callback }) => {
        if (!keys || keys.some((k) => changedKeys.includes(k))) {
            callback(state, patch);
        }
    });
}

export function subscribe(keys, callback) {
    const entry = { keys, callback };
    listeners.add(entry);
    return () => listeners.delete(entry);
}

export function saveProMode(isPro) {
    try {
        localStorage.setItem('nc_pro_mode', isPro ? '1' : '0');
    } catch (_) {}
    setState({ proMode: Boolean(isPro) });
}

export function saveStudioSettings(nextSettings) {
    const merged = { ...state.settings, ...nextSettings };
    try {
        localStorage.setItem('nc_studio_settings', JSON.stringify(merged));
    } catch (_) {}
    setState({ settings: merged });
}
