/**
 * Single source of truth hydrating languages, voices, art styles, resolutions, and personas from backend APIs.
 */
import { apiFetch } from './api.js';
import { $, escapeHtml } from './dom.js';
import { getState, setState } from './store.js';

const FALLBACK_VOICES_BY_LANG = {
    'en-IN': [
        { id: 'en-IN-NeerjaNeural', label: 'Neerja (Indian English, Warm)' },
        { id: 'en-IN-PrabhatNeural', label: 'Prabhat (Indian English, Clear)' },
    ],
    'en-US': [
        { id: 'en-US-GuyNeural', label: 'Guy (US English, Executive)' },
        { id: 'en-US-AriaNeural', label: 'Aria (US English, Studio)' },
    ],
    'en-GB': [
        { id: 'en-GB-SoniaNeural', label: 'Sonia (UK English, Narrator)' },
        { id: 'en-GB-RyanNeural', label: 'Ryan (UK English, Crisp)' },
    ],
    'hi-IN': [{ id: 'hi-IN-SwaraNeural', label: 'Swara (Hindi)' }],
    'ta-IN': [{ id: 'ta-IN-PallaviNeural', label: 'Pallavi (Tamil)' }],
    'te-IN': [{ id: 'te-IN-ShrutiNeural', label: 'Shruti (Telugu)' }],
    'es-ES': [{ id: 'es-ES-ElviraNeural', label: 'Elvira (Spanish)' }],
    'fr-FR': [{ id: 'fr-FR-DeniseNeural', label: 'Denise (French)' }],
    'de-DE': [{ id: 'de-DE-KatjaNeural', label: 'Katja (German)' }],
    'ja-JP': [{ id: 'ja-JP-NanamiNeural', label: 'Nanami (Japanese)' }],
};

export const BUILTIN_PERSONAS = [
    { persona_id: 'maya_fintech', display_name: 'Maya (FinTech Instructor)', canonical_voice: 'en-IN-NeerjaNeural', is_custom: false },
    { persona_id: 'alex_enterprise', display_name: 'Alex (Enterprise Architect)', canonical_voice: 'en-US-GuyNeural', is_custom: false },
    { persona_id: 'elena_compliance', display_name: 'Elena (Risk & Compliance)', canonical_voice: 'en-GB-SoniaNeural', is_custom: false },
    { persona_id: 'david_mentor', display_name: 'David (Technical Mentor)', canonical_voice: 'en-US-ChristopherNeural', is_custom: false },
    { persona_id: 'srinivas_cloud', display_name: 'Srinivas (Cloud & AI)', canonical_voice: 'en-IN-PrabhatNeural', is_custom: false },
    { persona_id: 'anime_spark', display_name: 'Spark (Anime AI Host)', canonical_voice: 'en-IN-NeerjaNeural', is_custom: false },
    { persona_id: 'anime_sensei', display_name: 'Kenji (Anime Tech Sensei)', canonical_voice: 'en-US-GuyNeural', is_custom: false },
];

export async function loadBackendPresets() {
    try {
        const presets = await apiFetch('/api/v1/config/presets');
        setState({ presets });
        populatePresetControls(presets);
    } catch (_) {}
}

export async function loadVoicePersonas() {
    try {
        const data = await apiFetch('/api/v1/voice/personas');
        const custom = Array.isArray(data.personas) ? data.personas : [];
        setState({ personas: custom });
        syncVoiceAndPersonaDropdowns();
    } catch (_) {}
}

export function populatePresetControls(presets) {
    if (!presets) return;

    const langSelect = $('create-language-select');
    if (langSelect && presets.languages) {
        const current = langSelect.value || 'en-US';
        langSelect.innerHTML = Object.entries(presets.languages)
            .map(([code, name]) => `<option value="${escapeHtml(code)}">${escapeHtml(name)}</option>`)
            .join('');
        langSelect.value = presets.languages[current] ? current : 'en-US';
    }

    const styleSelect = $('art-style-select');
    if (styleSelect) {
        const current = styleSelect.value;
        const themeLabels = presets.design_themes
            ? Object.values(presets.design_themes).map((t) => t.label).filter(Boolean)
            : [];
        const baseStyles = Array.isArray(presets.art_styles) ? presets.art_styles : [];
        const allStyles = [...themeLabels, ...baseStyles.filter((s) => !themeLabels.includes(s))];
        if (allStyles.length) {
            styleSelect.innerHTML = allStyles
                .map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`)
                .join('');
            if (current && allStyles.includes(current)) styleSelect.value = current;
        }
    }

    const resSelect = $('resolution-select');
    if (resSelect && presets.resolutions) {
        const current = resSelect.value || '16:9_hd';
        resSelect.innerHTML = Object.entries(presets.resolutions)
            .map(([k, v]) => `<option value="${escapeHtml(k)}">${escapeHtml(v.label || k)}</option>`)
            .join('');
        if (presets.resolutions[current]) resSelect.value = current;
    }

    syncVoiceAndPersonaDropdowns();
}

export function syncVoiceAndPersonaDropdowns() {
    const { presets, personas } = getState();
    const lang = $('create-language-select')?.value || 'en-US';

    // Build unified voice list: selected language voices + Indian/US defaults + custom clones
    const baseVoices = [];
    const seen = new Set();

    const addVoice = (id, label, isCustom = false) => {
        if (!id || seen.has(id)) return;
        seen.add(id);
        baseVoices.push({ id, label, isCustom });
    };

    if (presets && presets.voices) {
        Object.entries(presets.voices).forEach(([vid, meta]) => {
            addVoice(vid, `${meta.name || vid} (${meta.lang || 'Neural'})`);
        });
    }
    const langVoices = FALLBACK_VOICES_BY_LANG[lang] || FALLBACK_VOICES_BY_LANG['en-US'];
    langVoices.forEach((v) => addVoice(v.id, v.label));
    FALLBACK_VOICES_BY_LANG['en-IN'].forEach((v) => addVoice(v.id, v.label));
    FALLBACK_VOICES_BY_LANG['en-US'].forEach((v) => addVoice(v.id, v.label));

    const customPersonas = (personas || []).filter((p) => p.is_custom);
    customPersonas.forEach((p) => {
        addVoice(p.canonical_voice, `[Clone] ${p.display_name}`, true);
    });

    const voiceSelect = $('voice-select');
    if (voiceSelect) {
        const prev = voiceSelect.value || 'en-IN-NeerjaNeural';
        voiceSelect.innerHTML = baseVoices
            .map((v) => `<option value="${escapeHtml(v.id)}"${v.isCustom ? ' data-custom="true"' : ''}>${escapeHtml(v.label)}</option>`)
            .join('');
        if (seen.has(prev)) voiceSelect.value = prev;
    }

    // Populate all persona dropdowns cleanly (Create presenter, Batch slides, NeuroBranch)
    const allPersonas = [...BUILTIN_PERSONAS, ...customPersonas];
    ['avatar-persona-select', 'batch-slide-persona', 'scenario-persona-select'].forEach((selId) => {
        const sel = $(selId);
        if (!sel) return;
        const prev = sel.value;
        sel.innerHTML = allPersonas
            .map((p) => `<option value="${escapeHtml(p.persona_id)}">${escapeHtml(p.display_name)}${p.is_custom ? ' [Cloned]' : ''}</option>`)
            .join('');
        if (prev && allPersonas.some((p) => p.persona_id === prev)) {
            sel.value = prev;
        }
    });
}
