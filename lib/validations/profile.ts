import { z } from 'zod'

export const profileUpsertSchema = z.object({
  name: z.string().min(1).max(200),
  title: z.string().min(1).max(200),
  description: z.string().min(1).max(3000),
  email: z.string().email().max(200),
  phone: z.string().max(50).optional().nullable(),
  location: z.string().max(200).optional().nullable(),
  avatar: z.string().max(1000).optional().nullable(),
  heroImage: z.string().max(1000).optional().nullable(),
  heroPortrait: z.string().max(1000).optional().nullable(),
  storyImage: z.string().max(1000).optional().nullable(),
  resume: z.string().max(1000).optional().nullable(),
  socialLinks: z.record(z.string(), z.string().max(500)).optional().nullable()
})

export type ProfileUpsert = z.infer<typeof profileUpsertSchema>
