import { cn } from '@/lib/cn'
import type { BodyGender, Proportions } from '../remix/body'
import { type Crop, fitFigure, MANNEQUINS } from './figure'

interface Props {
  proportions: Pick<Proportions, 'heads' | 'legShare' | 'shoulderShare'>
  gender: BodyGender
  age: number
  width: number
  height: number
  crop?: Crop
  /** Dashed lines at each head length, numbered. */
  headLines?: boolean
  className?: string
  /** Shown to screen readers; decorative when missing. */
  label?: string
}

/** The mannequin photo stretched band by band to a person's proportions, on the studio grey. */
export function Mannequin({
  proportions,
  gender,
  age,
  width,
  height,
  crop = 'full',
  headLines,
  className,
  label,
}: Props) {
  const figure = fitFigure(proportions, gender, age, { width, height }, crop)
  const { src, whiten } = MANNEQUINS[figure.photo]
  return (
    <div
      {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}
      className={cn('relative overflow-hidden', className)}
      style={{
        width,
        height,
        background: 'radial-gradient(ellipse at 50% 35%, #b4b4b4, #858585)',
      }}
    >
      {headLines &&
        figure.headLines.map((y, i) => (
          <div
            // biome-ignore lint/suspicious/noArrayIndexKey: lines are numbered by position
            key={i}
            className="absolute inset-x-0 border-t border-dashed border-white/45"
            style={{ top: y }}
          >
            <span className="absolute -top-4 left-1.5 text-[10px] font-semibold text-white tabular-nums">
              {i + 1}
            </span>
          </div>
        ))}
      {figure.bands.map((b, i) => (
        <div
          // biome-ignore lint/suspicious/noArrayIndexKey: head, torso, legs, always three
          key={i}
          className="absolute inset-x-0 bg-no-repeat"
          style={{
            top: b.clipTop,
            // A hair of overlap so the bands never show a seam.
            height: b.clipBottom - b.clipTop + 0.6,
            backgroundImage: `url(${src})`,
            backgroundSize: `${b.width}px ${b.height}px`,
            backgroundPosition: `${b.x}px ${b.y - b.clipTop}px`,
            filter: whiten,
          }}
        />
      ))}
    </div>
  )
}
