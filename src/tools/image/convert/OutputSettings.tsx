import { ChevronDown, Info } from 'lucide-react'
import { Segmented, type SegmentOption } from '@/components/ui/Segmented'
import {
  type Background,
  type ConvertOptions,
  formatOrder,
  formats,
  type ImageFormat,
  type MaxSize,
  type Quality,
} from './formats'

interface Props {
  options: ConvertOptions
  onChange: (options: ConvertOptions) => void
  disabled?: boolean
  /** How many files have transparency the chosen format cannot keep. */
  flattenCount: number
  /** How many files are animated. */
  animatedCount: number
}

const formatOptions: SegmentOption<ImageFormat>[] = formatOrder.map((id) => ({
  value: id,
  label: formats[id].label,
  hint: formats[id].hint,
}))

const qualityOptions: SegmentOption<Quality>[] = [
  { value: 'small', label: 'Small', hint: 'Smaller file' },
  { value: 'standard', label: 'Standard', hint: 'Balanced' },
  { value: 'high', label: 'High', hint: 'Near original' },
]

const jpegExtensions: SegmentOption<ConvertOptions['jpegExtension']>[] = [
  { value: 'jpg', label: '.jpg', hint: 'Most common' },
  { value: 'jpeg', label: '.jpeg', hint: 'Same format' },
]

const heicExtensions: SegmentOption<ConvertOptions['heicExtension']>[] = [
  { value: 'heic', label: '.heic', hint: 'Apple’s name' },
  { value: 'heif', label: '.heif', hint: 'Generic name' },
]

const sizes: SegmentOption<`${MaxSize}`>[] = [
  { value: 'original', label: 'Original' },
  { value: '3840', label: '3840' },
  { value: '2560', label: '2560' },
  { value: '1920', label: '1920' },
  { value: '1280', label: '1280' },
]

const backgrounds: SegmentOption<Background>[] = [
  { value: 'white', label: 'White' },
  { value: 'black', label: 'Black' },
]

const notes: Record<ImageFormat, string> = {
  jpeg: 'Best for photos. Opens in every app and on every device. No transparency.',
  png: 'Lossless: every pixel is kept, with transparency. Large for photos, ideal for screenshots and graphics.',
  webp: 'About a third smaller than JPEG at the same quality, with transparency. Opens in every current browser.',
  avif: 'The smallest files, about half the size of JPEG, with transparency. Encoding is slower; opens in current browsers.',
  heic: 'HEVC in a HEIF file, as iPhones save photos. Opens on iPhone, iPad and Mac; on Windows it needs the HEIF extension.',
  gif: 'Up to 256 colors and one transparent color. Fine for logos and simple graphics, poor for photos.',
}

export function OutputSettings({
  options,
  onChange,
  disabled,
  flattenCount,
  animatedCount,
}: Props) {
  const set = (changes: Partial<ConvertOptions>) => onChange({ ...options, ...changes })
  const info = formats[options.format]

  return (
    <div className="space-y-6">
      <Segmented
        label="Convert to"
        size="card"
        columns={3}
        value={options.format}
        options={formatOptions}
        onChange={(format) => set({ format })}
        disabled={disabled}
      />

      <div className="space-y-2">
        {options.format === 'jpeg' && (
          <Segmented
            label="Extension"
            size="card"
            columns={2}
            value={options.jpegExtension}
            options={jpegExtensions}
            onChange={(jpegExtension) => set({ jpegExtension })}
            disabled={disabled}
          />
        )}
        {options.format === 'heic' && (
          <Segmented
            label="Extension"
            size="card"
            columns={2}
            value={options.heicExtension}
            options={heicExtensions}
            onChange={(heicExtension) => set({ heicExtension })}
            disabled={disabled}
          />
        )}
        {info.lossy && (
          <Segmented
            label="Quality"
            columns={3}
            value={options.quality}
            options={qualityOptions}
            onChange={(quality) => set({ quality })}
            disabled={disabled}
          />
        )}
        <p className="text-xs text-zinc-500 dark:text-zinc-400">{notes[options.format]}</p>
      </div>

      {flattenCount > 0 && (
        <p className="flex gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
          <Info className="mt-px size-4 shrink-0" aria-hidden="true" />
          {flattenCount === 1 ? 'One image has' : `${flattenCount} images have`} transparent areas.{' '}
          {info.label} cannot keep them: they are filled with {options.background}. Change the color
          in Advanced, or pick PNG, WebP or AVIF to keep them.
        </p>
      )}

      {animatedCount > 0 && (
        <p className="flex gap-2 rounded-xl border border-zinc-300/70 bg-zinc-500/5 p-3 text-xs leading-relaxed text-zinc-600 dark:border-white/10 dark:text-zinc-300">
          <Info className="mt-px size-4 shrink-0" aria-hidden="true" />
          {animatedCount === 1 ? 'One image is' : `${animatedCount} images are`} animated. Only the
          first frame is converted.
        </p>
      )}

      <details className="group rounded-xl border border-zinc-200/80 bg-white/40 dark:border-white/10 dark:bg-white/[0.02]">
        <summary className="flex cursor-pointer list-none items-center justify-between px-4 py-3 text-sm font-medium [&::-webkit-details-marker]:hidden">
          Advanced
          <ChevronDown
            className="size-4 text-zinc-400 transition-transform group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>
        <div className="space-y-5 px-4 pt-1 pb-4">
          <div className="space-y-2">
            <Segmented
              label="Max size (longest side, px)"
              columns={3}
              value={String(options.maxSize) as `${MaxSize}`}
              options={sizes}
              onChange={(value) =>
                set({ maxSize: value === 'original' ? 'original' : (Number(value) as MaxSize) })
              }
              disabled={disabled}
            />
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Never upscales: smaller images keep their size.
            </p>
          </div>
          <Segmented
            label="Background for transparency"
            columns={2}
            value={options.background}
            options={backgrounds}
            onChange={(background) => set({ background })}
            disabled={disabled || info.alpha}
          />
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            The background applies to JPEG and HEIC, which have no transparency. Metadata such as
            EXIF, camera details and GPS location is not copied; photos are turned upright first.
          </p>
        </div>
      </details>
    </div>
  )
}
