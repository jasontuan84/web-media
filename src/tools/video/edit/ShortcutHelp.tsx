import { Keyboard } from 'lucide-react'
import { type ReactNode, useEffect, useRef } from 'react'
import { Kbd } from '@/components/ui/ToolButton'

const keys: [ReactNode, string][] = [
  [<Kbd key="k">Space</Kbd>, 'Play or pause'],
  [<Kbd key="k">S</Kbd>, 'Split at the playhead'],
  [<Kbd key="k">T</Kbd>, 'Add text'],
  [<Kbd key="k">Del</Kbd>, 'Delete (Shift closes the gap)'],
  [
    <span key="k">
      <Kbd>←</Kbd>
      <Kbd>→</Kbd>
    </span>,
    'Step one frame',
  ],
  [<Kbd key="k">M</Kbd>, 'Mute the channel'],
  [<Kbd key="k">H</Kbd>, 'Hide the channel'],
  [<Kbd key="k">⌘/Ctrl Shift D</Kbd>, 'Duplicate the channel'],
  [<Kbd key="k">G</Kbd>, 'Guides and safe area'],
  [<Kbd key="k">N</Kbd>, 'Snapping on or off'],
  [<Kbd key="k">Alt</Kbd>, 'Drag without snapping'],
  [<Kbd key="k">\</Kbd>, 'Hold: color before Filter and Adjust'],
  [<Kbd key="k">Shift K</Kbd>, 'Keyframe every value of the tab'],
]

const mouse: [string, string][] = [
  ['Wheel', 'Scroll time'],
  ['Shift + wheel', 'Scroll channels'],
  ['⌘ / Ctrl + wheel', 'Zoom'],
  ['Middle drag', 'Pan'],
]

/**
 * Keyboard and mouse shortcuts of the editor behind one small button, so they
 * do not take a row of the Timeline. Closes on Escape or a click outside.
 */
export function ShortcutHelp() {
  const ref = useRef<HTMLDetailsElement>(null)

  useEffect(() => {
    const close = (e: PointerEvent) => {
      const el = ref.current
      if (el?.open && !el.contains(e.target as Node)) el.open = false
    }
    document.addEventListener('pointerdown', close)
    return () => document.removeEventListener('pointerdown', close)
  }, [])

  return (
    <details
      ref={ref}
      className="relative"
      onKeyDown={(e) => {
        if (e.key === 'Escape' && ref.current?.open) {
          ref.current.open = false
          ref.current.querySelector('summary')?.focus()
        }
      }}
    >
      <summary
        title="Shortcuts"
        className="glass grid size-8 cursor-pointer list-none place-items-center rounded-lg text-zinc-600 hover:text-purple-700 dark:text-zinc-300 dark:hover:text-purple-200 pointer-coarse:size-10 [&::-webkit-details-marker]:hidden"
      >
        <Keyboard className="size-3.5" aria-hidden="true" />
        <span className="sr-only">Shortcuts</span>
      </summary>
      <div className="absolute top-full left-0 z-50 mt-1.5 w-72 rounded-xl border border-zinc-200 bg-white p-3 text-xs shadow-2xl dark:border-white/10 dark:bg-[#140c27]">
        <dl className="grid grid-cols-[auto_1fr] items-center gap-x-3 gap-y-1.5">
          {keys.map(([k, label]) => (
            <div key={label} className="contents">
              <dt className="justify-self-end">{k}</dt>
              <dd className="text-zinc-600 dark:text-zinc-300">{label}</dd>
            </div>
          ))}
        </dl>
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 border-t border-zinc-200/70 pt-3 dark:border-white/10">
          {mouse.map(([k, label]) => (
            <div key={label} className="contents">
              <dt className="justify-self-end font-medium text-zinc-500 dark:text-zinc-400">{k}</dt>
              <dd className="text-zinc-600 dark:text-zinc-300">{label}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 border-t border-zinc-200/70 pt-2 text-[11px] text-zinc-500 dark:border-white/10 dark:text-zinc-400">
          Runs on this device: nothing is uploaded. Rendering uses WebGL and the browser's own H.264
          encoder.
        </p>
      </div>
    </details>
  )
}
