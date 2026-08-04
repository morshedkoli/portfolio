import { z } from 'zod'

export const educationCreateSchema = z.object({
  institution: z.string().min(1).max(200),
  degree: z.string().min(1).max(200),
  field: z.string().max(200).optional().nullable(),
  description: z.string().max(3000).optional().nullable(),
  startDate: z.coerce.date(),
  endDate: z.coerce.date().optional().nullable(),
  current: z.boolean().default(false),
  gpa: z.string().max(20).optional().nullable(),
  order: z.number().int().min(0).default(0)
})

export const educationUpdateSchema = educationCreateSchema.partial()

export type EducationCreate = z.infer<typeof educationCreateSchema>
export type EducationUpdate = z.infer<typeof educationUpdateSchema>
