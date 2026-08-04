import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/auth/require-admin'

// Settings store API keys (googleAiKey, openRouterKey, etc.) — admin-only in
// both directions. GET has no auth by design at the edge middleware (it only
// gates non-GET /api/* requests), so it must check in-handler.
export async function GET() {
  const auth = await requireAdmin()
  if (auth instanceof NextResponse) return auth

  try {
    const settings = await prisma.settings.findMany()
    const settingsMap: Record<string, unknown> = {}
    settings.forEach((s) => {
      settingsMap[s.key] = s.value
    })
    return NextResponse.json(settingsMap)
  } catch (error) {
    console.error('Error fetching settings:', error)
    return NextResponse.json({ error: 'Failed to fetch settings' }, { status: 500 })
  }
}

const updateSettingSchema = z.object({
  key: z.string().min(1).max(200),
  value: z.unknown(),
  description: z.string().max(500).optional().nullable()
})

export async function PUT(request: NextRequest) {
  const auth = await requireAdmin()
  if (auth instanceof NextResponse) return auth

  try {
    const parsed = updateSettingSchema.safeParse(await request.json())
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid input' }, { status: 400 })
    }
    const { key, value, description } = parsed.data

    const setting = await prisma.settings.upsert({
      where: { key },
      update: { value: value as Prisma.InputJsonValue, description },
      create: { key, value: value as Prisma.InputJsonValue, description }
    })

    return NextResponse.json(setting)
  } catch (error) {
    console.error('Error updating setting:', error)
    return NextResponse.json({ error: 'Failed to update setting' }, { status: 500 })
  }
}
