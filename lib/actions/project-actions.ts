'use server'

import { prisma } from '@/lib/prisma'
import type { Prisma, Project } from '@prisma/client'
import { revalidatePath } from 'next/cache'
import { isAdmin } from '@/lib/auth/require-admin'
import {
  CreateProjectSchema,
  UpdateProjectSchema,
  UpdateFeaturesSchema,
  UpdateModulesSchema,
  UpdateFlowSchema,
  UpdateTechStackSchema,
  UpdateApiStructureSchema,
  UpdateDatabaseDesignSchema,
  UpdateDeploymentSchema,
  ProjectLifecycleStatus,
  CreateProjectInput,
  UpdateProjectInput,
  ModuleItemType,
  FeatureItemType,
  RoadmapPhaseType,
  TechStackItemType,
  ApiEndpointType,
  DatabaseCollectionType,
  DeploymentInfoType,
  FlowDiagramType
} from '@/lib/validations/project'
import { calculateOverallProgress } from '@/lib/utils/project-helpers'

// Type for action response
type ActionResponse<T = unknown> = {
  success: boolean
  data?: T
  error?: string
}

/**
 * Get all projects with optional filtering
 */
export async function getProjects(options?: {
  lifecycleStatus?: string
  publishStatus?: string
  featured?: boolean
  limit?: number
}): Promise<ActionResponse> {
  if (!(await isAdmin())) return { success: false, error: 'Unauthorized' }
  try {
    const where: Record<string, unknown> = {}
    
    if (options?.lifecycleStatus) {
      where.lifecycleStatus = options.lifecycleStatus
    }
    if (options?.publishStatus) {
      where.publishStatus = options.publishStatus
    }
    if (options?.featured !== undefined) {
      where.featured = options.featured
    }

    const projects = await prisma.project.findMany({
      where,
      orderBy: [
        { featured: 'desc' },
        { order: 'asc' },
        { createdAt: 'desc' }
      ],
      take: options?.limit
    })

    return { success: true, data: projects }
  } catch (error) {
    console.error('Error fetching projects:', error)
    return { success: false, error: 'Failed to fetch projects' }
  }
}

/**
 * Get project by ID
 */
export async function getProjectById(id: string): Promise<ActionResponse<Project>> {
  if (!(await isAdmin())) return { success: false, error: 'Unauthorized' }
  try {
    const project = await prisma.project.findUnique({
      where: { id }
    })

    if (!project) {
      return { success: false, error: 'Project not found' }
    }

    return { success: true, data: project }
  } catch (error) {
    console.error('Error fetching project:', error)
    return { success: false, error: 'Failed to fetch project' }
  }
}

/**
 * Get project by slug
 */
export async function getProjectBySlug(slug: string): Promise<ActionResponse> {
  if (!(await isAdmin())) return { success: false, error: 'Unauthorized' }
  try {
    const project = await prisma.project.findUnique({
      where: { slug }
    })

    if (!project) {
      return { success: false, error: 'Project not found' }
    }

    return { success: true, data: project }
  } catch (error) {
    console.error('Error fetching project:', error)
    return { success: false, error: 'Failed to fetch project' }
  }
}

/**
 * Create a new project
 */
export async function createProject(input: CreateProjectInput): Promise<ActionResponse> {
  if (!(await isAdmin())) return { success: false, error: 'Unauthorized' }
  try {
    const validated = CreateProjectSchema.parse(input)
    
    // Check if slug already exists
    const existing = await prisma.project.findUnique({
      where: { slug: validated.slug }
    })
    
    if (existing) {
      return { success: false, error: 'A project with this slug already exists' }
    }

    // Calculate initial progress
    const overallProgress = calculateOverallProgress({
      modules: validated.modules,
      features: validated.features,
      roadmap: validated.roadmap
    })

    const project = await prisma.project.create({
      data: {
        ...(validated as Prisma.ProjectCreateInput),
        overallProgress,
        githubUrl: validated.githubUrl || null,
        demoUrl: validated.demoUrl || null
      }
    })

    revalidatePath('/admin/projects')
    revalidatePath('/projects')
    
    return { success: true, data: project }
  } catch (error) {
    console.error('Error creating project:', error)
    if (error instanceof Error) {
      return { success: false, error: error.message }
    }
    return { success: false, error: 'Failed to create project' }
  }
}

/**
 * Update a project
 */
export async function updateProject(input: UpdateProjectInput): Promise<ActionResponse> {
  if (!(await isAdmin())) return { success: false, error: 'Unauthorized' }
  try {
    const validated = UpdateProjectSchema.parse(input)
    const { id } = validated

    // `.partial()` makes keys optional but does NOT disable `.default()`, so an
    // absent key still parses into its default. Writing the whole parsed object
    // would therefore reset every field the caller did not send — unpublishing
    // the project and emptying techStack/features/gallery on a title-only save.
    // Persist only the keys actually supplied.
    const supplied = new Set(Object.keys(input as Record<string, unknown>))
    const updateData = Object.fromEntries(
      Object.entries(validated).filter(([key]) => key !== 'id' && supplied.has(key))
    ) as Omit<typeof validated, 'id'>

    // If slug is being updated, check for duplicates
    if (updateData.slug) {
      const existing = await prisma.project.findFirst({
        where: {
          slug: updateData.slug,
          NOT: { id }
        }
      })
      
      if (existing) {
        return { success: false, error: 'A project with this slug already exists' }
      }
    }

    // Calculate progress if relevant fields are updated
    let overallProgress: number | undefined
    if (updateData.modules || updateData.features || updateData.roadmap) {
      const currentProject = await prisma.project.findUnique({ where: { id } })
      if (currentProject) {
        overallProgress = calculateOverallProgress({
          modules: updateData.modules || (currentProject.modules as unknown as ModuleItemType[]),
          features: updateData.features || (currentProject.features as unknown as FeatureItemType[]),
          roadmap: updateData.roadmap || (currentProject.roadmap as unknown as RoadmapPhaseType[])
        })
      }
    }

    // These two were previously written unconditionally, so any partial update
    // that did not include them (saving just the title, say) silently cleared
    // both links. Only normalise them when the caller actually sent them.
    const linkFields: Record<string, string | null> = {}
    if ('githubUrl' in updateData) linkFields.githubUrl = updateData.githubUrl || null
    if ('demoUrl' in updateData) linkFields.demoUrl = updateData.demoUrl || null

    const project = await prisma.project.update({
      where: { id },
      data: {
        ...(updateData as Prisma.ProjectUpdateInput),
        ...(overallProgress !== undefined && { overallProgress }),
        ...linkFields,
      }
    })

    revalidatePath('/admin/projects')
    revalidatePath('/projects')
    revalidatePath(`/projects/${project.slug}`)
    
    return { success: true, data: project }
  } catch (error) {
    console.error('Error updating project:', error)
    if (error instanceof Error) {
      return { success: false, error: error.message }
    }
    return { success: false, error: 'Failed to update project' }
  }
}

/**
 * Delete a project
 */
export async function deleteProject(id: string): Promise<ActionResponse> {
  if (!(await isAdmin())) return { success: false, error: 'Unauthorized' }
  try {
    await prisma.project.delete({
      where: { id }
    })

    revalidatePath('/admin/projects')
    revalidatePath('/projects')
    
    return { success: true }
  } catch (error) {
    console.error('Error deleting project:', error)
    return { success: false, error: 'Failed to delete project' }
  }
}

/**
 * Update project features
 */
export async function updateProjectFeatures(input: {
  projectId: string
  features: FeatureItemType[]
}): Promise<ActionResponse> {
  if (!(await isAdmin())) return { success: false, error: 'Unauthorized' }
  try {
    const validated = UpdateFeaturesSchema.parse(input)

    const currentProject = await prisma.project.findUnique({
      where: { id: validated.projectId }
    })

    if (!currentProject) {
      return { success: false, error: 'Project not found' }
    }

    const overallProgress = calculateOverallProgress({
      modules: currentProject.modules as unknown as ModuleItemType[],
      features: validated.features,
      roadmap: currentProject.roadmap as unknown as RoadmapPhaseType[]
    })

    const project = await prisma.project.update({
      where: { id: validated.projectId },
      data: {
        features: validated.features as Prisma.ProjectUpdateInput['features'],
        overallProgress
      }
    })

    revalidatePath('/admin/projects')
    revalidatePath(`/projects/${project.slug}`)
    
    return { success: true, data: project }
  } catch (error) {
    console.error('Error updating features:', error)
    return { success: false, error: 'Failed to update features' }
  }
}

/**
 * Update project modules
 */
export async function updateProjectModules(input: {
  projectId: string
  modules: ModuleItemType[]
}): Promise<ActionResponse> {
  if (!(await isAdmin())) return { success: false, error: 'Unauthorized' }
  try {
    const validated = UpdateModulesSchema.parse(input)

    const currentProject = await prisma.project.findUnique({
      where: { id: validated.projectId }
    })

    if (!currentProject) {
      return { success: false, error: 'Project not found' }
    }

    const overallProgress = calculateOverallProgress({
      modules: validated.modules,
      features: currentProject.features as unknown as FeatureItemType[],
      roadmap: currentProject.roadmap as unknown as RoadmapPhaseType[]
    })

    const project = await prisma.project.update({
      where: { id: validated.projectId },
      data: {
        modules: validated.modules,
        overallProgress
      }
    })

    revalidatePath('/admin/projects')
    revalidatePath(`/projects/${project.slug}`)
    
    return { success: true, data: project }
  } catch (error) {
    console.error('Error updating modules:', error)
    return { success: false, error: 'Failed to update modules' }
  }
}

/**
 * Update project flow diagram
 */
export async function updateProjectFlow(input: {
  projectId: string
  flowDiagram: FlowDiagramType
}): Promise<ActionResponse> {
  if (!(await isAdmin())) return { success: false, error: 'Unauthorized' }
  try {
    const validated = UpdateFlowSchema.parse(input)
    
    const project = await prisma.project.update({
      where: { id: validated.projectId },
      data: {
        flowDiagram: validated.flowDiagram
      }
    })

    revalidatePath('/admin/projects')
    revalidatePath(`/projects/${project.slug}`)
    
    return { success: true, data: project }
  } catch (error) {
    console.error('Error updating flow diagram:', error)
    return { success: false, error: 'Failed to update flow diagram' }
  }
}

/**
 * Update project tech stack
 */
export async function updateProjectTechStack(input: {
  projectId: string
  techStack: TechStackItemType[]
}): Promise<ActionResponse> {
  if (!(await isAdmin())) return { success: false, error: 'Unauthorized' }
  try {
    const validated = UpdateTechStackSchema.parse(input)
    
    const project = await prisma.project.update({
      where: { id: validated.projectId },
      data: {
        techStack: validated.techStack,
        // Also update legacy technologies field for backward compatibility
        technologies: validated.techStack.map(t => t.name)
      }
    })

    revalidatePath('/admin/projects')
    revalidatePath(`/projects/${project.slug}`)
    
    return { success: true, data: project }
  } catch (error) {
    console.error('Error updating tech stack:', error)
    return { success: false, error: 'Failed to update tech stack' }
  }
}

/**
 * Update project API structure
 */
export async function updateProjectApiStructure(input: {
  projectId: string
  apiStructure: ApiEndpointType[]
}): Promise<ActionResponse> {
  if (!(await isAdmin())) return { success: false, error: 'Unauthorized' }
  try {
    const validated = UpdateApiStructureSchema.parse(input)
    
    const project = await prisma.project.update({
      where: { id: validated.projectId },
      data: {
        apiStructure: validated.apiStructure
      }
    })

    revalidatePath('/admin/projects')
    revalidatePath(`/projects/${project.slug}`)
    
    return { success: true, data: project }
  } catch (error) {
    console.error('Error updating API structure:', error)
    return { success: false, error: 'Failed to update API structure' }
  }
}

/**
 * Update project database design
 */
export async function updateProjectDatabaseDesign(input: {
  projectId: string
  databaseDesign: DatabaseCollectionType[]
}): Promise<ActionResponse> {
  if (!(await isAdmin())) return { success: false, error: 'Unauthorized' }
  try {
    const validated = UpdateDatabaseDesignSchema.parse(input)
    
    const project = await prisma.project.update({
      where: { id: validated.projectId },
      data: {
        databaseDesign: validated.databaseDesign
      }
    })

    revalidatePath('/admin/projects')
    revalidatePath(`/projects/${project.slug}`)
    
    return { success: true, data: project }
  } catch (error) {
    console.error('Error updating database design:', error)
    return { success: false, error: 'Failed to update database design' }
  }
}

/**
 * Update project deployment info
 */
export async function updateProjectDeployment(input: {
  projectId: string
  deployment: DeploymentInfoType
}): Promise<ActionResponse> {
  if (!(await isAdmin())) return { success: false, error: 'Unauthorized' }
  try {
    const validated = UpdateDeploymentSchema.parse(input)
    
    const project = await prisma.project.update({
      where: { id: validated.projectId },
      data: {
        deployment: validated.deployment
      }
    })

    revalidatePath('/admin/projects')
    revalidatePath(`/projects/${project.slug}`)
    
    return { success: true, data: project }
  } catch (error) {
    console.error('Error updating deployment:', error)
    return { success: false, error: 'Failed to update deployment info' }
  }
}

/**
 * Update project lifecycle status
 */
export async function updateProjectLifecycleStatus(
  id: string,
  lifecycleStatus: string
): Promise<ActionResponse> {
  if (!(await isAdmin())) return { success: false, error: 'Unauthorized' }
  try {
    const parsed = ProjectLifecycleStatus.safeParse(lifecycleStatus)
    if (!parsed.success) {
      return { success: false, error: 'Invalid lifecycle status' }
    }

    const project = await prisma.project.update({
      where: { id },
      data: { lifecycleStatus: parsed.data }
    })

    revalidatePath('/admin/projects')
    revalidatePath(`/projects/${project.slug}`)
    
    return { success: true, data: project }
  } catch (error) {
    console.error('Error updating lifecycle status:', error)
    return { success: false, error: 'Failed to update lifecycle status' }
  }
}

/**
 * Get project statistics
 */
export async function getProjectStats(): Promise<ActionResponse> {
  if (!(await isAdmin())) return { success: false, error: 'Unauthorized' }
  try {
    const [
      total,
      idea,
      planning,
      design,
      development,
      testing,
      deployment,
      live,
      published,
      draft
    ] = await Promise.all([
      prisma.project.count(),
      prisma.project.count({ where: { lifecycleStatus: 'idea' } }),
      prisma.project.count({ where: { lifecycleStatus: 'planning' } }),
      prisma.project.count({ where: { lifecycleStatus: 'design' } }),
      prisma.project.count({ where: { lifecycleStatus: 'development' } }),
      prisma.project.count({ where: { lifecycleStatus: 'testing' } }),
      prisma.project.count({ where: { lifecycleStatus: 'deployment' } }),
      prisma.project.count({ where: { lifecycleStatus: 'live' } }),
      prisma.project.count({ where: { publishStatus: 'published' } }),
      prisma.project.count({ where: { publishStatus: 'draft' } })
    ])

    return {
      success: true,
      data: {
        total,
        byLifecycle: { idea, planning, design, development, testing, deployment, live },
        byPublishStatus: { published, draft }
      }
    }
  } catch (error) {
    console.error('Error fetching project stats:', error)
    return { success: false, error: 'Failed to fetch project statistics' }
  }
}
