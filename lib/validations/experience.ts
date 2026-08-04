import { z } from 'zod'

export const experienceCreateSchema = z.object({
  company: z.string().min(1).max(200),
  position: z.string().min(1).max(200),
  description: z.string().min(1).max(3000),
  startDate: z.coerce.date(),
  endDate: z.coerce.date().optional().nullable(),
  current: z.boolean().default(false),
  location: z.string().max(200).optional().nullable(),
  order: z.number().int().min(0).default(0)
})

export const experienceUpdateSchema = experienceCreateSchema.partial()

export type ExperienceCreate = z.infer<typeof experienceCreateSchema>
export type ExperienceUpdate = z.infer<typeof experienceUpdateSchema>
