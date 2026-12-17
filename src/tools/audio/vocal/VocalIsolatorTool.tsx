import {
  AudioLines,
  Check,
  CircleAlert,
  FileArchive,
  FileAudio,
  LoaderCircle,
  Mic,
  Music,
  Sparkles,
  Square,
  TriangleAlert,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { ModelCard } from '@/components/ModelCard'
import { FileDropArea } from '@/components/tool/FileDropArea'
import { Button } from '@/components/ui/Button'
import { Segmented, type SegmentOption } from '@/components/ui/Segmented'
import { cn } from '@/lib/cn'
import { downloadBlob } from '@/lib/download'
import { formatBytes } from '@/lib/format'
import { takePendingFile } from '@/lib/pendingFile'
import { zipFiles } from '@/lib/zip'
import { useFFmpeg } from '@/wasm'
import {
  cancelDownload,
  checkModel,
  installModel,
  MODEL,
  removeModel,
  useModelState,
} from '@/wasm/separator/client'
import { type AudioFormat, formatOrder, formats } from '../convert/formats'
import { SourceCard } from '../split/SourceCard'
import { formatTime } from '../split/split'
import { acceptAttribute, useSplitSource } from '../split/useSplitSource'
import { KeyCard } from './KeyCard'
import {
  defaultSettings,
  estimateSeconds,
  type IsolatorSettings,
  MAX_SECONDS,
  resultKey,
  type StemKind,
  stemFileName,
} from './settings'
import { TrackRow } from './TrackRow'
import { BARS, playerIdOf, type Stage, useVocalIsolator } from './useVocalIsolator'

const SOURCE_PLAYER = 'vocal-source'

const formatHints: Record<AudioFormat, string> = {
  mp3: '320 kbps',
  m4a: 'AAC 256 kbps',
  wav: '16-bit, lossless',
  flac: 'Lossless, smaller',
}

const formatEta = (seconds: number) =>
  seconds >= 90
    ? `about ${Math.round(seconds / 60)} min`
    : `about ${Math.max(5, Math.round(seconds / 5) * 5)} s`

export default function VocalIsolatorTool() {
  const {
    stage: sourceStage,
    progress: sourceProgress,
    error: sourceError,
    pendingFile,
    source,
    load,
    reset,
  } = useSplitSource({ playerId: SOURCE_PLAYER, bars: BARS })
  const isolator = useVocalIsolator(source)
  const model = useModelState()
  const { status: engineStatus, load: warmUp } = useFFmpeg()
  const [settings, setSettings] = useState<IsolatorSettings>(defaultSettings)
  const [format, setFormat] = useState<AudioFormat>('wav')
  const [zipping, setZipping] = useState(false)
  const set = <K extends keyof IsolatorSettings>(key: K, value: IsolatorSettings[K]) =>
    setSettings((s) => ({ ...s, [key]: value }))

  useEffect(() => {
    warmUp().catch(() => undefined)
    void checkModel()
    const file = takePendingFile()
    if (file) load(file)
  }, [warmUp, load])

  const running = ['preparing', 'model', 'separating', 'analyzing'].includes(isolator.stage)
  const pick = useCallback((files: File[]) => files[0] && load(files[0]), [load])

  const mono =
    source?.probe.audio?.channels === 'mono' || source?.probe.audio?.channels === '1 channels'
  const tooLong = !!source && source.duration > MAX_SECONDS
  const fastBlocked = settings.engine === 'fast' && mono
  const backend = model.status === 'ready' ? model.backend : 'wasm'
  const estimate = source ? estimateSeconds(source.duration, settings, backend) : 0
  const result = isolator.result
  const stale = !!result && result.settingsKey !== resultKey(settings)
  const needsDownload =
    settings.engine === 'ai' && (model.status === 'absent' || model.status === 'error')

  async function download(stem: StemKind) {
    if (!source) return
    const blob = await isolator.exportStem(stem, format)
    if (blob) downloadBlob(blob, stemFileName(source.file.name, stem, format))
  }

  async function downloadAll() {
    if (!source) return
    setZipping(true)
    try {
      const stems: StemKind[] = ['vocals', 'music']
      const files = []
      for (const stem of stems) {
        const blob = await isolator.exportStem(stem, format)
        if (blob) files.push({ name: stemFileName(source.file.name, stem, format), blob })
      }
      const base = source.file.name.replace(/\.[^.]+$/, '')
      downloadBlob(await zipFiles(files), `${base} (Stems).zip`)
    } finally {
      setZipping(false)
    }
  }

  if (!pendingFile) {
    return (
      <div className="space-y-4">
        <FileDropArea
          onFiles={pick}
          accept={acceptAttribute}
          multiple={false}
          title="Drop a song or video"
          subtitle={
            <>
              MP3, M4A, WAV, FLAC, or a video (MP4, MOV, WebM…).
              <br />
              We split it into a vocal track and a music track, right on your device.
            </>
          }
        />
        <p className="text-center text-xs text-zinc-500 dark:text-zinc-400">
          {engineStatus === 'error'
            ? 'The audio engine failed to load. Check your connection.'
            : 'Runs on this device. Nothing is uploaded.'}
        </p>
      </div>
    )
  }

  const engineOptions: SegmentOption<IsolatorSettings['engine']>[] = [
    { value: 'ai', label: 'AI', hint: 'Best quality' },
    { value: 'fast', label: 'Fast', hint: 'Instant, no download' },
  ]

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
      <div className="space-y-6">
        <SourceCard
          stage={sourceStage}
          progress={sourceProgress}
          file={pendingFile}
          source={source}
          onReplace={() => {
            const input = document.createElement('input')
            input.type = 'file'
            input.accept = acceptAttribute
            input.onchange = () => pick([...(input.files ?? [])])
            input.click()
          }}
          onDropFiles={pick}
          dropDisabled={running}
        />

        {sourceStage === 'error' && (
          <div
            role="alert"
            className="flex flex-wrap items-center gap-3 rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300"
          >
            <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
            <p className="flex-1">{sourceError}</p>
            <Button size="sm" onClick={reset}>
              Choose another file
            </Button>
          </div>
        )}

        {source && (
          <TrackRow
            playerId={SOURCE_PLAYER}
            title="Original"
            subtitle={
              <>
                <span>{formatTime(source.duration, { ms: false })}</span>
                <span>· the full mix</span>
              </>
            }
            icon={FileAudio}
            gradient="from-zinc-500 to-zinc-700"
            url={source.url}
            peaks={source.peaks}
            duration={source.duration}
          />
        )}

        {running && source && (
          <ProgressCard
            stage={isolator.stage}
            progress={isolator.progress}
            startedAt={isolator.startedAt}
            engine={settings.engine}
            detectKey={settings.detectKey}
            onStop={isolator.stop}
          />
        )}

        {isolator.stage === 'error' && (
          <div
            role="alert"
            className="flex items-center gap-3 rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm text-red-700 dark:text-red-300"
          >
            <CircleAlert className="size-4 shrink-0" aria-hidden="true" />
            <p>{isolator.error}</p>
          </div>
        )}

        {result && source && (
          <section aria-label="Stems" className="space-y-3">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-xl font-bold tracking-tight">Your stems</h2>
              <p className="text-sm text-zinc-500 dark:text-zinc-400">
                Separated in{' '}
                {result.seconds < 1 ? 'under a second' : formatTime(result.seconds, { ms: false })}
                {stale && (
                  <span className="text-amber-600 dark:text-amber-300"> · settings changed</span>
                )}
              </p>
            </div>
            {(['vocals', 'music'] as const).map((stem) => (
              <TrackRow
                key={stem}
                playerId={playerIdOf(stem)}
                title={stem === 'vocals' ? 'Vocals' : 'Music'}
                subtitle={
                  <>
                    <span>{formatTime(result[stem].duration, { ms: false })}</span>
                    <span>· {stem === 'vocals' ? 'voice only' : 'everything but the voice'}</span>
                  </>
                }
                icon={stem === 'vocals' ? Mic : Music}
                gradient={
                  stem === 'vocals'
                    ? 'from-fuchsia-500 to-pink-500'
                    : 'from-violet-500 to-indigo-500'
                }
                url={result[stem].url}
                peaks={result[stem].peaks}
                duration={result[stem].duration}
                onDownload={() => download(stem)}
                downloading={isolator.isExporting(stem, format)}
                downloadLabel={`Download ${stemFileName(source.file.name, stem, format)}`}
                editorName={stemFileName(source.file.name, stem, 'wav')}
              />
            ))}
          </section>
        )}

        {result?.key && <KeyCard analysis={result.key} />}
      </div>

      <aside className="space-y-4 lg:sticky lg:top-24">
        <section aria-label="Separation settings" className="glass space-y-5 rounded-3xl p-5">
          <Segmented
            label="Engine"
            size="card"
            columns={2}
            value={settings.engine}
            options={engineOptions}
            onChange={(v) => set('engine', v)}
            disabled={running}
          />

          {settings.engine === 'ai' ? (
            <>
              <ModelCard
                model={MODEL}
                state={model}
                privacy="Your audio never leaves your device."
                cachedNote="AI model saved on this device. It loads when you split."
                skipLabel="Skip, use Fast"
                onInstall={() => installModel().catch(() => undefined)}
                onCancel={cancelDownload}
                onRemove={() => void removeModel()}
                onSkip={() => set('engine', 'fast')}
              />
              <Segmented
                label="Quality"
                columns={2}
                value={settings.quality}
                options={[
                  { value: 'standard', label: 'Standard' },
                  { value: 'high', label: 'High (slower)' },
                ]}
                onChange={(v) => set('quality', v)}
                disabled={running}
              />
              <div className="space-y-2">
                <Segmented
                  label="Music track"
                  columns={2}
                  value={settings.music}
                  options={[
                    { value: 'add', label: 'Instruments' },
                    { value: 'minus', label: 'Mix − vocals' },
                  ]}
                  onChange={(v) => set('music', v)}
                  disabled={running}
                />
                <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
                  {settings.music === 'add'
                    ? 'Drums, bass and other instruments as the AI hears them: the cleanest karaoke track.'
                    : 'The original minus the vocals: keeps every sound, so Vocals + Music equals the original.'}
                </p>
              </div>
            </>
          ) : (
            <div className="space-y-4">
              <p className="rounded-2xl bg-amber-500/10 p-3 text-xs leading-relaxed text-amber-800 dark:text-amber-200">
                Fast mode takes what is in the center of a stereo mix, where lead vocals usually
                sit. Results vary a lot by song; centered bass, kick or snare can leak in.
              </p>
              <Slider
                label="Strength"
                value={settings.strength}
                min={0}
                max={100}
                display={`${settings.strength}%`}
                onChange={(v) => set('strength', v)}
                disabled={running}
              />
              <Slider
                label="Vocal band low"
                value={settings.lowCut}
                min={60}
                max={400}
                step={10}
                display={`${settings.lowCut} Hz`}
                onChange={(v) => set('lowCut', v)}
                disabled={running}
              />
              <Slider
                label="Vocal band high"
                value={settings.highCut}
                min={4000}
                max={16000}
                step={500}
                display={`${(settings.highCut / 1000).toFixed(1)} kHz`}
                onChange={(v) => set('highCut', v)}
                disabled={running}
              />
            </div>
          )}

          <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-zinc-200/70 p-3 dark:border-white/10">
            <input
              type="checkbox"
              checked={settings.detectKey}
              onChange={(e) => set('detectKey', e.target.checked)}
              disabled={running}
              className="mt-0.5 size-4 accent-purple-600"
            />
            <span className="text-sm">
              <span className="font-medium">Detect key &amp; vocal range</span>
              <span className="block text-xs text-zinc-500 dark:text-zinc-400">
                Finds the song’s key and the lowest to highest sung notes.
              </span>
            </span>
          </label>

          <div className="space-y-2 border-t border-zinc-200/70 pt-5 dark:border-white/10">
            {(fastBlocked || tooLong) && (
              <p className="flex items-start gap-2 text-xs text-amber-700 dark:text-amber-300">
                <TriangleAlert className="mt-px size-3.5 shrink-0" aria-hidden="true" />
                {tooLong
                  ? `Files up to ${MAX_SECONDS / 60} minutes are supported.`
                  : 'This file is mono: Fast mode needs stereo. Use the AI engine.'}
              </p>
            )}
            {running ? (
              <div className="flex gap-2">
                <Button variant="primary" size="lg" className="flex-1" disabled>
                  <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
                  Splitting…
                </Button>
                <Button size="lg" className="px-4" onClick={isolator.stop}>
                  <Square className="size-4 fill-current" aria-hidden="true" />
                  <span className="sr-only">Stop</span>
                </Button>
              </div>
            ) : (
              <Button
                variant="primary"
                size="lg"
                className="w-full"
                disabled={!source || fastBlocked || tooLong}
                onClick={() => isolator.run(settings)}
              >
                <Sparkles className="size-5" aria-hidden="true" />
                {needsDownload
                  ? 'Download AI & Vocal Split'
                  : result && !stale
                    ? 'Split again'
                    : 'Vocal Split'}
              </Button>
            )}
            {source && !running && (
              <p className="text-center text-xs text-zinc-500 dark:text-zinc-400">
                {needsDownload && `Downloads ${formatBytes(165_612_636)} once, then `}
                {needsDownload ? 'takes ' : 'Takes '}
                {formatEta(estimate)} on this device
                {settings.engine === 'ai' && backend === 'wasm' && ' (faster with a GPU)'}
              </p>
            )}
          </div>
        </section>

        <section aria-label="Export" className="glass space-y-4 rounded-3xl p-5">
          <Segmented
            label="Export as"
            size="card"
            columns={2}
            value={format}
            options={formatOrder.map((f) => ({
              value: f,
              label: formats[f].label,
              hint: formatHints[f],
            }))}
            onChange={setFormat}
          />
          <Button
            size="lg"
            className="w-full"
            disabled={!result || zipping}
            onClick={downloadAll}
            title={result ? undefined : 'Available after Vocal Split'}
          >
            {zipping ? (
              <LoaderCircle className="size-5 animate-spin" aria-hidden="true" />
            ) : (
              <FileArchive className="size-5" aria-hidden="true" />
            )}
            {zipping ? 'Preparing…' : 'Download both (.zip)'}
          </Button>
          <p className="text-center text-xs text-zinc-500 dark:text-zinc-400">
            Runs on this device. Nothing is uploaded.
          </p>
        </section>
      </aside>
    </div>
  )
}

function Slider({
  label,
  value,
  min,
  max,
  step = 1,
  display,
  onChange,
  disabled,
}: {
  label: string
  value: number
  min: number
  max: number
  step?: number
  display: string
  onChange: (value: number) => void
  disabled?: boolean
}) {
  return (
    <label className="block space-y-1.5">
      <span className="flex justify-between text-sm">
        <span className="font-medium">{label}</span>
        <span className="font-mono text-zinc-500 tabular-nums dark:text-zinc-400">{display}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full accent-purple-600"
      />
    </label>
  )
}

const STEPS: { stage: Stage; label: string }[] = [
  { stage: 'preparing', label: 'Preparing audio' },
  { stage: 'model', label: 'Loading AI model' },
  { stage: 'separating', label: 'Separating vocals' },
  { stage: 'analyzing', label: 'Detecting key' },
]

function ProgressCard({
  stage,
  progress,
  startedAt,
  engine,
  detectKey,
  onStop,
}: {
  stage: Stage
  progress: number
  startedAt: number
  engine: IsolatorSettings['engine']
  detectKey: boolean
  onStop: () => void
}) {
  const [, tick] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => tick((n) => n + 1), 1000)
    return () => clearInterval(timer)
  }, [])
  const steps = STEPS.filter(
    (s) => (s.stage !== 'model' || engine === 'ai') && (s.stage !== 'analyzing' || detectKey),
  )
  const current = steps.findIndex((s) => s.stage === stage)
  const elapsed = (performance.now() - startedAt) / 1000
  const remaining =
    stage === 'separating' && progress > 0.02 ? (elapsed / progress) * (1 - progress) : null

  return (
    <section
      aria-label="Progress"
      className="glass relative overflow-hidden rounded-3xl p-5 sm:p-6"
      aria-live="polite"
    >
      <div className="flex items-center gap-4">
        <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-gradient-to-br from-violet-500 via-purple-500 to-fuchsia-500 text-white shadow-lg shadow-purple-500/30">
          <AudioLines className="size-6 animate-pulse" aria-hidden="true" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="font-semibold">{steps[current]?.label ?? 'Working'}…</p>
          <p className="text-sm text-zinc-500 tabular-nums dark:text-zinc-400">
            {stage === 'separating'
              ? `${Math.round(progress * 100)}%${remaining !== null ? ` · ${formatEta(remaining)} left` : ''}`
              : stage === 'model'
                ? 'The first run downloads and installs the AI model.'
                : 'Hang tight, this runs on your device.'}
          </p>
        </div>
        <Button size="sm" onClick={onStop}>
          <Square className="size-3.5 fill-current" aria-hidden="true" />
          Stop
        </Button>
      </div>
      <div className="mt-4 h-2 overflow-hidden rounded-full bg-purple-500/15">
        {stage === 'separating' ? (
          <div
            className="h-full rounded-full bg-gradient-to-r from-violet-500 via-purple-500 to-fuchsia-500 transition-[width] duration-500"
            style={{ width: `${Math.max(2, progress * 100)}%` }}
          />
        ) : (
          <div className="animate-indeterminate h-full w-1/3 rounded-full bg-gradient-to-r from-violet-500 via-purple-500 to-fuchsia-500" />
        )}
      </div>
      <ol className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-sm">
        {steps.map((s, i) => (
          <li
            key={s.stage}
            className={cn(
              'flex items-center gap-1.5',
              i < current && 'text-emerald-600 dark:text-emerald-400',
              i === current && 'font-medium text-purple-700 dark:text-purple-200',
              i > current && 'text-zinc-400',
            )}
          >
            {i < current ? (
              <Check className="size-3.5" aria-hidden="true" />
            ) : i === current ? (
              <LoaderCircle className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <span className="size-1.5 rounded-full bg-current" aria-hidden="true" />
            )}
            {s.label}
          </li>
        ))}
      </ol>
    </section>
  )
}
