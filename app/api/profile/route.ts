import { NextRequest, NextResponse } from 'next/server'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/auth/require-admin'
import { profileUpsertSchema } from '@/lib/validations/profile'

export async function GET() {
  try {
    const profile = await prisma.profile.findFirst({
      orderBy: { updatedAt: 'desc' }
    })

    if (!profile) {
      // Return default profile if none exists
      return NextResponse.json({
        name: 'Murshed Koli',
        title: 'Full Stack Developer',
        description: 'Passionate web developer with expertise in modern technologies',
        email: 'murshed@example.com',
        phone: '+1 (555) 123-4567',
        location: 'New York, NY',
        socialLinks: {
          github: 'https://github.com/murshedkoli',
          linkedin: 'https://linkedin.com/in/murshedkoli',
          twitter: 'https://twitter.com/murshedkoli'
        }
      })
    }

    return NextResponse.json(profile)
  } catch (error) {
    console.error('Error fetching profile:', error)
    return NextResponse.json(
      { error: 'Failed to fetch profile' },
      { status: 500 }
    )
  }
}

export async function PUT(request: NextRequest) {
  const auth = await requireAdmin()
  if (auth instanceof NextResponse) return auth

  try {
    const body = await request.json()
    const parsed = profileUpsertSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid input', details: parsed.error.flatten() }, { status: 400 })
    }
    const data = parsed.data

    // Check if profile exists
    const existingProfile = await prisma.profile.findFirst()

    const profile = existingProfile
      ? await prisma.profile.update({ where: { id: existingProfile.id }, data })
      : await prisma.profile.create({ data })

    return NextResponse.json(profile)
  } catch (error) {
    console.error('Error updating profile:', error)
    return NextResponse.json(
      { error: 'Failed to update profile' },
      { status: 500 }
    )
  }
}