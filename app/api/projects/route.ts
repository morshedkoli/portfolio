import { NextRequest, NextResponse } from 'next/server'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/auth/require-admin'
import { CreateProjectSchema } from '@/lib/validations/project'

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = new URL(request.url)
    const includeAll = searchParams.get('all') === 'true'
    const lifecycleStatus = searchParams.get('lifecycleStatus')

    // `all=true` and lifecycleStatus filtering expose drafts/unpublished
    // projects — only the admin UI needs that, so gate it.
    if (includeAll || lifecycleStatus) {
      const auth = await requireAdmin()
      if (auth instanceof NextResponse) return auth
    }

    const where: Record<string, unknown> = {}

    // For public API, only show published projects
    if (!includeAll) {
      where.publishStatus = 'published'
    }

    if (lifecycleStatus) {
      where.lifecycleStatus = lifecycleStatus
    }

    const projects = await prisma.project.findMany({
      where,
      orderBy: [{ featured: 'desc' }, { order: 'asc' }, { createdAt: 'desc' }]
    })

    return NextResponse.json(projects)
  } catch (error) {
    console.error('Error fetching projects:', error)
    return NextResponse.json(
      { error: 'Failed to fetch projects' },
      { status: 500 }
    )
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireAdmin()
  if (auth instanceof NextResponse) return auth

  try {
    const body = await request.json()
    const parsed = CreateProjectSchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid input', details: parsed.error.flatten() }, { status: 400 })
    }
    const data = parsed.data

    const existing = await prisma.project.findUnique({ where: { slug: data.slug } })
    if (existing) {
      return NextResponse.json(
        { error: 'A project with this slug already exists' },
        { status: 400 }
      )
    }

    const project = await prisma.project.create({
      data: {
        ...(data as Prisma.ProjectCreateInput),
        githubUrl: data.githubUrl || null,
        demoUrl: data.demoUrl || null
      }
    })

    return NextResponse.json(project, { status: 201 })
  } catch (error) {
    console.error('Error creating project:', error)
    return NextResponse.json(
      { error: 'Failed to create project' },
      { status: 500 }
    )
  }
}
