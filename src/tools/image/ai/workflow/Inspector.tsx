import {
  ClipboardCopy,
  ContactRound,
  Copy,
  FolderOpen,
  Group,
  ImageUp,
  Play,
  Square,
  Trash2,
  Ungroup,
} from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { useToolService } from '@/ai/connections'
import { openLightbox } from '@/components/ui/Lightbox'
import { Segmented } from '@/components/ui/Segmented'
import { cn } from '@/lib/cn'
import { CharacterPicker } from '@/tools/personal/characters/CharacterPicker'
import { characterFile } from '@/tools/personal/characters/characters'
import { AssetPicker } from '../assets/AssetPicker'
import { CameraConflicts, CameraPanel } from '../camera/CameraPanel'
import { sanitizeCamera } from '../camera/camera'
import { cameraPrompt } from '../camera/shot'
import { MannequinHeight } from '../fashion/MannequinHeight'
import type { Generation } from '../prompt/generations'
import { ModelSelect } from '../prompt/ModelSelect'
import { listPriceOn, type SizeId, sizes } from '../prompt/options'
import { formatPrice } from '../prompt/prices'
import { type PreparedReference, referenceAccept } from '../prompt/references'
import { SizePicker } from '../prompt/SizePicker'
import { CharacterSettings } from './CharacterSettings'
import { type Workflow, type WorkflowNode, wiresInto } from './graph'
import { groupColors } from './group'
import { generateState, useRecipePreview, wiredSize } from './NodeCard'
import { cameraIgnored, groups, nodeTypes, titleOf } from './nodes'
import { ExpressionSettings, PoseSettings } from './RefNodeSettings'
import { characterGenderFor } from './refNodes'
import { clonePoseParams, fashionParams, generateSettings, runsOf, TOOL, wiredCamera } from './run'
import { groupColor, useObjectUrl } from './ui'

interface Props {
  workflow: Workflow
  generations: Generation[]
  selection: Set<string>
  problems: Record<string, string>
  setParams: (id: string, change: Record<string, unknown>) => void
  setTitle: (id: string, title: string) => void
  onChooseImage: (node: WorkflowNode, file: File) => void
  onRun: (node: WorkflowNode) => void
  onStop: (run: Generation) => void
  onDuplicate: (ids: Set<string>) => void
  onCopy: (ids: Set<string>) => void
  onDelete: (ids: Set<string>) => void
  onSaveTemplate: (ids: Set<string>) => void
  onGroup: (ids: Set<string>) => void
  onUngroup: (id: string) => void
  onDeleteGroup: (id: string) => void
  membersOf: (group: WorkflowNode) => Set<string>
  onSelect: (ids: Set<string>) => void
}

const fieldClass =
  'w-full rounded-xl border border-zinc-200 bg-white px-3 py-2 text-sm outline-none focus:border-purple-400 focus:ring-4 focus:ring-purple-500/20 dark:border-white/10 dark:bg-night-950'

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <p className="text-xs font-medium text-zinc-600 dark:text-zinc-300">{label}</p>
      {children}
    </div>
  )
}

/** The panel at the right: the selected node's settings. */
export function Inspector(props: Props) {
  const { workflow, selection } = props
  const selected = workflow.nodes.filter((n) => selection.has(n.id))

  if (selected.length === 0)
    return (
      <div className="space-y-3 p-4 text-sm text-zinc-500 dark:text-zinc-400">
        <p className="font-semibold text-zinc-800 dark:text-zinc-100">Nothing selected</p>
        <p>
          Click a node to see its settings. Shift-click or drag a box on the background to select
          several.
        </p>
        <ul className="list-disc space-y-1 pl-5 text-xs leading-relaxed">
          <li>
            Drag from an output dot to an input dot to wire them, or click one then the other.
          </li>
          <li>Drag a wired input dot to move or remove its wire.</li>
          <li>Drag the background to select nodes; with Shift it adds to the selection.</li>
          <li>
            Drag with the middle mouse button, or scroll, to pan. Ctrl or ⌘ with the wheel zooms.
          </li>
          <li>
            ⌘/Ctrl+C copies the selected nodes, ⌘/Ctrl+X cuts them, ⌘/Ctrl+V pastes them under the
            mouse (also into another workflow), ⌘/Ctrl+D duplicates.
          </li>
          <li>Only Generate costs money: Run on it renders that one node.</li>
        </ul>
      </div>
    )

  if (selected.length > 1)
    return (
      <div className="space-y-3 p-4">
        <p className="font-semibold">{selected.length} nodes selected</p>
        <div className="flex flex-wrap gap-2">
          <ActionButton onClick={() => props.onGroup(selection)}>
            <Group className="size-3.5" aria-hidden="true" />
            Group
            <kbd className="text-[10px] text-zinc-400">⌘G</kbd>
          </ActionButton>
          <ActionButton onClick={() => props.onSaveTemplate(selection)}>
            Save as template
          </ActionButton>
          <ActionButton onClick={() => props.onCopy(selection)}>
            <ClipboardCopy className="size-3.5" aria-hidden="true" />
            Copy
            <kbd className="text-[10px] text-zinc-400">⌘C</kbd>
          </ActionButton>
          <ActionButton onClick={() => props.onDuplicate(selection)}>Duplicate</ActionButton>
          <ActionButton danger onClick={() => props.onDelete(selection)}>
            Delete
          </ActionButton>
        </div>
      </div>
    )

  return <NodeSettings {...props} node={selected[0]} />
}

function ActionButton({
  children,
  onClick,
  danger,
}: {
  children: React.ReactNode
  onClick: () => void
  danger?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-sm font-medium',
        danger
          ? 'border-rose-300/60 text-rose-600 hover:bg-rose-500/10 dark:text-rose-300'
          : 'border-zinc-200 hover:bg-purple-500/10 dark:border-white/10',
      )}
    >
      {children}
    </button>
  )
}

function NodeSettings({
  node,
  workflow,
  generations,
  problems,
  setParams,
  setTitle,
  onChooseImage,
  onRun,
  onStop,
  onDuplicate,
  onCopy,
  onDelete,
  onSaveTemplate,
  onUngroup,
  onDeleteGroup,
  membersOf,
  onSelect,
}: Props & { node: WorkflowNode }) {
  if (node.type === 'group')
    return (
      <GroupSettings
        node={node}
        setParams={setParams}
        setTitle={setTitle}
        members={membersOf(node)}
        onUngroup={onUngroup}
        onDeleteGroup={onDeleteGroup}
        onDuplicate={onDuplicate}
        onCopy={onCopy}
        onSaveTemplate={onSaveTemplate}
        onSelect={onSelect}
      />
    )
  const type = nodeTypes[node.type]
  const set = (change: Record<string, unknown>) => setParams(node.id, change)
  const ids = new Set([node.id])

  return (
    <div className="space-y-5 p-4">
      <div>
        <p
          className="mb-1 flex items-center gap-1.5 text-[11px] font-semibold tracking-wide uppercase"
          style={{ color: groupColor[type.group] }}
        >
          <span className="size-2 rounded-[3px]" style={{ background: groupColor[type.group] }} />
          {groups[type.group].label} · {type.name}
        </p>
        <input
          value={node.title ?? ''}
          placeholder={type.name}
          onChange={(event) => setTitle(node.id, event.target.value)}
          aria-label="Node name"
          maxLength={60}
          className="w-full rounded-lg bg-transparent px-1 py-0.5 text-lg font-bold outline-none focus:bg-purple-500/10"
        />
        <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
          {type.description}
        </p>
      </div>

      {problems[node.id] && (
        <p className="rounded-xl border border-rose-300/60 bg-rose-500/10 px-3 py-2 text-sm text-rose-700 dark:text-rose-200">
          {problems[node.id]}
        </p>
      )}

      <Body
        node={node}
        workflow={workflow}
        generations={generations}
        set={set}
        onChooseImage={onChooseImage}
        onRun={onRun}
        onStop={onStop}
      />

      <div className="flex flex-wrap gap-2 border-t border-zinc-200 pt-4 dark:border-white/10">
        <ActionButton onClick={() => onCopy(ids)}>
          <ClipboardCopy className="size-3.5" aria-hidden="true" />
          Copy
          <kbd className="text-[10px] text-zinc-400">⌘C</kbd>
        </ActionButton>
        <ActionButton onClick={() => onDuplicate(ids)}>
          <Copy className="size-3.5" aria-hidden="true" />
          Duplicate
        </ActionButton>
        <ActionButton onClick={() => onSaveTemplate(ids)}>Save as template</ActionButton>
        <ActionButton danger onClick={() => onDelete(ids)}>
          <Trash2 className="size-3.5" aria-hidden="true" />
          Delete
        </ActionButton>
      </div>
    </div>
  )
}

function Body({
  node,
  workflow,
  generations,
  set,
  onChooseImage,
  onRun,
  onStop,
}: {
  node: WorkflowNode
  workflow: Workflow
  generations: Generation[]
  set: (change: Record<string, unknown>) => void
  onChooseImage: (node: WorkflowNode, file: File) => void
  onRun: (node: WorkflowNode) => void
  onStop: (run: Generation) => void
}) {
  switch (node.type) {
    case 'image':
      return <ImageSettings node={node} onChooseImage={onChooseImage} />
    case 'text':
    case 'note':
      return (
        <Field label={node.type === 'note' ? 'Note' : 'Text'}>
          <textarea
            value={String(node.params.text ?? '')}
            onChange={(event) => set({ text: event.target.value })}
            rows={8}
            maxLength={4000}
            aria-label={node.type === 'note' ? 'Note' : 'Text'}
            placeholder={
              node.type === 'note'
                ? 'A note for yourself. Not used by any node.'
                : 'Prompt or details, in English works best.'
            }
            className={fieldClass}
          />
        </Field>
      )
    case 'clone-pose': {
      const { gender, heights, cm } = clonePoseParams(node)
      return (
        <div className="space-y-4">
          <Segmented
            label="Mannequin"
            value={gender}
            options={[
              { value: 'female', label: 'Female' },
              { value: 'male', label: 'Male' },
            ]}
            onChange={(next) => set({ gender: next })}
            size="pill"
            columns={2}
          />
          <MannequinHeight
            gender={gender}
            value={cm}
            onChange={(next) => set({ heights: { ...heights, [gender]: next } })}
          />
        </div>
      )
    }
    case 'fashion-extract': {
      const { mode, gender, heights, cm } = fashionParams(node)
      return (
        <div className="space-y-4">
          <Segmented
            label="Show the outfit"
            value={mode}
            options={[
              { value: 'mannequin', label: 'Mannequin' },
              { value: 'flatlay', label: 'Flat lay' },
            ]}
            onChange={(next) => set({ mode: next })}
            size="pill"
            columns={2}
          />
          {mode === 'mannequin' && (
            <Segmented
              label="Mannequin"
              value={gender}
              options={[
                { value: 'female', label: 'Female' },
                { value: 'male', label: 'Male' },
              ]}
              onChange={(next) => set({ gender: next })}
              size="pill"
              columns={2}
            />
          )}
          {mode === 'mannequin' && (
            <MannequinHeight
              gender={gender}
              value={cm}
              onChange={(next) => set({ heights: { ...heights, [gender]: next } })}
            />
          )}
        </div>
      )
    }
    case 'clone-expression':
      return (
        <div className="space-y-4">
          <Segmented
            label="Mannequin"
            value={node.params.gender as string}
            options={[
              { value: 'female', label: 'Female' },
              { value: 'male', label: 'Male' },
            ]}
            onChange={(gender) => set({ gender })}
            size="pill"
            columns={2}
          />
          <Segmented
            label="Intensity"
            value={node.params.intensity as string}
            options={[
              { value: 'softer', label: 'Softer' },
              { value: 'same', label: 'Same' },
              { value: 'stronger', label: 'Stronger' },
            ]}
            onChange={(intensity) => set({ intensity })}
            size="pill"
            columns={3}
          />
        </div>
      )
    case 'character-create':
      return (
        <div className="space-y-5">
          <CharacterSettings node={node} set={set} />
          <PreviewSettings node={node} workflow={workflow} generations={generations} self />
        </div>
      )
    case 'size':
      return (
        <SizePicker
          value={
            (node.params.size as SizeId) in sizes ? (node.params.size as SizeId) : '2k_portrait'
          }
          onChange={(size) => set({ size })}
        />
      )
    case 'camera':
      return <CameraSettingsPanel node={node} set={set} />
    case 'pose':
      return (
        <PoseSettings
          node={node}
          set={set}
          wired={wiresInto(workflow, node.id, 'image').length > 0}
          character={characterGenderFor(workflow, node)}
        />
      )
    case 'expression':
      return (
        <ExpressionSettings
          node={node}
          set={set}
          wired={wiresInto(workflow, node.id, 'image').length > 0}
          character={characterGenderFor(workflow, node)}
        />
      )
    case 'generate':
      return (
        <GenerateSettingsPanel
          node={node}
          workflow={workflow}
          generations={generations}
          set={set}
          onRun={onRun}
          onStop={onStop}
        />
      )
    case 'output':
      return (
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Every run of the Generate stays on the card, newest first, until you delete it with the
          bin beside the run. Runs made before the settings above last changed are marked older
          settings. Click an image to see it full size; tick the round button in its corner to pick
          it, from any run: the picked image goes on to the next node. A new run lets go of the
          pick, and with one image per run its image is picked for you.
        </p>
      )
    case 'preview':
      return <PreviewSettings node={node} workflow={workflow} generations={generations} />
  }
  if (nodeTypes[node.type].group === 'tool')
    return <PreviewSettings node={node} workflow={workflow} generations={generations} self />
  return null
}

function ImageSettings({
  node,
  onChooseImage,
}: {
  node: WorkflowNode
  onChooseImage: (node: WorkflowNode, file: File) => void
}) {
  const image = node.params.image as PreparedReference | undefined
  const url = useObjectUrl(image?.blob)
  const input = useRef<HTMLInputElement>(null)
  const [saved, setSaved] = useState(false)
  const [picking, setPicking] = useState(false)
  return (
    <div className="space-y-3">
      <button
        type="button"
        onClick={() =>
          url && image
            ? openLightbox([{ src: url, name: image.name, blob: image.blob }])
            : input.current?.click()
        }
        className="dark:bg-night-950 relative block aspect-[4/3] w-full overflow-hidden rounded-2xl border border-zinc-200 bg-zinc-100 dark:border-white/10"
        aria-label={image ? `View ${image.name}` : 'Choose an image'}
      >
        {url ? (
          <img src={url} alt="" className="size-full object-contain" />
        ) : (
          <span className="absolute inset-0 grid place-items-center text-sm text-zinc-500">
            <span className="text-center">
              <ImageUp className="mx-auto mb-1.5 size-6 text-purple-400" aria-hidden="true" />
              Choose or drop an image
            </span>
          </span>
        )}
      </button>
      {image && (
        <p className="text-xs text-zinc-500 tabular-nums dark:text-zinc-400">
          {image.name} · {image.width}×{image.height}
        </p>
      )}
      <input
        ref={input}
        type="file"
        accept={referenceAccept}
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0]
          if (file) onChooseImage(node, file)
          event.target.value = ''
        }}
      />
      <div className="flex flex-wrap gap-2">
        <ActionButton onClick={() => input.current?.click()}>
          <ImageUp className="size-3.5" aria-hidden="true" />
          {image ? 'Upload another' : 'Upload'}
        </ActionButton>
        <ActionButton onClick={() => setSaved(true)}>
          <FolderOpen className="size-3.5" aria-hidden="true" />
          From saved images
        </ActionButton>
        <ActionButton onClick={() => setPicking(true)}>
          <ContactRound className="size-3.5" aria-hidden="true" />
          From my characters
        </ActionButton>
      </div>
      {picking && (
        <CharacterPicker
          fills="Sets their photo as this image. Their gender, age, height and notes go in a Character Create node: Fill from a character."
          onClose={() => setPicking(false)}
          onPick={(character) => {
            const file = characterFile(character)
            if (file) onChooseImage(node, file)
          }}
        />
      )}
      <p className="text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
        Saved images are the results of every AI image tool, the photos their runs were sent with,
        and your poses and expressions. My characters are the people you keep in Personalization.
      </p>
      <AssetPicker
        open={saved}
        onClose={() => setSaved(false)}
        onPick={(file) => onChooseImage(node, file)}
      />
    </div>
  )
}

function CameraSettingsPanel({
  node,
  set,
}: {
  node: WorkflowNode
  set: (change: Record<string, unknown>) => void
}) {
  const camera = sanitizeCamera(node.params.camera)
  return (
    <CameraPanel
      camera={camera}
      onChange={(part) => set({ camera: { ...camera, ...part } })}
      words={cameraPrompt(camera)}
      note="Named for a standing adult. Character Create works it out again for its own person and uses its own framing instead of the shot size. Photo Remix, Clone Pose, Clone Expression and Fashion Extract keep their own camera and ignore this node."
    />
  )
}

function GenerateSettingsPanel({
  node,
  workflow,
  generations,
  set,
  onRun,
  onStop,
}: {
  node: WorkflowNode
  workflow: Workflow
  generations: Generation[]
  set: (change: Record<string, unknown>) => void
  onRun: (node: WorkflowNode) => void
  onStop: (run: Generation) => void
}) {
  const settings = generateSettings(node)
  const size = wiredSize(workflow, node) ?? sizes['2k_portrait']
  const gen = generateState(workflow, node, generations)
  const runs = runsOf(generations, node.id)
  const service = useToolService(TOOL)
  const on = service.service ?? 'fal'
  const total = listPriceOn(on, settings.model, size) * settings.count
  const camera = wiredCamera(workflow, node)
  const recipe = useRecipePreview(node, workflow, generations)
  const ignored = camera && recipe.tool ? cameraIgnored[recipe.tool] : undefined
  return (
    <div className="space-y-5">
      <div className="rounded-2xl border border-purple-300/50 bg-purple-500/5 p-3">
        <div className="mb-2.5 flex items-baseline justify-between gap-2">
          <p className="text-sm font-semibold">
            {gen.running ? 'Running' : gen.fresh ? 'Up to date' : 'Ready to run'}
          </p>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            ~{formatPrice(total)} at list price
          </p>
        </div>
        {gen.running && gen.run ? (
          <button
            type="button"
            onClick={() => gen.run && onStop(gen.run)}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-zinc-300 font-semibold dark:border-white/15"
          >
            <Square className="size-4" aria-hidden="true" />
            Stop
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onRun(node)}
            className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-purple-600 font-bold text-white hover:bg-purple-700"
          >
            <Play className="size-4 fill-current" aria-hidden="true" />
            {gen.fresh ? 'Run again' : `Run ${titleOf(node)}`}
          </button>
        )}
        <p className="mt-2 text-[11px] leading-relaxed text-zinc-500 dark:text-zinc-400">
          Renders this node only. Free nodes above it are worked out first; a Generate above it must
          already have a result.
        </p>
      </div>

      {ignored && (
        <p className="rounded-xl border border-amber-300/60 bg-amber-100/40 px-3 py-2 text-xs leading-relaxed text-amber-800 dark:bg-amber-300/10 dark:text-amber-200">
          The wired Camera is not used: {ignored}
        </p>
      )}
      {camera && !ignored && recipe.userText && (
        <CameraConflicts
          text={recipe.userText}
          camera={camera}
          ownFraming={recipe.tool === 'character-create'}
        />
      )}
      <ModelSelect
        value={settings.model}
        onChange={(model) => set({ model })}
        priceOf={(model) => listPriceOn(on, model, size)}
        run={service}
        note={
          wiredSize(workflow, node) ? undefined : 'Priced at 2K portrait: no Size node is wired.'
        }
      />
      <Segmented
        label="Images per run"
        value={settings.count}
        options={[1, 2, 3, 4].map((n) => ({ value: n, label: String(n) }))}
        onChange={(count) => set({ count })}
        size="pill"
        columns={4}
      />
      <Segmented
        label="Format"
        value={settings.format}
        options={[
          { value: 'png', label: 'PNG' },
          { value: 'jpeg', label: 'JPEG' },
        ]}
        onChange={(format) => set({ format })}
        size="pill"
        columns={2}
      />
      <Field label="Seed (empty for random)">
        <input
          value={settings.seed}
          inputMode="numeric"
          onChange={(event) => set({ seed: event.target.value.replace(/\D/g, '').slice(0, 10) })}
          aria-label="Seed"
          placeholder="Random"
          className={fieldClass}
        />
      </Field>
      {runs.length > 0 && (
        <p className="text-xs text-zinc-500 dark:text-zinc-400">
          {runs.length} {runs.length === 1 ? 'run' : 'runs'} saved in this project. The Output shows
          the newest.
        </p>
      )}
    </div>
  )
}

function PreviewSettings({
  node,
  workflow,
  generations,
  self,
}: {
  node: WorkflowNode
  workflow: Workflow
  generations: Generation[]
  self?: boolean
}) {
  // A tool node shows its own prompt: read through a stand-in Prompt preview wired to it.
  const stand: Workflow = useMemo(
    () =>
      self
        ? {
            nodes: [
              ...workflow.nodes,
              { id: '__preview', type: 'preview', x: 0, y: 0, params: {} },
            ],
            edges: [
              ...workflow.edges,
              {
                id: '__w',
                from: { node: node.id, port: 'recipe' },
                to: { node: '__preview', port: 'recipe' },
              },
            ],
          }
        : workflow,
    [self, workflow, node.id],
  )
  const target = self ? stand.nodes[stand.nodes.length - 1] : node
  return <PromptText node={target} workflow={stand} generations={generations} />
}

function PromptText({
  node,
  workflow,
  generations,
}: {
  node: WorkflowNode
  workflow: Workflow
  generations: Generation[]
}) {
  const [open, setOpen] = useState(true)
  const preview = useRecipePreview(node, workflow, generations)
  return (
    <div className="space-y-2">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="text-xs font-medium text-zinc-600 dark:text-zinc-300"
      >
        {open ? '▾' : '▸'} Prompt, as it will be sent
      </button>
      {open && (
        <>
          {preview.note && (
            <p className="text-xs text-zinc-500 dark:text-zinc-400">{preview.note}</p>
          )}
          {!!preview.objectTags?.length && (
            <p className="text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
              Object photos wired in: {preview.objectTags.map((t) => `@${t}`).join(', ')}. Write a
              tag in the description to say where each goes.
            </p>
          )}
          <pre
            className={cn(
              'dark:bg-night-950 max-h-80 overflow-auto rounded-xl bg-zinc-100 p-3 font-mono text-[11px] leading-relaxed whitespace-pre-wrap',
              preview.error && 'text-rose-600 dark:text-rose-300',
            )}
          >
            {preview.text}
          </pre>
        </>
      )}
    </div>
  )
}

function GroupSettings({
  node,
  setParams,
  setTitle,
  members,
  onUngroup,
  onDeleteGroup,
  onDuplicate,
  onCopy,
  onSaveTemplate,
  onSelect,
}: {
  node: WorkflowNode
  setParams: (id: string, change: Record<string, unknown>) => void
  setTitle: (id: string, title: string) => void
  members: Set<string>
  onUngroup: (id: string) => void
  onDeleteGroup: (id: string) => void
  onDuplicate: (ids: Set<string>) => void
  onCopy: (ids: Set<string>) => void
  onSaveTemplate: (ids: Set<string>) => void
  onSelect: (ids: Set<string>) => void
}) {
  const ids = new Set([node.id])
  const current = String(node.params.color ?? 'purple')
  return (
    <div className="space-y-5 p-4">
      <div>
        <p className="mb-1 text-[11px] font-semibold tracking-wide text-slate-400 uppercase">
          Group
        </p>
        <input
          value={node.title ?? ''}
          placeholder="Group"
          onChange={(event) => setTitle(node.id, event.target.value)}
          aria-label="Group name"
          maxLength={60}
          className="w-full rounded-lg bg-transparent px-1 py-0.5 text-lg font-bold outline-none focus:bg-purple-500/10"
        />
        <p className="mt-1 text-xs leading-relaxed text-zinc-500 dark:text-zinc-400">
          {members.size} {members.size === 1 ? 'node' : 'nodes'} inside. Drag the title bar to move
          them together, the corner to resize. Drag a node into the frame to add it, out to take it
          away.
        </p>
      </div>
      <div className="space-y-1.5">
        <p className="text-xs font-medium text-zinc-600 dark:text-zinc-300">Colour</p>
        <div className="flex flex-wrap gap-2">
          {Object.entries(groupColors).map(([id, c]) => (
            <button
              key={id}
              type="button"
              onClick={() => setParams(node.id, { color: id })}
              aria-label={c.label}
              aria-pressed={current === id}
              title={c.label}
              className={cn(
                'size-8 rounded-full border-2',
                current === id ? 'ring-4 ring-purple-500/30' : '',
              )}
              style={{ background: c.tint, borderColor: c.edge }}
            />
          ))}
        </div>
      </div>
      <div className="flex flex-wrap gap-2 border-t border-zinc-200 pt-4 dark:border-white/10">
        <ActionButton onClick={() => onSelect(members)}>Select nodes inside</ActionButton>
        <ActionButton onClick={() => onUngroup(node.id)}>
          <Ungroup className="size-3.5" aria-hidden="true" />
          Ungroup
        </ActionButton>
        <ActionButton onClick={() => onCopy(ids)}>
          <ClipboardCopy className="size-3.5" aria-hidden="true" />
          Copy
          <kbd className="text-[10px] text-zinc-400">⌘C</kbd>
        </ActionButton>
        <ActionButton onClick={() => onDuplicate(ids)}>
          <Copy className="size-3.5" aria-hidden="true" />
          Duplicate
        </ActionButton>
        <ActionButton onClick={() => onSaveTemplate(ids)}>Save as template</ActionButton>
        <ActionButton danger onClick={() => onDeleteGroup(node.id)}>
          <Trash2 className="size-3.5" aria-hidden="true" />
          Delete with nodes
        </ActionButton>
      </div>
    </div>
  )
}
