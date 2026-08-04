import { redirect } from 'next/navigation'

/**
 * Admin entry point.
 *
 * Reaching this at all means `proxy.ts` has already verified the session — an
 * unauthenticated request is redirected to the login page before it gets here.
 * So there is nothing left to decide, and nothing to decide it with on the
 * client: send the user to the dashboard.
 */
export default function AdminIndex() {
  redirect('/admin/dashboard')
}
