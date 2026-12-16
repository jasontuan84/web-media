import { Music2, Piano } from 'lucide-react'
import { cn } from '@/lib/cn'
import { type KeyAnalysis, noteName } from '@/lib/dsp/key'

const SCALE = { major: [0, 2, 4, 5, 7, 9, 11], minor: [0, 2, 3, 5, 7, 8, 10] }
const BLACK = new Set([1, 3, 6, 8, 10])

/** "1 octave + 7 semitones" */
function span(semitones: number) {
  const octaves = Math.floor(semitones / 12)
  const rest = semitones % 12
  const parts = []
  if (octaves) parts.push(`${octaves} octave${octaves > 1 ? 's' : ''}`)
  if (rest || !octaves) parts.push(`${rest} semitone${rest === 1 ? '' : 's'}`)
  return parts.join(' + ')
}

/** Piano strip from the C below the range to the B above it. */
function Keyboard({
  low,
  high,
  median,
  scale,
}: {
  low: number
  high: number
  median: number
  scale: Set<number>
}) {
  const first = Math.floor(low / 12) * 12
  const last = Math.floor(high / 12) * 12 + 11
  const notes = Array.from({ length: last - first + 1 }, (_, i) => first + i)
  const whites = notes.filter((n) => !BLACK.has(n % 12))
  const whiteIndex = (n: number) => whites.findIndex((w) => w > n) - 0.5
  const inRange = (n: number) => n >= low && n <= high

  return (
    <div
      className="relative h-20 select-none"
      role="img"
      aria-label={`Vocal range ${noteName(low)} to ${noteName(high)} on a piano keyboard`}
    >
      <div className="flex h-full gap-px">
        {whites.map((n) => (
          <div
            key={n}
            className={cn(
              'relative flex-1 rounded-b-md border border-zinc-300 dark:border-white/15',
              inRange(n)
                ? 'bg-gradient-to-b from-fuchsia-300 to-purple-400 dark:from-fuchsia-500/80 dark:to-purple-600/80'
                : 'bg-white dark:bg-zinc-200',
            )}
          >
            {scale.has(n % 12) && (
              <span className="absolute bottom-5 left-1/2 size-1.5 -translate-x-1/2 rounded-full bg-purple-700/60 dark:bg-purple-950/70" />
            )}
            {n === median && (
              <span className="absolute bottom-7 left-1/2 size-2.5 -translate-x-1/2 rounded-full bg-white ring-2 ring-fuchsia-600" />
            )}
            {n % 12 === 0 && (
              <span className="absolute bottom-0.5 left-1/2 -translate-x-1/2 font-mono text-[9px] text-zinc-500">
                {noteName(n)}
              </span>
            )}
          </div>
        ))}
      </div>
      {notes
        .filter((n) => BLACK.has(n % 12))
        .map((n) => (
          <div
            key={n}
            className={cn(
              'absolute top-0 h-[58%] rounded-b-sm',
              inRange(n)
                ? 'bg-gradient-to-b from-fuchsia-600 to-purple-800'
                : 'bg-zinc-800 dark:bg-zinc-900',
            )}
            style={{
              left: `calc(${((whiteIndex(n) + 0.5) / whites.length) * 100}% - ${(0.6 / whites.length) * 50}%)`,
              width: `${(0.6 / whites.length) * 100}%`,
            }}
          >
            {n === median && (
              <span className="absolute bottom-1.5 left-1/2 size-2 -translate-x-1/2 rounded-full bg-white ring-2 ring-fuchsia-400" />
            )}
          </div>
        ))}
    </div>
  )
}

export function KeyCard({ analysis }: { analysis: KeyAnalysis }) {
  const { key, alternative, confidence, range } = analysis
  const scale = new Set(SCALE[key.mode].map((i) => (key.tonic + i) % 12))
  const percent = Math.round(confidence * 100)

  return (
    <section aria-label="Key and vocal range" className="glass space-y-5 rounded-3xl p-5 sm:p-6">
      <div className="flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2 text-lg font-bold tracking-tight">
          <Music2 className="size-5 text-purple-500" aria-hidden="true" />
          Key &amp; vocal range
        </h2>
        <span className="rounded-full bg-purple-500/10 px-2.5 py-0.5 text-xs font-medium text-purple-700 dark:text-purple-200">
          Estimated
        </span>
      </div>

      <div className="grid gap-5 sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]">
        <div className="space-y-3">
          <p className="text-[11px] font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
            Key
          </p>
          <p className="text-gradient text-4xl font-bold tracking-tight">{key.name}</p>
          <div>
            <div className="h-1.5 overflow-hidden rounded-full bg-purple-500/15">
              <div
                className="h-full rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-500"
                style={{ width: `${percent}%` }}
              />
            </div>
            <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-300">
              {percent}% confident · or <span className="font-semibold">{alternative.name}</span>
            </p>
          </div>
          <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
            Keys that share the same notes (like C major and A minor) are easy to mix up. Trust your
            ears for the final call.
          </p>
        </div>

        <div className="space-y-3">
          <p className="flex items-center gap-1.5 text-[11px] font-medium tracking-wider text-zinc-500 uppercase dark:text-zinc-400">
            <Piano className="size-3.5" aria-hidden="true" />
            Vocal range
          </p>
          {range ? (
            <>
              <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                <span className="text-2xl font-bold tracking-tight">
                  {noteName(range.low)} – {noteName(range.high)}
                </span>
                <span className="text-sm text-zinc-500 dark:text-zinc-400">
                  {span(range.high - range.low)} · most sung around {noteName(range.median)}
                </span>
              </p>
              <Keyboard low={range.low} high={range.high} median={range.median} scale={scale} />
              <p className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-zinc-500 dark:text-zinc-400">
                <span className="flex items-center gap-1.5">
                  <span className="h-2.5 w-4 rounded-sm bg-gradient-to-b from-fuchsia-300 to-purple-400" />
                  Sung range
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-2.5 rounded-full bg-white ring-2 ring-fuchsia-600" />
                  Most sung note
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="size-1.5 rounded-full bg-purple-700/60" />
                  Notes of {key.name}
                </span>
              </p>
            </>
          ) : (
            <p className="rounded-2xl bg-purple-500/5 p-4 text-sm text-zinc-500 dark:text-zinc-400">
              Not enough clear singing was found to measure a vocal range.
            </p>
          )}
        </div>
      </div>
    </section>
  )
}
