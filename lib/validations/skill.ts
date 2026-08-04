import { z } from 'zod'

export const skillCreateSchema = z.object({
  name: z.string().min(1).max(120),
  category: z.string().min(1).max(60),
  proficiency: z.number().int().min(1).max(100),
  icon: z.string().max(200).optional().nullable(),
  order: z.number().int().min(0).default(0),
  isEnabled: z.boolean().default(true)
})

export const skillUpdateSchema = skillCreateSchema.partial()

export type SkillCreate = z.infer<typeof skillCreateSchema>
export type SkillUpdate = z.infer<typeof skillUpdateSchema>
