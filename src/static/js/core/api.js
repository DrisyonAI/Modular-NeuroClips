/**
 * Centralized fetch wrapper with same-origin cookies, 401 redirect, and FastAPI error formatting.
 */

export function fmtApiError(data) {
    const det = data && data.detail;
    if (!det) return (data && data.error) || 'Request failed';
    if (typeof det === 'string') return det;
    if (Array.isArray(det)) {
        return det
            .map((e) => {
                const where = Array.isArray(e.loc) ? e.loc.join('.') : (e.loc || '');
                return where ? `${where}: ${e.msg}` : e.msg;
            })
            .join('; ');
    }
    try {
        return JSON.stringify(det);
    } catch (_) {
        return String(det);
    }
}

async function parseResponsePayload(res) {
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('application/json')) {
        return res.json();
    }
    const text = await res.text();
    try {
        return JSON.parse(text);
    } catch (_) {
        return { detail: text || res.statusText };
    }
}

export async function apiFetch(url, { method = 'GET', body = null, headers = {}, allow409 = false } = {}) {
    const opts = {
        method,
        credentials: 'same-origin',
        headers: { ...headers },
    };
    if (body !== null && body !== undefined) {
        if (body instanceof FormData) {
            opts.body = body;
        } else if (typeof body === 'string') {
            opts.body = body;
            if (!opts.headers['Content-Type']) opts.headers['Content-Type'] = 'application/json';
        } else {
            opts.body = JSON.stringify(body);
            opts.headers['Content-Type'] = 'application/json';
        }
    }

    const res = await fetch(url, opts);
    if (res.status === 401) {
        const nextUrl = encodeURIComponent(window.location.pathname + window.location.search);
        window.location.href = `/login?redirect=${nextUrl}`;
        throw new Error('Authentication required');
    }

    const data = await parseResponsePayload(res);
    if (!res.ok && !(allow409 && res.status === 409)) {
        const err = new Error(fmtApiError(data));
        err.status = res.status;
        err.data = data;
        throw err;
    }
    return data;
}

export function apiUpload(url, formData, opts = {}) {
    return apiFetch(url, { method: 'POST', body: formData, ...opts });
}
