# Industry-grade hardening pass — design

## Context

Portfolio app (Next.js 16, TS, MongoDB via Prisma, ~130 `.ts`/`.tsx` files, ~22k LOC). Already fully TypeScript. Proactive hardening pass, not a bug-driven fix. UI/markup must stay as-is unless a real bug forces a tiny visual side effect (ask first in that case).

## Goal

Bring the codebase to industry-grade quality across three axes: security, code quality/architecture, performance. Done in reviewable phases rather than one giant diff.

## Phases (in order, each independently committed/reviewable)

1. **`lib/` core** — prisma client, `lib/auth/*`, `lib/rate-limit.ts`, `lib/validations/*`, `lib/cache.ts`, `lib/data/portfolio.ts`, `lib/admin/*`, `lib/utils/*`, `lib/actions/*`, `lib/github/*`. Foundation everything else depends on.
2. **`app/api/*` routes** — auth/authorization checks, zod input validation, rate limiting, consistent error handling, no sensitive data leakage in responses.
3. **`app/admin/*`** — access control, form/action correctness, type safety.
4. **`app/*` public pages + `components/*`** — quality/type-safety pass only; no visual changes.
5. **Performance** — woven into each phase above (caching, query batching, bundle size) rather than a separate sweep.

`lib/data/world-countries.ts` (6160 lines, static data) is out of scope — data file, not logic.

## Process per phase

- Audit first (grep/read + targeted agent review) to produce concrete findings.
- Report findings before making changes.
- Fix CRITICAL/HIGH issues; note MEDIUM/LOW and fix opportunistically.
- Run `tsc`/lint/build after each phase.
- Commit per phase with a clear message.
- Report back and confirm before moving to next phase.

## Explicitly out of scope

- Visual/UI redesign (existing recent redesign work stands).
- Rewriting `lib/data/world-countries.ts`.
- New features.
