/**
 * Single source of truth for the API origin.
 *
 * Set VITE_API_URL at build time (Vercel → Project → Settings → Environment
 * Variables). Vite inlines it into the bundle, so changing it requires a
 * redeploy, not just an env edit.
 *
 * Falls back to the local dev server so `npm run dev` keeps working unchanged.
 */

// `||` not `??`: an env var defined with an empty value (easy to do in the
// Vercel UI) is a string, not undefined, so `??` would keep it. API_BASE would
// then be '' and every call would go to the Vercel domain itself instead of the
// API — surfacing as a 405 from Vercel rather than anything recognisable.
const CONFIGURED = import.meta.env.VITE_API_URL?.trim();

// The value must be an absolute origin. Anything without a scheme is treated
// by the browser as a *relative* path, so requests silently go to the page's
// own domain instead of the API. Pasting a Render resource id (`exs-…`) or a
// bare hostname produces exactly that, and it surfaces as a 405 from Vercel
// rather than as a configuration error.
const HAS_SCHEME = /^https?:\/\//i.test(CONFIGURED ?? '');

if (CONFIGURED && !HAS_SCHEME) {
  console.error(
    `[config] VITE_API_URL is "${CONFIGURED}", which is not an absolute URL. ` +
    'It must start with https:// — e.g. https://silicon-api.onrender.com. ' +
    'A Render internal address (redis://red-…) or a resource id (exs-…) is ' +
    'not the API origin. Falling back to http://localhost:3000.'
  );
}

const RAW_BASE = (HAS_SCHEME && CONFIGURED) || 'http://localhost:3000';

/** Origin with any trailing slash removed, e.g. "https://silicon-api.onrender.com". */
export const API_BASE = RAW_BASE.replace(/\/+$/, '');

/** WebSocket origin derived from API_BASE — https becomes wss, http becomes ws. */
export const WS_BASE = API_BASE.replace(/^http/, 'ws');

// A production bundle pointing at localhost is always a build-time
// misconfiguration. Say so loudly — otherwise the only symptom is
// ERR_CONNECTION_REFUSED with no indication of the cause.
if (import.meta.env.PROD && !CONFIGURED) {
  console.error(
    '[config] VITE_API_URL was not set when this bundle was built, so API ' +
    'calls will go to http://localhost:3000 and fail. Add it in Vercel → ' +
    'Settings → Environment Variables, then REDEPLOY — Vite inlines the value ' +
    'at build time, so an env change alone does nothing.'
  );
}

/**
 * Build an absolute API URL from a root-relative path.
 *   apiUrl('/api/admin/groups') -> 'https://silicon-api.onrender.com/api/admin/groups'
 */
export function apiUrl(path: string): string {
  return `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
}
