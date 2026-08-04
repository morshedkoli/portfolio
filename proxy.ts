import { NextRequest, NextResponse } from 'next/server'
import { verifySessionToken, SESSION_COOKIE } from '@/lib/auth/session'

// POST endpoints that are intentionally public (no admin session required).
const PUBLIC_POST = new Set(['/api/auth/login', '/api/auth/logout', '/api/contact'])

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS'])

const LOGIN_PATH = '/admin/login'
const ADMIN_HOME = '/admin/dashboard'

/**
 * Edge middleware (Next 16 `proxy`).
 *
 * The single authentication boundary for the admin area. Two jobs:
 *
 *   1. Admin pages — every `/admin/*` request must carry a valid session
 *      cookie, or it is redirected to the login page. This is server-side and
 *      runs before any admin markup or client bundle is served.
 *   2. Mutating `/api/*` requests — anything that isn't a safe (read) method
 *      needs the same session, except a small allowlist of public endpoints.
 *      Handlers repeat the check in-process (see lib/auth/require-admin).
 */
export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl
  const method = request.method

  if (pathname.startsWith('/admin')) {
    return guardAdminPage(request, pathname)
  }

  if (pathname.startsWith('/api/')) {
    const isMutation = !SAFE_METHODS.has(method)
    const isPublic = method === 'POST' && PUBLIC_POST.has(pathname)
    if (isMutation && !isPublic) {
      const session = await readSession(request)
      if (!session) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
      }
    }
  }

  return NextResponse.next()
}

/**
 * Verifies the session cookie, treating any failure — including a missing
 * signing secret, which makes `verifySessionToken` throw — as "not signed in".
 * Failing closed here keeps a misconfigured deployment locked rather than
 * crashing every admin request with a 500.
 */
async function readSession(request: NextRequest) {
  try {
    return await verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value)
  } catch {
    return null
  }
}

async function guardAdminPage(request: NextRequest, pathname: string) {
  const session = await readSession(request)

  if (pathname === LOGIN_PATH) {
    // Already signed in: no reason to show the form again.
    if (session) return NextResponse.redirect(new URL(ADMIN_HOME, request.url))
    return NextResponse.next()
  }

  if (!session) {
    const url = new URL(LOGIN_PATH, request.url)
    // Remembered so the login can return the user where they were headed. The
    // login page only honours same-origin admin paths.
    url.searchParams.set('next', pathname)
    return NextResponse.redirect(url)
  }

  return NextResponse.next()
}

export const config = {
  matcher: ['/admin/:path*', '/api/:path*'],
}
