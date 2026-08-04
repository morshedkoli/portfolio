import { prisma } from '@/lib/prisma'

export interface RateLimitResult {
  ok: boolean
  remaining: number
}

/**
 * Fixed-window rate limiter backed by MongoDB so limits hold across
 * serverless cold starts and multiple instances (an in-memory Map does not).
 * A DB round-trip per call is an acceptable cost for low-traffic,
 * high-value endpoints like login and contact.
 */
export async function rateLimit(key: string, limit: number, windowMs: number): Promise<RateLimitResult> {
  const now = new Date()
  const existing = await prisma.rateLimitBucket.findUnique({ where: { key } })

  if (!existing || existing.resetAt < now) {
    await prisma.rateLimitBucket.upsert({
      where: { key },
      create: { key, count: 1, resetAt: new Date(now.getTime() + windowMs) },
      update: { count: 1, resetAt: new Date(now.getTime() + windowMs) }
    })
    return { ok: true, remaining: limit - 1 }
  }

  const updated = await prisma.rateLimitBucket.update({
    where: { key },
    data: { count: { increment: 1 } }
  })

  if (updated.count > limit) {
    return { ok: false, remaining: 0 }
  }
  return { ok: true, remaining: limit - updated.count }
}

/** Best-effort client IP from proxy headers. */
export function clientIp(headers: Headers): string {
  return (
    headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    headers.get('x-real-ip') ||
    'unknown'
  )
}
