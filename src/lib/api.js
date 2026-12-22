// Talking to the API. Same-origin session cookie (hvac_user_session, HttpOnly), CSRF token kept in memory only.

// The console is served from the same address as the API (the frontend server forwards /v1), so the browser's session cookie
// is first-party. The cookie cannot be read by this script; only the CSRF token is kept here, in memory, never in storage.
let csrfToken = null;
let onExpired = () => {};
let onSuspendedHandler = () => {};

export const setCsrf = (token) => { csrfToken = token || null; };
export const onSessionExpired = (handler) => { onExpired = handler; };
// A 403 whose detail says the company itself is suspended - shown as a full-page notice, not a form
// error or a generic "your role cannot do that", whether it happens at sign-in or on any later request.
export const onSuspended = (handler) => { onSuspendedHandler = handler; };

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

function messageFrom(body, status) {
  const detail = body && body.detail;
  if (typeof detail === 'string') return detail;
  if (Array.isArray(detail)) return detail.map((d) => d.msg || String(d)).join('; ');
  if (status === 403) return 'Your role cannot do that.';
  if (status === 404) return 'Not found.';
  if (status >= 500) return 'The server had a problem. Try again in a moment.';
  return `Request failed (${status}).`;
}

export async function api(path, { method = 'GET', params, body, headers = {} } = {}) {
  const url = new URL(path, window.location.origin);
  // Some paths come from API data (task and automation buttons): never send the CSRF token or session to another address.
  if (url.origin !== window.location.origin) throw new ApiError('That link points outside this site.', 0);
  for (const [key, value] of Object.entries(params || {})) if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value);
  const options = { method, headers: { Accept: 'application/json', ...headers }, credentials: 'same-origin' };
  if (method !== 'GET' && csrfToken) options.headers['X-CSRF-Token'] = csrfToken;
  if (body !== undefined) {
    if (body instanceof Blob || body instanceof File) {
      // A photo upload: send the file as-is (fetch sets Content-Type from the Blob's own type).
      options.body = body;
    } else {
      options.headers['Content-Type'] = 'application/json';
      options.body = JSON.stringify(body);
    }
  }
  let response;
  try {
    response = await fetch(url, options);
  } catch {
    throw new ApiError('Cannot reach the server. Check your connection.', 0);
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    // /v1/auth/* covers sign-in, registration, "who am I" and password reset - an expected 401 happens there
    // before anyone is signed in, so it must not trigger the "your session ended" handling the rest of the app uses.
    if (response.status === 401 && !path.startsWith('/v1/auth/')) onExpired();
    const message = messageFrom(data, response.status);
    if (response.status === 403 && /account is suspended/i.test(message)) onSuspendedHandler(message);
    throw new ApiError(message, response.status);
  }
  return data;
}

// A GET that returns a file (CSV or PDF) rather than JSON. Same session cookie as api(); do not parse the body as JSON.
export async function download(path, { params } = {}) {
  const url = new URL(path, window.location.origin);
  for (const [key, value] of Object.entries(params || {})) if (value !== undefined && value !== null && value !== '') url.searchParams.set(key, value);
  let response;
  try {
    response = await fetch(url, { credentials: 'same-origin' });
  } catch {
    throw new ApiError('Cannot reach the server. Check your connection.', 0);
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    if (response.status === 401 && !path.startsWith('/v1/auth/')) onExpired();
    const message = messageFrom(data, response.status);
    if (response.status === 403 && /account is suspended/i.test(message)) onSuspendedHandler(message);
    throw new ApiError(message, response.status);
  }
  return response.blob();
}

export function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

