import { CircleAlert, LoaderCircle, ShieldCheck, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import {
  deleteAllProjects,
  requestPersist,
  type StorageInfo,
  storageInfo,
  useProjectsState,
} from '@/ai/projects/store'
import { Button } from '@/components/ui/Button'
import { useGallery } from '@/gallery/store'
import { formatBytes } from '@/lib/format'

/**
 * How much this site keeps in the browser, whether the browser may clear it,
 * and a way to empty it.
 */
export function StorageSettings() {
  const state = useProjectsState()
  const gallery = useGallery()
  const galleryBytes = gallery.items.reduce((sum, i) => sum + i.blob.size, 0)
  const [info, setInfo] = useState<StorageInfo | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const projectBytes = state.projects.reduce((sum, p) => sum + p.bytes, 0)

  const refresh = useCallback(() => {
    storageInfo().then(setInfo, () => setInfo({}))
  }, [])
  // Read again whenever the workflows or the Gallery change.
  useEffect(() => {
    void projectBytes
    void galleryBytes
    refresh()
  }, [projectBytes, galleryBytes, refresh])

  const share = info?.usage !== undefined && info.quota ? info.usage / info.quota : undefined

  return (
    <div className="space-y-5">
      <div>
        <div className="flex items-baseline justify-between text-sm">
          <span className="font-medium">Used by WebMedia</span>
          <span className="text-zinc-500 tabular-nums dark:text-zinc-400">
            {info?.usage !== undefined ? formatBytes(info.usage) : '–'}
            {info?.quota ? ` of ${formatBytes(info.quota)}` : ''}
          </span>
        </div>
        <div
          className="mt-2 h-2 overflow-hidden rounded-full bg-zinc-900/10 dark:bg-white/10"
          role="meter"
          aria-label="Storage used"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={share !== undefined ? Math.round(share * 100) : undefined}
        >
          <div
            className="h-full rounded-full bg-gradient-to-r from-violet-500 to-fuchsia-500"
            style={{ width: `${Math.max(share !== undefined ? share * 100 : 0, share ? 1 : 0)}%` }}
          />
        </div>
        <p className="mt-2 text-xs text-zinc-500 dark:text-zinc-400">
          {gallery.items.length} {gallery.items.length === 1 ? 'image' : 'images'} in the{' '}
          <Link to="/gallery" className="underline decoration-dotted hover:text-purple-600">
            Gallery
          </Link>{' '}
          ({formatBytes(galleryBytes)}), {state.projects.length}{' '}
          {state.projects.length === 1 ? 'saved workflow' : 'saved workflows'} (
          {formatBytes(projectBytes)} of images). The rest is the app itself and its AI models, kept
          for offline use.
        </p>
      </div>

      <div className="flex flex-col gap-3 rounded-2xl bg-zinc-900/[0.03] p-4 sm:flex-row sm:items-center dark:bg-white/[0.03]">
        <ShieldCheck
          className={
            info?.persisted ? 'size-5 shrink-0 text-emerald-500' : 'size-5 shrink-0 text-amber-500'
          }
          aria-hidden="true"
        />
        <p className="flex-1 text-sm">
          {info?.persisted
            ? 'Kept: the browser will not clear the Gallery and saved workflows when the disk runs low.'
            : 'Not protected: the browser may clear the Gallery and saved workflows when the disk runs low. Safari also clears them after 7 days without a visit, unless WebMedia is installed as an app.'}
        </p>
        {info && !info.persisted && (
          <Button
            size="sm"
            onClick={() =>
              requestPersist()
                .then((ok) => {
                  if (!ok) {
                    setError(
                      'The browser said no. Installing WebMedia as an app, or visiting it often, usually lets it keep data.',
                    )
                  }
                })
                .finally(refresh)
            }
          >
            Ask to keep
          </Button>
        )}
      </div>

      <div className="flex flex-col gap-3 border-t border-zinc-200/70 pt-5 sm:flex-row sm:items-center sm:justify-between dark:border-white/10">
        <p className="text-sm text-zinc-500 dark:text-zinc-400">
          Clearing this site’s data in the browser deletes the Gallery and saved workflows too.
          Export the workflows to keep from Image Workflow.
        </p>
        <Button
          size="sm"
          disabled={busy || !state.projects.length}
          onClick={() => {
            if (
              !window.confirm(
                `Delete all ${state.projects.length} saved workflows and their images? This can’t be undone. The Gallery is kept.`,
              )
            ) {
              return
            }
            setBusy(true)
            setError(null)
            deleteAllProjects()
              .catch((e) => setError(e instanceof Error ? e.message : String(e)))
              .finally(() => {
                setBusy(false)
                refresh()
              })
          }}
          className="shrink-0 text-red-700 dark:text-red-300"
        >
          {busy ? (
            <LoaderCircle className="size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Trash2 className="size-4" aria-hidden="true" />
          )}
          Delete all workflows
        </Button>
      </div>

      {error && (
        <p
          role="alert"
          className="flex items-start gap-2 rounded-xl bg-amber-500/10 px-3 py-2 text-xs text-amber-800 dark:text-amber-200"
        >
          <CircleAlert className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
          {error}
        </p>
      )}
    </div>
  )
}
