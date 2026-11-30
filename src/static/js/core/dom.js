/**
 * Lightweight DOM & HTML-escaping utilities.
 */

export const $ = (id) => document.getElementById(id);

export const qs = (selector, root = document) => root.querySelector(selector);
export const qsa = (selector, root = document) => Array.from(root.querySelectorAll(selector));

export function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
    }[ch]));
}

export async function withBusy(btn, busyText, fn) {
    if (!btn) return fn();
    const origHtml = btn.innerHTML;
    const origDisabled = btn.disabled;
    btn.disabled = true;
    btn.innerHTML = `<span class="inline-flex items-center gap-1.5"><span class="w-3.5 h-3.5 border-2 border-white/30 border-t-white rounded-full animate-spin"></span><span>${escapeHtml(busyText)}</span></span>`;
    try {
        return await fn();
    } finally {
        btn.disabled = origDisabled;
        btn.innerHTML = origHtml;
    }
}

export function refreshIcons(root = document) {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
        try {
            window.lucide.createIcons({ root });
        } catch (_) {}
    }
}

export function bindAction(root, eventName, actionName, handler) {
    root.addEventListener(eventName, (event) => {
        const target = event.target.closest(`[data-action="${actionName}"]`);
        if (target && root.contains(target)) {
            handler(target, event);
        }
    });
}
