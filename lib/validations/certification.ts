import { z } from 'zod'

export const certificationCreateSchema = z.object({
  name: z.string().min(1).max(200),
  issuer: z.string().min(1).max(200),
  date: z.coerce.date(),
  url: z.string().url().max(500).optional().nullable(),
  fileUrl: z.string().max(500).optional().nullable(),
  fileType: z.string().max(20).optional().nullable(),
  thumbnailUrl: z.string().max(500).optional().nullable(),
  description: z.string().max(2000).optional().nullable(),
  order: z.number().int().min(0).default(0)
})

export const certificationUpdateSchema = certificationCreateSchema.partial()

export type CertificationCreate = z.infer<typeof certificationCreateSchema>
export type CertificationUpdate = z.infer<typeof certificationUpdateSchema>
