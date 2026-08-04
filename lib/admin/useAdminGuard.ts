'use client'

/**
 * Admin page gate.
 *
 * Authentication is enforced server-side in `proxy.ts`: an `/admin/*` request
 * without a valid session cookie is redirected to the login page before any of
 * this code is served. By the time a manager page renders, the session is
 * already proven, so this hook has nothing left to check.
 *
 * It stays as the pages' render gate (they render nothing until it returns
 * true) and to keep one obvious place to hang client-side session logic. It
 * must never gate on anything the browser can set — the previous localStorage
 * flag let anyone into the admin UI by typing one line in devtools.
 *
 * Sessions that expire while a tab is open are handled by `adminFetch`, which
 * redirects to the login page on the first 401.
 */
export function useAdminGuard(): boolean {
  return true
}
