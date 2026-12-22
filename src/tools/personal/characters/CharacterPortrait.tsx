import { UserRound } from 'lucide-react'
import { useEffect, useState } from 'react'
import { cn } from '@/lib/cn'
import type { Character } from './characters'

/** An object URL for a Blob, made and let go with it. */
export function useBlobUrl(blob: Blob | undefined) {
  const [url, setUrl] = useState<string>()
  useEffect(() => {
    if (!blob) return setUrl(undefined)
    const made = URL.createObjectURL(blob)
    setUrl(made)
    return () => URL.revokeObjectURL(made)
  }, [blob])
  return url
}

/** A character's photo as a tile; initials when it has none. */
export function CharacterPortrait({
  character,
  className,
}: {
  character: Character
  className?: string
}) {
  const url = useBlobUrl(character.photo?.blob)
  return (
    <span
      className={cn(
        'dark:bg-night-950 relative block overflow-hidden bg-gradient-to-br from-pink-500/15 to-violet-500/15',
        className,
      )}
    >
      {url ? (
        <img src={url} alt="" loading="lazy" className="size-full object-cover object-top" />
      ) : (
        <UserRound
          className="absolute inset-0 m-auto size-1/3 text-purple-400/70"
          aria-hidden="true"
        />
      )}
    </span>
  )
}
