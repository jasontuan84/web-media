import { ArrowRight, ChevronLeft, ChevronRight, Pause, Play, Sparkles } from 'lucide-react'
import {
  type CSSProperties,
  type PointerEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { Link, useLocation } from 'react-router'
import { useFalConnection } from '@/ai/fal/connection'
import { cn } from '@/lib/cn'
import { getTool } from '@/tools/registry'
import { type Slide, slides } from './slides'
import { Stage } from './visuals/shared'

/** How long a slide stays before the next one comes, in seconds. */
const STAY = 8
/** A swipe shorter than this, in pixels, is a tap. */
const SWIPE = 48

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)')

function useReducedMotion(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const media = reducedMotion()
      media.addEventListener('change', onChange)
      return () => media.removeEventListener('change', onChange)
    },
    () => reducedMotion().matches,
  )
}

const order = (i: number) => ({ '--i': i }) as CSSProperties

/**
 * The home page: one slide for each thing the app does, filling the room
 * between the header and the footer. It moves on by itself, and with the
 * arrows, the dots, the arrow keys or a swipe; /#audio opens it on Audio.
 */
export function HeroSlider() {
  const { hash } = useLocation()
  const [index, setIndex] = useState(() =>
    Math.max(
      0,
      slides.findIndex((slide) => `#${slide.id}` === hash),
    ),
  )
  const [playing, setPlaying] = useState(true)
  /** The slides wait while the pointer or the keyboard focus is on the slider. */
  const [hovered, setHovered] = useState(false)
  const [focused, setFocused] = useState(false)
  const held = hovered || focused
  const still = useReducedMotion()
  const swipe = useRef<{ x: number; y: number } | null>(null)

  const go = useCallback(
    (step: number) => setIndex((i) => (i + step + slides.length) % slides.length),
    [],
  )

  // A link to /#video from elsewhere, or from the page itself, shows that slide.
  useEffect(() => {
    const found = slides.findIndex((slide) => `#${slide.id}` === hash)
    if (found >= 0) setIndex(found)
  }, [hash])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return
      // Typing, and the arrow keys inside an open menu, are not for the slider.
      const target = event.target
      if (
        target instanceof Element &&
        target.closest('input, textarea, select, [contenteditable], [role="menu"]')
      )
        return
      if (event.key === 'ArrowRight') go(1)
      else if (event.key === 'ArrowLeft') go(-1)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [go])

  function onPointerDown(event: PointerEvent) {
    if (event.pointerType === 'mouse') return
    swipe.current = { x: event.clientX, y: event.clientY }
  }

  function onPointerUp(event: PointerEvent) {
    const from = swipe.current
    swipe.current = null
    if (!from) return
    const dx = event.clientX - from.x
    const dy = event.clientY - from.y
    if (Math.abs(dx) > SWIPE && Math.abs(dx) > Math.abs(dy) * 1.5) go(dx < 0 ? 1 : -1)
  }

  const auto = playing && !still
  const current = slides[index]

  return (
    <section
      aria-roledescription="carousel"
      aria-label="What WebMedia does"
      className="relative flex h-full touch-pan-y flex-col overflow-hidden"
      onPointerEnter={(event) => event.pointerType === 'mouse' && setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      // A click leaves focus on its button: only focus from the keyboard holds the slides.
      onFocus={(event) => setFocused(event.target.matches(':focus-visible'))}
      onBlur={() => setFocused(false)}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
      onPointerCancel={() => {
        swipe.current = null
      }}
    >
      {/* Each slide tints the page in its own color. */}
      {slides.map((slide, i) => (
        <div
          key={slide.id}
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute inset-0 transition-opacity duration-1000',
            i === index ? 'opacity-100' : 'opacity-0',
          )}
        >
          <div
            className={cn(
              'absolute top-[-20%] right-[-10%] size-[70vmin] rounded-full blur-[110px]',
              slide.colors.glow,
            )}
          />
          <div
            className={cn(
              'absolute bottom-[-25%] left-[-5%] size-[55vmin] rounded-full blur-[120px]',
              slide.colors.soft,
            )}
          />
        </div>
      ))}

      <div className="relative grid min-h-0 flex-1">
        {slides.map((slide, i) => (
          <SlideView key={slide.id} slide={slide} position={i} active={i === index} />
        ))}
      </div>

      <div className="short:pb-2 relative mx-auto flex w-full max-w-7xl shrink-0 items-center justify-between gap-4 px-4 pt-2 pb-4 sm:px-6">
        <div className="flex items-center gap-1">
          {slides.map((slide, i) => (
            <button
              key={slide.id}
              type="button"
              onClick={() => setIndex(i)}
              aria-label={`Slide ${i + 1}: ${slide.name}`}
              aria-current={i === index ? 'true' : undefined}
              className="group grid h-8 place-items-center px-1"
            >
              <span
                className={cn(
                  'relative block h-2 overflow-hidden rounded-full transition-all duration-500',
                  i === index
                    ? 'w-12 bg-zinc-900/10 dark:bg-white/15'
                    : 'w-2 bg-zinc-900/20 group-hover:bg-zinc-900/40 dark:bg-white/25 dark:group-hover:bg-white/50',
                )}
              >
                {i === index && (
                  <span
                    // Running out is what moves the slider on; with no autoplay it stands full.
                    onAnimationEnd={() => go(1)}
                    className={cn(
                      'absolute inset-0 origin-left rounded-full bg-gradient-to-r',
                      slide.colors.gradient,
                    )}
                    style={
                      auto
                        ? {
                            animation: `dot-fill ${STAY}s linear both`,
                            animationPlayState: held ? 'paused' : 'running',
                          }
                        : undefined
                    }
                  />
                )}
              </span>
            </button>
          ))}
          <span
            aria-live="polite"
            className="ml-3 hidden font-mono text-xs text-zinc-500 tabular-nums sm:inline dark:text-zinc-400"
          >
            <span className="font-semibold text-zinc-900 dark:text-white">
              {String(index + 1).padStart(2, '0')}
            </span>{' '}
            / {String(slides.length).padStart(2, '0')}
            <span className="ml-3 font-sans font-medium">{current.name}</span>
          </span>
        </div>

        <div className="flex items-center gap-2">
          {!still && (
            <button
              type="button"
              onClick={() => setPlaying(!playing)}
              className="grid size-10 place-items-center rounded-full text-zinc-500 transition hover:bg-purple-500/10 hover:text-purple-700 dark:text-zinc-400 dark:hover:text-purple-200"
            >
              {playing ? (
                <Pause className="size-4" aria-hidden="true" />
              ) : (
                <Play className="size-4" aria-hidden="true" />
              )}
              <span className="sr-only">{playing ? 'Pause the slides' : 'Play the slides'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => go(-1)}
            className="glass grid size-11 place-items-center rounded-full text-zinc-700 transition hover:-translate-x-0.5 hover:text-purple-700 dark:text-zinc-200 dark:hover:text-white"
          >
            <ChevronLeft className="size-5" aria-hidden="true" />
            <span className="sr-only">Previous slide</span>
          </button>
          <button
            type="button"
            onClick={() => go(1)}
            className="glass grid size-11 place-items-center rounded-full text-zinc-700 transition hover:translate-x-0.5 hover:text-purple-700 dark:text-zinc-200 dark:hover:text-white"
          >
            <ChevronRight className="size-5" aria-hidden="true" />
            <span className="sr-only">Next slide</span>
          </button>
        </div>
      </div>
    </section>
  )
}

function SlideView({
  slide,
  position,
  active,
}: {
  slide: Slide
  position: number
  active: boolean
}) {
  const aiConnected = !!useFalConnection()
  const Icon = slide.icon
  const { Visual } = slide
  // The AI tools stay locked until fal.ai is connected: the slide then leads to Settings.
  const locked = slide.id === 'ai' && !aiConnected
  const more = locked ? [] : slide.more.map(getTool).filter((tool) => !!tool)

  return (
    // biome-ignore lint/a11y/useSemanticElements: a carousel slide is a group, not a form's fieldset
    <div
      role="group"
      aria-roledescription="slide"
      aria-label={`${position + 1} of ${slides.length}: ${slide.name}`}
      inert={!active}
      data-active={active ? '' : undefined}
      className={cn(
        'hero-slide col-start-1 row-start-1 min-h-0 transition-opacity duration-500',
        active ? 'opacity-100' : 'pointer-events-none opacity-0',
      )}
    >
      <div className="tiny:justify-center relative mx-auto flex h-full max-w-7xl flex-col gap-2 px-4 pt-4 sm:px-6 lg:flex-row lg:items-center lg:gap-10 lg:pt-0">
        {/* The slide's name, very large and very faint, behind everything. */}
        <span
          aria-hidden="true"
          className="hero-in pointer-events-none absolute -bottom-[0.36em] left-4 hidden text-[min(30vh,22vw)] leading-none font-black tracking-tighter text-zinc-900/[0.03] select-none lg:block dark:text-white/[0.03]"
          style={order(5)}
        >
          {slide.name}
        </span>

        <div
          className="hero-in tiny:hidden min-h-0 flex-1 lg:order-last lg:h-full lg:py-6"
          style={order(2)}
        >
          <Stage className="size-full">
            <Visual />
          </Stage>
        </div>

        <div className="relative shrink-0 pb-2 lg:w-[44%] lg:pb-0">
          <p
            className="hero-in flex items-center gap-3 text-sm font-semibold tracking-wide"
            style={order(0)}
          >
            <span
              className={cn(
                'grid size-9 place-items-center rounded-xl text-white shadow-lg',
                slide.colors.tile,
              )}
            >
              <Icon className="size-4.5" aria-hidden="true" />
            </span>
            <span className={slide.colors.text}>{slide.name}</span>
            <span className="h-px w-10 bg-zinc-900/15 dark:bg-white/20" />
            <span className="font-mono text-xs text-zinc-500 tabular-nums dark:text-zinc-400">
              {String(position + 1).padStart(2, '0')}
            </span>
          </p>

          <h2
            className="hero-in short:mt-3 mt-4 text-[clamp(2.1rem,min(6.2vw,9.5vh),5rem)] leading-[1.02] font-bold tracking-tight text-balance"
            style={order(1)}
          >
            {slide.title[0]}{' '}
            <span
              className={cn(
                'bg-gradient-to-r bg-clip-text text-transparent lg:block',
                slide.colors.gradient,
              )}
            >
              {slide.title[1]}
            </span>
          </h2>

          <p
            className="hero-in short:mt-3 short:text-base tiny:hidden mt-4 max-w-xl text-pretty text-zinc-600 sm:text-lg dark:text-zinc-300"
            style={order(2)}
          >
            {slide.text}
          </p>

          <ul
            className="hero-in short:hidden mt-6 hidden max-w-xl grid-cols-3 gap-5 border-t border-zinc-900/10 pt-5 sm:grid dark:border-white/10"
            style={order(3)}
          >
            {slide.points.map((point) => (
              <li key={point.title}>
                <p className="font-semibold">{point.title}</p>
                <p className="mt-0.5 text-sm text-zinc-500 dark:text-zinc-400">{point.text}</p>
              </li>
            ))}
          </ul>

          <div
            className="hero-in short:mt-4 mt-6 flex flex-wrap items-center gap-x-2 gap-y-3"
            style={order(4)}
          >
            <Link
              to={locked ? '/settings#ai' : `/tools/${slide.primary.slug}`}
              className="btn-glow group mr-2 inline-flex h-12 items-center gap-2 rounded-2xl px-6 font-semibold"
            >
              {locked && <Sparkles className="size-4" aria-hidden="true" />}
              {locked ? 'Connect fal.ai' : slide.primary.label}
              <ArrowRight
                className="size-4 transition-transform group-hover:translate-x-1"
                aria-hidden="true"
              />
            </Link>
            {more.map((tool) => {
              const ToolIcon = tool.icon
              return (
                <Link
                  key={tool.slug}
                  to={`/tools/${tool.slug}`}
                  className="glass inline-flex h-10 items-center gap-2 rounded-full px-4 text-sm font-medium text-zinc-700 transition hover:-translate-y-0.5 hover:text-purple-700 dark:text-zinc-200 dark:hover:text-white"
                >
                  <ToolIcon className={cn('size-4', slide.colors.text)} aria-hidden="true" />
                  {tool.name}
                </Link>
              )
            })}
            {locked && (
              <span className="text-sm text-zinc-500 dark:text-zinc-400">
                Add your key in Settings to unlock the AI tools.
              </span>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
