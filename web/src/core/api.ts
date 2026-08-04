/**
 * Single source of truth for the API origin.
 *
 * Set VITE_API_URL at build time (Vercel → Project → Settings → Environment
 * Variables). Vite inlines it into the bundle, so changing it requires a
 * redeploy, not just an env edit.
 *
 * Falls back to the local dev server so `npm run dev` keeps working unchanged.
 */
const RAW_BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

/** Origin with any trailing slash removed, e.g. "https://silicon-api.onrender.com". */
export const API_BASE = RAW_BASE.replace(/\/+$/, '');

/** WebSocket origin derived from API_BASE — https becomes wss, http becomes ws. */
export const WS_BASE = API_BASE.replace(/^http/, 'ws');

/**
 * Build an absolute API URL from a root-relative path.
 *   apiUrl('/api/admin/groups') -> 'https://silicon-api.onrender.com/api/admin/groups'
 */
export function apiUrl(path: string): string {
  return `${API_BASE}${path.startsWith('/') ? path : `/${path}`}`;
}
