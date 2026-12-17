import { Eraser, FlipHorizontal, ImageIcon, Layers, Shapes, Video, X } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { cn } from '@/lib/cn'
import { Section, Slider } from './controls'
import { dragged } from './dnd'
import { Diamond, type KeyControls, KeyframeBar } from './KeyframeControls'
import type { KeyTrack } from './keyframes'
import {
  type ClipMask,
  defaultMask,
  type MaskKind,
  type MaskShape,
  type MatteUse,
  type MediaMask,
  maskShapes,
  type ShapeMask,
  shapeDefaults,
} from './mask'
import type { MediaItem } from './media'

interface Props {
  mask: ClipMask | undefined
  onChange: (mask: ClipMask, live: boolean) => void
  /** Images and videos of the bin, to mask with. */
  media: MediaItem[]
  /** Name of the visual channel right above, or null when there is none. */
  channelAbove: string | null
  /** The clip is text: shapes only make sense on its box. */
  isText: boolean
  keys: KeyControls | null
}

/** Small drawings of the shapes, for the tiles. */
function ShapeIcon({ shape }: { shape: MaskShape }) {
  const common = {
    fill: 'currentColor',
    fillOpacity: 0.25,
    stroke: 'currentColor',
    strokeWidth: 1.6,
  } as const
  const body: Record<MaskShape, ReactNode> = {
    rectangle: <rect x="4" y="6" width="16" height="12" {...common} />,
    rounded: <rect x="4" y="6" width="16" height="12" rx="4" {...common} />,
    ellipse: <ellipse cx="12" cy="12" rx="8" ry="6" {...common} />,
    line: (
      <>
        <rect x="3" y="3" width="18" height="9" {...common} stroke="none" />
        <path d="M3 12h18" stroke="currentColor" strokeWidth="1.6" />
      </>
    ),
    mirror: (
      <>
        <rect x="3" y="8" width="18" height="8" {...common} stroke="none" />
        <path d="M3 8h18M3 16h18" stroke="currentColor" strokeWidth="1.6" />
      </>
    ),
    heart: (
      <path
        d="M12 19s-7-4.3-7-9.2A3.8 3.8 0 0 1 12 7.6a3.8 3.8 0 0 1 7 2.2C19 14.7 12 19 12 19z"
        {...common}
      />
    ),
    star: (
      <path d="m12 4 2.4 5 5.4.6-4 3.7 1.1 5.3L12 16l-4.9 2.6 1.1-5.3-4-3.7 5.4-.6z" {...common} />
    ),
    polygon: <path d="M12 4l7 4v8l-7 4-7-4V8z" {...common} />,
    pen: (
      <>
        <path d="M5 17C5 9 11 5 19 6" fill="none" stroke="currentColor" strokeWidth="1.6" />
        <circle cx="5" cy="17" r="1.8" fill="currentColor" />
        <circle cx="19" cy="6" r="1.8" fill="currentColor" />
        <path d="M5 17 10 10" stroke="currentColor" strokeWidth="1" strokeDasharray="1.5 1.5" />
      </>
    ),
  }
  return (
    <svg viewBox="0 0 24 24" className="size-6" aria-hidden="true">
      {body[shape]}
    </svg>
  )
}

function Choice<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: { value: T; label: string; title?: string }[]
  onChange: (v: T) => void
}) {
  return (
    <fieldset aria-label={label} className="min-w-0">
      <legend className="mb-1 text-xs text-zinc-600 dark:text-zinc-300">{label}</legend>
      <div className="flex gap-0.5 rounded-lg bg-zinc-900/5 p-0.5 dark:bg-white/5">
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={value === o.value}
            title={o.title}
            onClick={() => onChange(o.value)}
            className={cn(
              'h-7 flex-1 rounded-md px-1 text-[11px] font-semibold transition',
              value === o.value
                ? 'bg-white text-purple-700 shadow dark:bg-white/15 dark:text-purple-200'
                : 'text-zinc-500 dark:text-zinc-400',
            )}
          >
            {o.label}
          </button>
        ))}
      </div>
    </fieldset>
  )
}

function InvertSwitch({ on, onToggle }: { on: boolean; onToggle: (on: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between rounded-xl border border-zinc-200/80 px-3 py-2 text-xs font-semibold dark:border-white/10">
      <span className="flex items-center gap-2">
        <FlipHorizontal className="size-4 text-zinc-500" aria-hidden="true" />
        Invert
        <span className="font-normal text-zinc-500 dark:text-zinc-400">show what it hides</span>
      </span>
      <input
        type="checkbox"
        role="switch"
        aria-checked={on}
        checked={on}
        onChange={(e) => onToggle(e.target.checked)}
        className="peer sr-only"
      />
      <span
        aria-hidden="true"
        className="relative h-5 w-9 rounded-full bg-zinc-300 transition peer-checked:bg-purple-500 peer-focus-visible:ring-2 peer-focus-visible:ring-purple-400 after:absolute after:top-0.5 after:left-0.5 after:size-4 after:rounded-full after:bg-white after:shadow after:transition peer-checked:after:translate-x-4 dark:bg-white/15"
      />
    </label>
  )
}

const pct = (v: number) => `${Math.round(v * 100)}%`

/** The Mask tab: hide part of a clip with a shape, a picture, or the channel above. */
export function MaskPanel({ mask, onChange, media, channelAbove, isText, keys }: Props) {
  const m = mask ?? defaultMask
  const set = (patch: Partial<ClipMask>, live = false) => onChange({ ...m, ...patch }, live)
  const setShape = (patch: Partial<ShapeMask>, live = false) =>
    set({ shape: { ...m.shape, ...patch } }, live)
  const setMedia = (patch: Partial<MediaMask>, live = false) =>
    set({ media: { ...m.media, ...patch } }, live)
  const pen = m.shape.shape === 'pen'
  const points = m.shape.path?.length ?? 0
  const keyTracks: KeyTrack[] = pen
    ? ['mask.path', 'mask.feather', 'mask.expand']
    : [
        'mask.position',
        'mask.size',
        'mask.rotation',
        'mask.feather',
        ...(m.shape.shape === 'rounded' ? (['mask.roundness'] as const) : []),
        'mask.expand',
      ]
  const diamond = (track: KeyTrack, label: string) => (
    <Diamond keys={keys} track={track} label={label} />
  )

  const kinds: {
    id: MaskKind
    label: string
    icon: typeof Shapes
    enabled: boolean
    title: string
  }[] = [
    { id: 'none', label: 'None', icon: X, enabled: true, title: 'Show the whole clip' },
    { id: 'shape', label: 'Shape', icon: Shapes, enabled: true, title: 'Cut the clip to a shape' },
    {
      id: 'media',
      label: 'Image/Video',
      icon: ImageIcon,
      enabled: !isText || media.length > 0,
      title: 'Use the brightness or transparency of a picture',
    },
    {
      id: 'channel',
      label: 'Channel above',
      icon: Layers,
      enabled: channelAbove !== null,
      title: channelAbove
        ? `Show this clip only through ${channelAbove}`
        : 'Needs a picture channel right above this one',
    },
  ]

  return (
    <>
      <Section title="Mask">
        <div className="grid grid-cols-4 gap-1 rounded-xl bg-zinc-900/5 p-1 dark:bg-white/5">
          {kinds.map((k) => (
            <button
              key={k.id}
              type="button"
              aria-pressed={m.kind === k.id}
              disabled={!k.enabled}
              title={k.title}
              onClick={() => set({ kind: k.id })}
              className={cn(
                'flex flex-col items-center gap-1 rounded-lg px-0.5 py-1.5 text-[10.5px] leading-tight font-semibold transition disabled:opacity-35',
                m.kind === k.id
                  ? 'bg-white text-purple-700 shadow dark:bg-white/15 dark:text-purple-200'
                  : 'text-zinc-500 hover:text-purple-600 dark:text-zinc-400',
              )}
            >
              <k.icon className="size-4" aria-hidden="true" />
              {k.label}
            </button>
          ))}
        </div>
        {m.kind === 'none' && (
          <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
            Masks hide part of the clip: a shape you drag on the preview, the light or transparency
            of another picture, or the channel above (for video inside text).
          </p>
        )}
      </Section>

      {m.kind === 'shape' && (
        <>
          <KeyframeBar keys={keys} tracks={keyTracks} what="mask" />
          <Section title="Shape">
            <div className="grid grid-cols-3 gap-1.5">
              {maskShapes.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={m.shape.shape === s.id}
                  title={s.name}
                  onClick={() => set({ shape: shapeDefaults(s.id, m.shape) })}
                  className={cn(
                    'flex flex-col items-center gap-0.5 rounded-lg border py-1.5 text-[10px] font-semibold transition',
                    m.shape.shape === s.id
                      ? 'border-purple-500 bg-purple-500/15 text-purple-700 dark:text-purple-200'
                      : 'border-zinc-200 text-zinc-600 hover:border-purple-300 dark:border-white/10 dark:text-zinc-300',
                  )}
                >
                  <ShapeIcon shape={s.id} />
                  {s.name}
                </button>
              ))}
            </div>
            {pen ? (
              <div className="space-y-2 rounded-xl border border-fuchsia-400/40 bg-fuchsia-500/[0.06] p-2.5 text-[11px] leading-relaxed text-zinc-600 dark:text-zinc-300">
                <p className="flex items-center justify-between gap-2 font-semibold text-fuchsia-700 dark:text-fuchsia-300">
                  {points >= 3 ? `Pen outline · ${points} points` : 'Draw on the preview'}
                  {diamond('mask.path', 'outline')}
                </p>
                {points >= 3 ? (
                  <ul className="list-disc space-y-0.5 pl-4">
                    <li>Drag a point or a handle; drag inside to move it all</li>
                    <li>
                      Click a line to add a point; double click a point for a curve or a corner
                    </li>
                    <li>
                      Select a point and press Delete to remove it; Alt breaks a curve's handles
                    </li>
                  </ul>
                ) : (
                  <ul className="list-disc space-y-0.5 pl-4">
                    <li>Click to place points; drag while placing for a curve</li>
                    <li>Click the first point, or press Enter, to close the outline</li>
                    <li>Backspace removes the last point, Esc stops</li>
                  </ul>
                )}
                {points > 0 && (
                  <button
                    type="button"
                    onClick={() => setShape({ path: [] })}
                    className="flex items-center gap-1.5 font-semibold text-fuchsia-700 hover:underline dark:text-fuchsia-300"
                  >
                    <Eraser className="size-3.5" aria-hidden="true" />
                    Redraw the outline
                  </button>
                )}
              </div>
            ) : (
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                Drag the magenta outline on the preview: inside moves it, the corners size it, the
                top handle turns it, the ring softens the edge.
              </p>
            )}
          </Section>
          <Section title="Edge and size">
            <Slider
              label="Feather"
              value={m.shape.feather}
              min={0}
              max={1}
              step={0.01}
              format={pct}
              reset={0.08}
              onChange={(feather, live) => setShape({ feather }, live)}
              keyframe={diamond('mask.feather', 'feather')}
            />
            {m.shape.shape === 'rounded' && (
              <Slider
                label="Roundness"
                value={m.shape.roundness}
                min={0}
                max={1}
                step={0.01}
                format={pct}
                reset={0.2}
                onChange={(roundness, live) => setShape({ roundness }, live)}
                keyframe={diamond('mask.roundness', 'roundness')}
              />
            )}
            {(m.shape.shape === 'star' || m.shape.shape === 'polygon') && (
              <Slider
                label={m.shape.shape === 'star' ? 'Points' : 'Sides'}
                value={m.shape.points}
                min={m.shape.shape === 'star' ? 4 : 3}
                max={12}
                step={1}
                reset={m.shape.shape === 'star' ? 5 : 6}
                onChange={(points, live) => setShape({ points }, live)}
              />
            )}
            <Slider
              label="Expand"
              value={m.shape.expand}
              min={-1}
              max={1}
              step={0.01}
              format={(v) => `${v > 0 ? '+' : ''}${Math.round(v * 100)}%`}
              reset={0}
              onChange={(expand, live) => setShape({ expand }, live)}
              keyframe={diamond('mask.expand', 'expand')}
            />
            <div className={cn('grid grid-cols-2 gap-3', pen && 'hidden')}>
              {m.shape.shape !== 'line' && (
                <>
                  {m.shape.shape !== 'mirror' && (
                    <Slider
                      label="Width"
                      value={m.shape.width}
                      min={0.02}
                      max={2}
                      step={0.01}
                      format={pct}
                      reset={0.6}
                      onChange={(width, live) => setShape({ width }, live)}
                      keyframe={diamond('mask.size', 'size')}
                    />
                  )}
                  <Slider
                    label="Height"
                    value={m.shape.height}
                    min={0.02}
                    max={2}
                    step={0.01}
                    format={pct}
                    reset={m.shape.shape === 'mirror' ? 0.4 : 0.6}
                    onChange={(height, live) => setShape({ height }, live)}
                    keyframe={diamond('mask.size', 'size')}
                  />
                </>
              )}
              <Slider
                label="Rotation"
                value={m.shape.rotation}
                min={-180}
                max={180}
                step={1}
                unit="°"
                reset={0}
                onChange={(rotation, live) => setShape({ rotation }, live)}
                keyframe={diamond('mask.rotation', 'rotation')}
              />
              <div className="flex items-end gap-1">
                <button
                  type="button"
                  onClick={() => setShape({ x: 0, y: 0 })}
                  className="flex-1 rounded-lg border border-zinc-200 py-1.5 text-xs font-semibold hover:border-purple-300 dark:border-white/10"
                >
                  Center
                </button>
                <span className="pb-1">{diamond('mask.position', 'position')}</span>
              </div>
            </div>
          </Section>
          <InvertSwitch on={m.invert} onToggle={(invert) => set({ invert })} />
        </>
      )}

      {m.kind === 'media' && (
        <>
          <Section title="Mask picture">
            <MediaPicker
              media={media}
              value={m.media.mediaId}
              onPick={(item) =>
                setMedia({
                  mediaId: item.id,
                  mediaKind: item.kind === 'video' ? 'video' : 'image',
                  // A picture with transparency is most likely meant by its alpha.
                })
              }
            />
            <Choice<MatteUse>
              label="Use"
              value={m.media.use}
              onChange={(use) => setMedia({ use })}
              options={[
                { value: 'luma', label: 'Brightness', title: 'White shows, black hides' },
                { value: 'alpha', label: 'Transparency', title: 'Opaque shows, transparent hides' },
              ]}
            />
            <Choice<MediaMask['fit']>
              label="Fit"
              value={m.media.fit}
              onChange={(fit) => setMedia({ fit })}
              options={[
                { value: 'fill', label: 'Fill clip' },
                { value: 'fit', label: 'Fit inside' },
                { value: 'stretch', label: 'Stretch' },
              ]}
            />
            {m.media.mediaKind === 'video' && (
              <Choice<MediaMask['timing']>
                label="Video mask"
                value={m.media.timing}
                onChange={(timing) => setMedia({ timing })}
                options={[
                  { value: 'play', label: 'Plays with clip' },
                  { value: 'loop', label: 'Loop' },
                  { value: 'freeze', label: 'First frame' },
                ]}
              />
            )}
            {m.media.use === 'luma' && (
              <Slider
                label="Contrast"
                value={m.media.contrast}
                min={0}
                max={1}
                step={0.01}
                format={pct}
                reset={0}
                onChange={(contrast, live) => setMedia({ contrast }, live)}
              />
            )}
          </Section>
          <InvertSwitch on={m.invert} onToggle={(invert) => set({ invert })} />
        </>
      )}

      {m.kind === 'channel' && (
        <>
          <Section title="Masked by">
            <p className="flex items-center gap-2 rounded-xl bg-purple-500/10 px-3 py-2 text-sm font-semibold text-purple-700 dark:text-purple-200">
              <Layers className="size-4" aria-hidden="true" />
              {channelAbove ?? 'No channel above'}
              <span className="font-normal opacity-70">(channel above)</span>
            </p>
            <Choice<MatteUse>
              label="Use"
              value={m.channelUse}
              onChange={(channelUse) => set({ channelUse })}
              options={[
                {
                  value: 'alpha',
                  label: 'Transparency',
                  title: 'Where it has pixels, this clip shows',
                },
                {
                  value: 'luma',
                  label: 'Brightness',
                  title: 'Where it is bright, this clip shows',
                },
              ]}
            />
            <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
              The “{channelAbove}” channel now acts as a stencil and is hidden. Put text, a shape or
              a cutout there: this clip shows only through it.
            </p>
          </Section>
          <InvertSwitch on={m.invert} onToggle={(invert) => set({ invert })} />
        </>
      )}
    </>
  )
}

function MediaPicker({
  media,
  value,
  onPick,
}: {
  media: MediaItem[]
  value: string | null
  onPick: (item: MediaItem) => void
}) {
  const [over, setOver] = useState(false)
  const pictures = media.filter((m) => m.kind === 'image' || m.kind === 'video')
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: a drop target; the thumbnails below are buttons
    <div
      onDragOver={(e) => {
        const item = dragged(e)
        if (item === 'files' || item?.type !== 'media' || item.kind === 'audio') return
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        setOver(false)
        const item = dragged(e)
        if (item === 'files' || item?.type !== 'media') return
        e.preventDefault()
        const found = pictures.find((m) => m.id === item.mediaId)
        if (found) onPick(found)
      }}
      className={cn(
        'rounded-xl border-2 border-dashed p-2 transition',
        over ? 'border-purple-500 bg-purple-500/10' : 'border-zinc-200 dark:border-white/10',
      )}
    >
      {pictures.length === 0 ? (
        <p className="py-4 text-center text-xs text-zinc-500 dark:text-zinc-400">
          Add an image or video to Media first, then pick it here.
        </p>
      ) : (
        <ul className="grid max-h-40 grid-cols-4 gap-1.5 overflow-y-auto">
          {pictures.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                aria-pressed={value === m.id}
                title={m.name}
                onClick={() => onPick(m)}
                className={cn(
                  'relative block aspect-square w-full overflow-hidden rounded-lg border-2 bg-zinc-900',
                  value === m.id
                    ? 'border-purple-500'
                    : 'border-transparent hover:border-purple-300',
                )}
              >
                {m.thumb && (
                  <img src={m.thumb} alt="" className="size-full object-cover" draggable={false} />
                )}
                {m.kind === 'video' && (
                  <Video
                    className="absolute right-0.5 bottom-0.5 size-3 text-white drop-shadow"
                    aria-hidden="true"
                  />
                )}
                <span className="sr-only">{m.name}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="mt-1.5 text-center text-[11px] text-zinc-500 dark:text-zinc-400">
        Pick one, or drag it here from Media
      </p>
    </div>
  )
}
