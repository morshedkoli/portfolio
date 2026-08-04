/**
 * Fetch wrapper for admin pages.
 *
 * Page access is guarded server-side (see proxy.ts), but a session can still
 * expire while a tab sits open — the page stays rendered while every API call
 * starts 401ing. This wrapper catches that and sends the user to the login
 * page instead of leaving them stuck on error toasts.
 */
export async function adminFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const res = await fetch(input, init)
  if (res.status === 401 && typeof window !== 'undefined') {
    localStorage.removeItem('adminUser')
    window.location.href = '/admin/login'
  }
  return res
}
