// Talking to the Rytsense internal (super admin) console's own API, entirely separate from the
// company console's /v1 (see lib/api.js). Session cookie: rytsense_internal_session (HttpOnly,
// SameSite=Strict, path /internal) - not readable here. CSRF token kept in memory only.
let csrfToken = null;
let onExpired = () => {};

export const setInternalCsrf = (token) => { csrfToken = token || null; };
export const onInternalSessionExpired = (handler) => { onExpired = handler; };

export class InternalApiError extends Error {
  constructor(message, status, retryAfter) {
    super(message);
    this.status = status;
    this.retryAfter = retryAfter ?? null;
  }
}

function messageFrom(body, status) {
  const detail = body && body.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) return detail.map((d) => d.msg || String(d)).join('; ');
  if (status === 401) return 'Sign in to the internal console';
  if (status === 403) return 'Your role cannot do this';
  if (status === 404) return 'Not found';
  if (status === 503) return 'The action was not recorded, so it was not done.';
  if (status >= 500) return 'The server had a problem. Try again in a moment.';
  return `Request failed (${status}).`;
}

export async function internalApi(path, { method = 'GET', params, body, headers = {} } = {}) {
  const url = new URL(`/internal/v1${path}`, window.location.origin);
  for (const [key, value] of Object.entries(params || {})) if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value);
  const options = { method, headers: { Accept: 'application/json', ...headers }, credentials: 'include' };
  if (method !== 'GET' && csrfToken) options.headers['X-CSRF-Token'] = csrfToken;
  if (body !== undefined) {
    options.headers['Content-Type'] = 'application/json';
    options.body = JSON.stringify(body);
  }
  let response;
  try {
    response = await fetch(url, options);
  } catch {
    throw new InternalApiError('Cannot reach the server. Check your connection.', 0);
  }
  const isJson = (response.headers.get('content-type') || '').includes('json');
  if (!response.ok) {
    const data = isJson ? await response.json().catch(() => null) : null;
    // /auth/* covers sign-in, the 2FA challenge and "who am I" - an expected 401 happens there before
    // anyone is signed in, so it must not trigger the "your session ended" redirect the rest of the console uses.
    if (response.status === 401 && !path.startsWith('/auth/')) onExpired();
    const retryAfter = response.status === 429 ? Number(response.headers.get('Retry-After')) || null : null;
    throw new InternalApiError(messageFrom(data, response.status), response.status, retryAfter);
  }
  // A 200 that isn't JSON (an HTML error page from a misrouted proxy, for example) must never be
  // treated as an empty-but-valid answer - that used to silently fall back to showing the login form.
  if (!isJson) {
    throw new InternalApiError('The internal console cannot reach its server.', response.status);
  }
  return response.json();
}

// A GET that returns a file (e.g. the audit export) rather than JSON - same auth, same base path.
export async function internalDownload(path, { params } = {}) {
  const url = new URL(`/internal/v1${path}`, window.location.origin);
  for (const [key, value] of Object.entries(params || {})) if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value);
  const response = await fetch(url, { credentials: 'include' });
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new InternalApiError(messageFrom(data, response.status), response.status);
  }
  return response.blob();
}
