/**
 * Built-in Sample Assessment Item Bank Viewer Modal.
 */
import { apiFetch } from '../core/api.js';
import { $, escapeHtml } from '../core/dom.js';
import { showToast } from '../core/toast.js';

async function loadQuizModule(moduleId) {
    const list = $('quiz-questions-list');
    if (!list) return;
    list.innerHTML = '<div class="text-slate-400 text-center py-8">Loading questions...</div>';

    try {
        const data = await apiFetch(`/api/v1/quiz/module/${encodeURIComponent(moduleId)}`);
        const questions = Array.isArray(data.questions) ? data.questions : [];
        if (!questions.length) {
            list.innerHTML = '<div class="text-slate-500 text-center py-8">No questions found for this module.</div>';
            return;
        }
        list.innerHTML = questions.map((q, idx) => {
            const opts = Array.isArray(q.options) ? q.options : [];
            return `
                <div class="surface-inset rounded-xl p-3.5 space-y-2">
                    <div class="font-semibold text-white">Q${idx + 1}. ${escapeHtml(q.question || q.prompt || '')}</div>
                    <div class="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
                        ${opts.map((opt, oi) => {
                            const isAns = oi === q.correct_index || opt === q.correct_answer || opt === q.answer;
                            return `<div class="px-2.5 py-1 rounded ${isAns ? 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30' : 'bg-slate-900 text-slate-300 border border-slate-800'}">${escapeHtml(opt)}</div>`;
                        }).join('')}
                    </div>
                </div>
            `;
        }).join('');
    } catch (err) {
        list.innerHTML = `<div class="text-rose-400 text-center py-8">${escapeHtml(err.message)}</div>`;
        showToast(`Failed to load quiz module: ${err.message}`, 'error');
    }
}

export function openQuizBankModal() {
    $('quiz-modal')?.classList.remove('hidden');
    loadQuizModule($('quiz-module-filter')?.value || 1);
}

export function initQuizBankModal() {
    $('btn-close-quiz')?.addEventListener('click', () => $('quiz-modal')?.classList.add('hidden'));
    $('quiz-module-filter')?.addEventListener('change', (e) => loadQuizModule(e.target.value));
}
