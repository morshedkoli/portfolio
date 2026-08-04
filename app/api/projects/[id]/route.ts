import { NextRequest, NextResponse } from 'next/server'
import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/auth/require-admin'
import { calculateOverallProgress } from '@/lib/utils/project-helpers'
import { UpdateProjectSchema } from '@/lib/validations/project'

// A single project by ID (as opposed to /api/projects?all=true) is only ever
// fetched by the admin edit flow — public project pages resolve by slug via
// lib/data/portfolio.ts, which filters to publishStatus: 'published'.
export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin()
  if (auth instanceof NextResponse) return auth

  try {
    const { id } = await params
    const project = await prisma.project.findUnique({
      where: { id }
    })

    if (!project) {
      return NextResponse.json(
        { error: 'Project not found' },
        { status: 404 }
      )
    }

    return NextResponse.json(project)
  } catch (error) {
    console.error('Error fetching project:', error)
    return NextResponse.json(
      { error: 'Failed to fetch project' },
      { status: 500 }
    )
  }
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin()
  if (auth instanceof NextResponse) return auth

  try {
    const { id } = await params
    const body = await request.json()
    const parsed = UpdateProjectSchema.omit({ id: true }).partial().safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid input', details: parsed.error.flatten() }, { status: 400 })
    }
    const data = parsed.data

    // overallProgress is derived, not client-settable — only recomputed when
    // the caller actually sent the fields it depends on.
    let overallProgress: number | undefined
    if (data.modules || data.features || data.roadmap) {
      overallProgress = calculateOverallProgress({
        modules: data.modules || [],
        features: data.features || [],
        roadmap: data.roadmap || []
      })
    }

    const project = await prisma.project.update({
      where: { id },
      data: {
        ...(data as Prisma.ProjectUpdateInput),
        ...(data.githubUrl !== undefined && { githubUrl: data.githubUrl || null }),
        ...(data.demoUrl !== undefined && { demoUrl: data.demoUrl || null }),
        ...(overallProgress !== undefined && { overallProgress })
      }
    })

    return NextResponse.json(project)
  } catch (error) {
    console.error('Error updating project:', error)
    return NextResponse.json(
      { error: 'Failed to update project' },
      { status: 500 }
    )
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await requireAdmin()
  if (auth instanceof NextResponse) return auth

  try {
    const { id } = await params
    await prisma.project.delete({
      where: { id }
    })

    return NextResponse.json({ message: 'Project deleted successfully' })
  } catch (error) {
    console.error('Error deleting project:', error)
    return NextResponse.json(
      { error: 'Failed to delete project' },
      { status: 500 }
    )
  }
}
