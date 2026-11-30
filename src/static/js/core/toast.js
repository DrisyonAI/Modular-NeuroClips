/**
 * Non-blocking toast queue & Promise-based confirm/prompt dialogs replacing window.alert/confirm/prompt.
 */
import { $, escapeHtml, refreshIcons } from './dom.js';

const TOAST_STYLES = {
    success: 'border-emerald-500/40 bg-slate-900/95 text-emerald-200',
    error: 'border-rose-500/40 bg-slate-900/95 text-rose-200',
    warn: 'border-amber-500/40 bg-slate-900/95 text-amber-200',
    info: 'border-sky-500/40 bg-slate-900/95 text-sky-200',
};

const TOAST_ICONS = {
    success: 'check-circle-2',
    error: 'alert-circle',
    warn: 'alert-triangle',
    info: 'info',
};

export function showToast(message, type = 'info', { durationMs = 4500, actionLabel = null, onAction = null } = {}) {
    const root = $('toast-container');
    if (!root) return;

    const item = document.createElement('div');
    item.className = `toast-enter pointer-events-auto flex items-start gap-2.5 px-3.5 py-2.5 rounded-xl border shadow-xl text-xs max-w-sm ${TOAST_STYLES[type] || TOAST_STYLES.info}`;
    item.setAttribute('role', 'status');

    const iconName = TOAST_ICONS[type] || 'info';
    item.innerHTML = `
        <i data-lucide="${iconName}" class="w-4 h-4 shrink-0 mt-0.5"></i>
        <div class="flex-1 min-w-0 space-y-1.5">
            <div class="leading-relaxed break-words whitespace-pre-line">${escapeHtml(message)}</div>
            ${actionLabel ? `<button type="button" class="toast-action-btn px-2 py-0.5 rounded bg-white/10 hover:bg-white/20 text-white font-semibold">${escapeHtml(actionLabel)}</button>` : ''}
        </div>
        <button type="button" class="toast-close-btn text-slate-400 hover:text-white px-1" aria-label="Dismiss">&times;</button>
    `;

    const dismiss = () => {
        if (item.parentNode) item.parentNode.removeChild(item);
    };
    item.querySelector('.toast-close-btn')?.addEventListener('click', dismiss);
    if (actionLabel && onAction) {
        item.querySelector('.toast-action-btn')?.addEventListener('click', () => {
            dismiss();
            onAction();
        });
    }

    root.appendChild(item);
    refreshIcons(item);
    if (durationMs > 0) {
        setTimeout(dismiss, durationMs);
    }
}

export function confirmDialog({ title = 'Confirm Action', message = '', confirmLabel = 'Confirm', cancelLabel = 'Cancel', danger = false } = {}) {
    return new Promise((resolve) => {
        const modal = $('app-dialog-modal');
        const titleEl = $('app-dialog-title');
        const msgEl = $('app-dialog-message');
        const inputWrap = $('app-dialog-input-wrap');
        const cancelBtn = $('app-dialog-cancel');
        const okBtn = $('app-dialog-confirm');

        titleEl.innerText = title;
        msgEl.innerText = message;
        inputWrap.classList.add('hidden');
        cancelBtn.innerText = cancelLabel;
        okBtn.innerText = confirmLabel;
        okBtn.className = danger
            ? 'px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold'
            : 'px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold';

        const cleanup = (val) => {
            modal.classList.add('hidden');
            cancelBtn.onclick = null;
            okBtn.onclick = null;
            resolve(val);
        };
        cancelBtn.onclick = () => cleanup(false);
        okBtn.onclick = () => cleanup(true);
        modal.classList.remove('hidden');
        okBtn.focus();
    });
}

export function promptDialog({ title = 'Enter Value', message = '', defaultValue = '', placeholder = '', confirmLabel = 'Save', cancelLabel = 'Cancel' } = {}) {
    return new Promise((resolve) => {
        const modal = $('app-dialog-modal');
        const titleEl = $('app-dialog-title');
        const msgEl = $('app-dialog-message');
        const inputWrap = $('app-dialog-input-wrap');
        const inputEl = $('app-dialog-input');
        const cancelBtn = $('app-dialog-cancel');
        const okBtn = $('app-dialog-confirm');

        titleEl.innerText = title;
        msgEl.innerText = message;
        inputWrap.classList.remove('hidden');
        inputEl.value = defaultValue;
        inputEl.placeholder = placeholder;
        cancelBtn.innerText = cancelLabel;
        okBtn.innerText = confirmLabel;
        okBtn.className = 'px-3.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold';

        const cleanup = (val) => {
            modal.classList.add('hidden');
            cancelBtn.onclick = null;
            okBtn.onclick = null;
            inputEl.onkeydown = null;
            resolve(val);
        };
        cancelBtn.onclick = () => cleanup(null);
        okBtn.onclick = () => cleanup(inputEl.value);
        inputEl.onkeydown = (e) => {
            if (e.key === 'Enter') cleanup(inputEl.value);
            if (e.key === 'Escape') cleanup(null);
        };
        modal.classList.remove('hidden');
        inputEl.focus();
        inputEl.select();
    });
}
