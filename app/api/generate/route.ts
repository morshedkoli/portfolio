import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { GoogleGenAI } from '@google/genai'
import { prisma } from '@/lib/prisma'
import { requireAdmin } from '@/lib/auth/require-admin'
import { rateLimit, clientIp } from '@/lib/rate-limit'

const generateSchema = z.object({
  field: z.string().min(1).max(60),
  contextData: z.record(z.string(), z.unknown()).optional().default({})
})

const contextString = (value: unknown, max = 500): string => {
  if (typeof value !== 'string') return ''
  return value.slice(0, max)
}

export async function POST(req: NextRequest) {
  const auth = await requireAdmin()
  if (auth instanceof NextResponse) return auth

  const { ok } = await rateLimit(`generate:${clientIp(req.headers)}`, 20, 60_000)
  if (!ok) {
    return NextResponse.json({ error: 'Too many requests. Please slow down.' }, { status: 429 })
  }

  try {
    const parsed = generateSchema.safeParse(await req.json())
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid input' }, { status: 400 })
    }
    const { field, contextData } = parsed.data

    // Build the prompt dynamically based on the field type. Every value
    // pulled from contextData is capped and coerced to a string so a large
    // or malformed payload can't blow up prompt size / billed tokens.
    let prompt = ''
    switch (field) {
      case 'project-description': {
        const title = contextString(contextData.title)
        const tech = contextString(contextData.tech)
        const type = contextString(contextData.type)
        prompt = `Write an engaging, professional, and concise 2-3 paragraph description for a software project named "${title}". ${tech ? 'It uses: ' + tech + '.' : ''} ${type ? 'Type: ' + type + '.' : ''} Emphasize the problem it solves and its technical excellence. Do not use markdown headers, just plain text or simple paragraphs.`
        break
      }
      case 'project-seo':
        prompt = `Write a concise 150-160 character SEO meta description for a software project named "${contextString(contextData.title)}". Make it click-worthy and professional.`
        break
      case 'experience-description':
        prompt = `Expand the following bullet points into a professional, cohesive 2-3 paragraph experience summary for a "${contextString(contextData.position)}" role at "${contextString(contextData.company)}". Make it sound impactful and results-oriented. Context: ${contextString(contextData.currentDesc, 2000) || 'General responsibilities'}`
        break
      case 'profile-description':
        prompt = `Write an impactful, professional standard "About Me" biography (about 3-4 sentences long) for a person named ${contextString(contextData.name) || 'someone'}, working as a ${contextString(contextData.title) || 'Developer'}. Make it sound modern, tech-forward, and authoritative.`
        break
      case 'profile-title':
        prompt = `Enhance the professional title "${contextString(contextData.title)}" for a portfolio hero section. Keep it concise, punchy, and modern (e.g., 'Full Stack Developer', 'Senior Cloud Architect'). Output ONLY the title with no quotes.`
        break
      case 'project-title':
        prompt = `Enhance the project title "${contextString(contextData.title)}" to be catchy and professional. Output ONLY the title (max 5 words) with no quotes.`
        break
      case 'education-description':
        prompt = `Write a professional 1-2 sentence description of the academic achievements or focus areas for a degree in "${contextString(contextData.degree) || 'Technology'}" at "${contextString(contextData.institution) || 'University'}". Context: ${contextString(contextData.currentDesc, 2000)}`
        break
      case 'certification-description':
        prompt = `Write a concise, professional 1-2 sentence description highlighting the value and skills demonstrated by the "${contextString(contextData.name) || 'Professional'}" certification. Context: ${contextString(contextData.currentDesc, 2000)}`
        break
      case 'settings-seo-description':
        prompt = `Write a highly optimized, professional SEO meta description (150-160 characters) for a developer portfolio website named "${contextString(contextData.title) || 'Portfolio'}". Make it click-worthy.`
        break
      default: {
        // Real callers currently pass human-readable labels (e.g. "Project Title")
        // rather than the kebab-case ids matched above, so this is the common path.
        const safeContext = Object.fromEntries(
          Object.entries(contextData).map(([k, v]) => [k, contextString(v, 2000)])
        )
        prompt = `Refine and perfectly format the following text for a professional portfolio field named "${field}". Ensure industry-standard capitalization, spelling, and professional tone. If it's a short title or name, output ONLY the refined phrase with no quotes or extra punctuation. Context data: ${JSON.stringify(safeContext)}`
        break
      }
    }

    // Fetch custom API keys from settings if available
    let customGoogleKey: string | null = null
    let customOpenRouterKey: string | null = null
    try {
      const googleAiSetting = await prisma.settings.findUnique({ where: { key: 'googleAiKey' } })
      const openRouterSetting = await prisma.settings.findUnique({ where: { key: 'openRouterKey' } })
      if (googleAiSetting?.value) customGoogleKey = String(googleAiSetting.value).replace(/^["']|["']$/g, '').trim()
      if (openRouterSetting?.value) customOpenRouterKey = String(openRouterSetting.value).replace(/^["']|["']$/g, '').trim()
    } catch (e) {
      console.error('Settings DB error:', e)
    }

    const googleKey = customGoogleKey || process.env.GOOGLE_AI_API_KEY
    if (googleKey) {
      try {
        const ai = new GoogleGenAI({ apiKey: googleKey })
        const response = await ai.models.generateContent({
          model: 'gemini-2.5-flash',
          contents: prompt
        })

        if (response.text) {
          return NextResponse.json({ text: response.text })
        }
      } catch (googleError) {
        console.error('Google AI generation failed, falling back to OpenRouter:', googleError)
      }
    }

    // Fallback: OpenRouter
    const openRouterKey = customOpenRouterKey || process.env.OPENROUTER_API_KEY
    if (openRouterKey) {
      const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${openRouterKey}`,
          'HTTP-Referer': process.env.NEXT_PUBLIC_SITE_URL || 'http://localhost:3000',
          'X-Title': 'Portfolio AI Integration',
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: 'openai/gpt-4o-mini',
          messages: [{ role: 'user', content: prompt }]
        })
      })

      if (!response.ok) {
        throw new Error('OpenRouter API request failed')
      }

      const data = await response.json()
      if (data.choices?.[0]?.message) {
        return NextResponse.json({ text: data.choices[0].message.content })
      }
    }

    throw new Error('All AI providers failed or missing API keys.')
  } catch (error) {
    console.error('API Generate Error:', error)
    return NextResponse.json({ error: 'Failed to generate content. Please try again.' }, { status: 500 })
  }
}
