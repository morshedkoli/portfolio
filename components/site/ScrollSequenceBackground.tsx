'use client'

import { useEffect, useRef } from 'react'
import manifest from '@/public/sequence/manifest.json'

/**
 * Full-bleed portrait clip that starts as the hero image and becomes the
 * scroll-scrubbed background.
 *
 * A fixed canvas draws one frame of a pre-rendered WebP sequence. It runs in
 * two phases:
 *
 *   1. Hero — while the first viewport is on screen the clip is full-screen,
 *      bright and near its native colour, and it answers to the pointer
 *      (parallax push plus a small frame nudge), so the top of the page reads
 *      as a living hero image rather than wallpaper.
 *   2. Background — as the hero scrolls away the clip desaturates, dims and
 *      takes on its vignette, and scroll depth alone drives the frame.
 *
 * The phase is published as CSS custom properties so the scrims and filters
 * live in the stylesheet instead of being hardcoded here.
 *
 * Regenerate the frames with `node scripts/build-scroll-frames.mjs`.
 */

/** Below this viewport width we load the small tier — a third of the bytes. */
const SM_BREAKPOINT = 768

/** How far the push-in goes at the midpoint of the page. 0.18 = 118% of cover size. */
const ZOOM_AMOUNT = 0.18

/** Lerp factor from raw scroll position toward the rendered frame. Lower = more glide. */
const SMOOTHING = 0.14

/** Lerp factor for the pointer. Slower than scroll so the parallax trails the cursor. */
const POINTER_SMOOTHING = 0.075

/**
 * Spare scale held back at every zoom level so the pointer parallax has room to
 * slide without exposing the canvas edge. Also the cap on the slide itself.
 */
const PARALLAX_HEADROOM = 0.07

/** Vertical parallax is deliberately shallower than horizontal — it reads calmer. */
const PARALLAX_Y_RATIO = 0.55

/** Frames the pointer can nudge the clip by during the hero phase. */
const PARALLAX_FRAMES = 5

/**
 * The source frames are a tight portrait — the subject fills everything right
 * of about 20% of the frame width — so a full-bleed hero would put the copy on
 * the face no matter where the copy sits. The two layouts keep them apart:
 *
 *   wide   — the clip takes a right-hand panel and the copy sits beside it on
 *            its own ground. The panel grows to full-bleed as you scroll.
 *   narrow — there is no room beside it, so the clip takes the whole first
 *            screen and the copy starts on the second. The hero screen scrolls
 *            away with the page, revealing the background treatment beneath.
 *
 * SPLIT_BREAKPOINT matches the CSS that lays the copy out against this.
 */
const HERO_PANEL_WIDE = 0.56
const SPLIT_BREAKPOINT = 900

/** Feather on the panel's inner edge, as a fraction of the panel's own size. */
const PANEL_FEATHER = 0.18

/** The ground the panel sits on. Matches `--section-ground`'s base colour. */
const GROUND = '#0b0b0c'

/**
 * Viewports of scrolling over which hero look → background look.
 *
 * Wide is kept well under 1 so the clip is fully dimmed by the time the section
 * after the hero is on screen — that section's translucent ground is tuned for
 * the dimmed clip, not the bright one. Narrow has to be a full viewport: that
 * is exactly how far the hero screen travels before it is gone, and the fade
 * has to still be running while any of it is visible.
 */
const HERO_FADE_WIDE = 0.6
const HERO_FADE_NARROW = 1

/** Backgrounds don't need retina; capping DPR roughly halves the fill cost. */
const MAX_DPR = 1.5

/** Parallel image requests. Enough to saturate HTTP/2 without starving the page. */
const CONCURRENCY = 6

const { count: FRAME_COUNT } = manifest

/** The clip plays through exactly once: top of page = frame 0, bottom = last frame. */
const LAST_FRAME = FRAME_COUNT - 1

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max)
}

function frameSrc(tier: string, index: number): string {
  return `/sequence/${tier}/${String(index).padStart(4, '0')}.webp`
}

/** Smoothstep — takes the linear hero phase off its hard edges at both ends. */
function ease(t: number): number {
  return t * t * (3 - 2 * t)
}

export function ScrollSequenceBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) return

    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const tier = window.innerWidth < SM_BREAKPOINT ? 'sm' : 'lg'

    const frames: (HTMLImageElement | undefined)[] = new Array(FRAME_COUNT)
    let drawnIndex = -1
    let drawnZoom = -1
    let drawnDx = Number.NaN
    let drawnDy = Number.NaN
    let drawnEdge = Number.NaN
    // Which way the hero splits. Re-read on resize, not per frame.
    let isWide = window.innerWidth >= SPLIT_BREAKPOINT
    let position = 0
    let target = 0
    // Pointer offsets in -1..1, smoothed toward the raw target each frame.
    let pointerX = 0
    let pointerY = 0
    let pointerTargetX = 0
    let pointerTargetY = 0
    // 0 while the hero fills the viewport, 1 once it has scrolled away.
    let heroPhase = 0
    let publishedPhase = -1
    let rafId = 0
    let disposed = false

    // ── Sizing ──────────────────────────────────────────────────────
    function resize() {
      if (!canvas) return
      isWide = window.innerWidth >= SPLIT_BREAKPOINT
      const dpr = Math.min(window.devicePixelRatio || 1, MAX_DPR)
      canvas.width = Math.round(window.innerWidth * dpr)
      canvas.height = Math.round(window.innerHeight * dpr)
      drawnIndex = -1
      drawnZoom = -1
      render()
    }

    // ── Drawing ─────────────────────────────────────────────────────
    /** Nearest already-loaded frame, so early scrolling never shows a blank canvas. */
    function nearestLoaded(index: number): number {
      // Search outward without wrapping — the clip is a single pass, so the
      // last frame is not a sensible stand-in for the first.
      for (let offset = 0; offset < FRAME_COUNT; offset++) {
        const back = index - offset
        if (back >= 0 && frames[back]) return back
        const forward = index + offset
        if (forward <= LAST_FRAME && frames[forward]) return forward
      }
      return -1
    }

    /** One cosine breath over the page: 1.0 at either end, peaking in the middle. */
    function zoomAt(pos: number): number {
      const progress = pos / LAST_FRAME
      return 1 + (ZOOM_AMOUNT * (1 - Math.cos(progress * Math.PI * 2))) / 2
    }

    /**
     * Hands the current phase to CSS, on the document element so the page shell
     * can read it too — the section grounds lean darker while the clip is still
     * at hero brightness. Quantised to 1% steps so the filter and scrim
     * opacities are not invalidated on every single animation frame.
     */
    function publishPhase() {
      const eased = ease(heroPhase)
      const step = Math.round(eased * 100) / 100
      if (step === publishedPhase) return
      publishedPhase = step
      const style = document.documentElement.style
      style.setProperty('--seq-phase', String(step))
      style.setProperty('--seq-hero', String(1 - step))
    }

    /** Hands the phase back to the stylesheet defaults when this unmounts. */
    function clearPhase() {
      const style = document.documentElement.style
      style.removeProperty('--seq-phase')
      style.removeProperty('--seq-hero')
    }

    /**
     * Paints the ground back over the edge of a hero surface that faces the
     * copy, so it dissolves instead of ending on a hard seam. Tracks the moving
     * edge exactly, which a DOM overlay could not.
     */
    function featherEdge(x: number, y: number, w: number, h: number, strength: number) {
      if (!ctx) return
      // The wide panel faces the copy on its left; the narrow hero screen has
      // the copy below it, so its bottom edge is the one to soften.
      const span = (isWide ? w : h) * PANEL_FEATHER
      const gradient = isWide
        ? ctx.createLinearGradient(x, 0, x + span, 0)
        : ctx.createLinearGradient(0, y + h, 0, y + h - span)
      gradient.addColorStop(0, `rgba(11, 11, 12, ${strength})`)
      gradient.addColorStop(1, 'rgba(11, 11, 12, 0)')
      ctx.fillStyle = gradient
      ctx.fillRect(x, y, w, h)
    }

    /** Cover-fits the frame into a rect and draws it, clipped to that rect. */
    function drawInto(
      image: HTMLImageElement,
      x: number,
      y: number,
      w: number,
      h: number,
      zoom: number,
      anchor: number,
      dx: number,
      dy: number,
    ) {
      if (!ctx) return
      const scale =
        Math.max(w / image.naturalWidth, h / image.naturalHeight) * zoom * (1 + PARALLAX_HEADROOM)
      const iw = image.naturalWidth * scale
      const ih = image.naturalHeight * scale
      ctx.drawImage(image, x + (w - iw) / 2 + dx, y + (h - ih) * anchor + dy, iw, ih)
    }

    function render() {
      if (!canvas || !ctx) return

      // The pointer only steers during the hero phase; past it, scroll is the
      // only input and the clip settles back to dead centre.
      const phase = ease(heroPhase)
      const heroWeight = 1 - phase
      const shown = clamp(position + pointerX * PARALLAX_FRAMES * heroWeight, 0, LAST_FRAME)

      const wanted = clamp(Math.round(shown), 0, LAST_FRAME)
      const index = nearestLoaded(wanted)
      const image = index === -1 ? undefined : frames[index]
      if (!image) return

      const zoom = zoomAt(shown)
      const { width: cw, height: ch } = canvas
      const dpr = ch / window.innerHeight

      // On narrow viewports the hero is a whole screen that scrolls away with
      // the page; on wide ones it is a panel that grows into the viewport.
      const heroTop = isWide ? 0 : -window.scrollY * dpr
      const grown = HERO_PANEL_WIDE + (1 - HERO_PANEL_WIDE) * phase
      const pw = isWide ? cw * grown : cw
      const px = isWide ? cw - pw : 0
      // Whichever edge is moving, in device pixels, so one epsilon covers both.
      const edge = isWide ? px : heroTop

      // Parallax offsets, sized against the drawn frame rather than the rect —
      // the headroom is a property of the scale, so this holds for either.
      const slack = PARALLAX_HEADROOM / (1 + PARALLAX_HEADROOM)
      const dx = -pointerX * heroWeight * (cw * slack) / 2
      const dy = -pointerY * heroWeight * (ch * slack * PARALLAX_Y_RATIO) / 2

      if (
        index === drawnIndex &&
        Math.abs(zoom - drawnZoom) < 0.0015 &&
        Math.abs(dx - drawnDx) < 0.4 &&
        Math.abs(dy - drawnDy) < 0.4 &&
        Math.abs(edge - drawnEdge) < 0.4
      ) {
        return
      }

      if (isWide) {
        const fullBleed = grown > 0.999
        if (!fullBleed) {
          // The panel no longer covers the canvas, so the ground has to be
          // repainted under it every frame as the edge moves.
          ctx.fillStyle = GROUND
          ctx.fillRect(0, 0, cw, ch)
          ctx.save()
          ctx.beginPath()
          ctx.rect(px, 0, pw, ch)
          ctx.clip()
        }
        drawInto(image, px, 0, pw, ch, zoom, 0.34, dx, dy)
        if (!fullBleed) {
          featherEdge(px, 0, pw, ch, 1 - phase)
          ctx.restore()
        }
      } else {
        ctx.fillStyle = GROUND
        ctx.fillRect(0, 0, cw, ch)

        // Background layer: what sits under the copy on the second screen and
        // what remains once the hero screen has gone. Faded in with the phase —
        // at full strength it would show a second, offset copy of the same
        // frame right below the hero screen, which reads as a ghost.
        ctx.globalAlpha = phase
        drawInto(image, 0, 0, cw, ch, zoom, 0.34, 0, 0)
        ctx.globalAlpha = 1

        // Then the hero screen on top, offset by exactly the scroll so it
        // travels with the copy instead of sliding under it. Once it is gone
        // there is nothing left to draw.
        if (heroTop > -ch) {
          ctx.save()
          ctx.beginPath()
          ctx.rect(0, heroTop, cw, ch)
          ctx.clip()
          drawInto(image, 0, heroTop, cw, ch, zoom, 0.34, dx, dy)
          featherEdge(0, heroTop, cw, ch, 1 - phase)
          ctx.restore()
        }
      }

      drawnIndex = index
      drawnZoom = zoom
      drawnDx = dx
      drawnDy = dy
      drawnEdge = edge
    }

    // ── Scroll driving ──────────────────────────────────────────────
    function readScroll() {
      const doc = document.documentElement
      const scrollable = doc.scrollHeight - window.innerHeight
      const progress = scrollable > 0 ? window.scrollY / scrollable : 0
      target = clamp(progress, 0, 1) * LAST_FRAME
      const fade = isWide ? HERO_FADE_WIDE : HERO_FADE_NARROW
      heroPhase = clamp(window.scrollY / (window.innerHeight * fade), 0, 1)
    }

    function tick() {
      position += (target - position) * SMOOTHING
      pointerX += (pointerTargetX - pointerX) * POINTER_SMOOTHING
      pointerY += (pointerTargetY - pointerY) * POINTER_SMOOTHING
      publishPhase()
      render()

      const settled =
        Math.abs(target - position) < 0.05 &&
        Math.abs(pointerTargetX - pointerX) < 0.002 &&
        Math.abs(pointerTargetY - pointerY) < 0.002

      if (settled) {
        position = target
        pointerX = pointerTargetX
        pointerY = pointerTargetY
        render()
        rafId = 0
        return
      }
      rafId = requestAnimationFrame(tick)
    }

    function schedule() {
      if (disposed || rafId) return
      rafId = requestAnimationFrame(tick)
    }

    function onScroll() {
      readScroll()
      schedule()
    }

    function onResize() {
      resize()
      readScroll()
      schedule()
    }

    function onPointerMove(event: PointerEvent) {
      pointerTargetX = clamp((event.clientX / window.innerWidth) * 2 - 1, -1, 1)
      pointerTargetY = clamp((event.clientY / window.innerHeight) * 2 - 1, -1, 1)
      schedule()
    }

    /** Cursor left the window (or the touch ended) — glide back to centre. */
    function onPointerRelease() {
      pointerTargetX = 0
      pointerTargetY = 0
      schedule()
    }

    // ── Progressive loading ─────────────────────────────────────────
    let cursor = 0
    function loadNext() {
      if (disposed) return
      const index = cursor++
      if (index >= FRAME_COUNT) return

      const image = new Image()
      image.decoding = 'async'
      const done = () => {
        if (disposed) return
        loadNext()
      }
      image.onload = () => {
        if (disposed) return
        frames[index] = image
        // A newly arrived frame may be a better match than whatever is on screen.
        drawnIndex = -1
        render()
        loadNext()
      }
      image.onerror = done
      image.src = frameSrc(tier, index)
    }

    resize()

    if (prefersReducedMotion) {
      // One still frame, no scroll wiring, no pointer, no animation loop. The
      // background treatment is held permanently — with no transition to bring
      // it in, it is the only one every section below stays legible over. The
      // hero keeps its own scrim regardless, so it still reads.
      const style = document.documentElement.style
      style.setProperty('--seq-phase', '1')
      style.setProperty('--seq-hero', '0')
      const still = new Image()
      still.decoding = 'async'
      still.onload = () => {
        if (disposed) return
        frames[0] = still
        render()
      }
      still.src = frameSrc(tier, 0)
      window.addEventListener('resize', resize)
      return () => {
        disposed = true
        window.removeEventListener('resize', resize)
        clearPhase()
      }
    }

    readScroll()
    position = target
    publishPhase()
    for (let i = 0; i < CONCURRENCY; i++) loadNext()

    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onResize)
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('pointerup', onPointerRelease, { passive: true })
    window.addEventListener('pointercancel', onPointerRelease, { passive: true })
    document.addEventListener('pointerleave', onPointerRelease)

    return () => {
      disposed = true
      if (rafId) cancelAnimationFrame(rafId)
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerRelease)
      window.removeEventListener('pointercancel', onPointerRelease)
      document.removeEventListener('pointerleave', onPointerRelease)
      clearPhase()
    }
  }, [])

  return (
    <div className="seq-bg" aria-hidden="true">
      <canvas ref={canvasRef} className="seq-bg-canvas" />
      <div className="seq-bg-veil" />
    </div>
  )
}
