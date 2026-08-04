import { NextResponse } from 'next/server'
import { SESSION_COOKIE } from '@/lib/auth/session'

/**
 * Ends the admin session by clearing the signed cookie.
 *
 * Public by design: it only ever clears the caller's own cookie, and an expired
 * or absent session must still be able to complete a logout cleanly.
 */
export async function POST() {
  const res = NextResponse.json({ ok: true })
  res.cookies.set(SESSION_COOKIE, '', {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 0,
  })
  return res
}
