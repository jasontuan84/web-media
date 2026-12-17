import { cn } from '@/lib/cn'
import { type FrameMode, type FrameSettings, intervalOptions } from './keyframes'

interface Props {
  settings: FrameSettings
  onChange: (settings: FrameSettings) => void
  hideSimilar: boolean
  onHideSimilar: (on: boolean) => void
  hiddenCount: number
}

const modes: { value: FrameMode; label: string; hint: string }[] = [
  { value: 'keyframes', label: 'Keyframes', hint: 'Fastest. The frames the video is built on.' },
  {
    value: 'scene',
    label: 'Scene changes',
    hint: 'One frame per shot. Slower, reads every frame.',
  },
  { value: 'interval', label: 'Every few seconds', hint: 'Even spacing, you pick the gap.' },
]

/** How frames are picked, and whether near-duplicates are hidden. */
export function ModeCard({ settings, onChange, hideSimilar, onHideSimilar, hiddenCount }: Props) {
  return (
    <section
      aria-label="Frame options"
      className="glass flex flex-col gap-3 rounded-3xl p-4 sm:p-5"
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-base font-semibold">How to pick frames</legend>
        {modes.map((mode) => {
          const checked = settings.mode === mode.value
          return (
            <label
              key={mode.value}
              className={cn(
                'flex cursor-pointer items-start gap-3 rounded-2xl border px-3 py-2.5 transition has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-purple-500',
                checked
                  ? 'border-purple-400 bg-purple-500/10 dark:border-purple-400/60'
                  : 'border-zinc-200/80 bg-white/40 hover:border-purple-300 dark:border-white/10 dark:bg-white/[0.02] dark:hover:border-purple-400/40',
              )}
            >
              <input
                type="radio"
                name="frame-mode"
                value={mode.value}
                checked={checked}
                onChange={() => onChange({ ...settings, mode: mode.value })}
                className="mt-1 size-4 accent-purple-600"
              />
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-semibold">{mode.label}</span>
                <span className="block text-xs text-zinc-500 dark:text-zinc-400">{mode.hint}</span>
                {mode.value === 'interval' && checked && (
                  <span className="mt-2 flex flex-wrap gap-1.5">
                    {intervalOptions.map((seconds) => (
                      <button
                        key={seconds}
                        type="button"
                        aria-pressed={settings.interval === seconds}
                        onClick={() => onChange({ ...settings, interval: seconds })}
                        className={cn(
                          'h-8 min-w-11 rounded-lg px-2 text-xs font-semibold transition',
                          settings.interval === seconds
                            ? 'bg-purple-600 text-white'
                            : 'bg-zinc-900/5 text-zinc-700 hover:bg-purple-500/15 dark:bg-white/[0.06] dark:text-zinc-200',
                        )}
                      >
                        {seconds} s
                      </button>
                    ))}
                  </span>
                )}
              </span>
            </label>
          )
        })}
      </fieldset>
      <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
        <input
          type="checkbox"
          checked={hideSimilar}
          onChange={(e) => onHideSimilar(e.target.checked)}
          className="size-4 accent-purple-600"
        />
        <span>
          Hide near-duplicate frames
          {hideSimilar && hiddenCount > 0 && (
            <span className="text-zinc-500 dark:text-zinc-400"> ({hiddenCount} hidden)</span>
          )}
        </span>
      </label>
    </section>
  )
}
