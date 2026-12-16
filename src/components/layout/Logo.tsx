import { Link } from 'react-router'

export function Logo() {
  return (
    <Link to="/" className="group flex items-center gap-2.5" aria-label="WebMedia home">
      <span className="grid size-8 place-items-center rounded-lg bg-gradient-to-br from-violet-500 to-sky-500 shadow-md shadow-violet-500/20 transition-transform group-hover:scale-105">
        <svg viewBox="0 0 24 24" className="size-4.5 text-white" fill="none" aria-hidden="true">
          <path
            d="M3 12h2M7 8v8M11 5v14M15 9v6M19 11v2"
            stroke="currentColor"
            strokeWidth="2.25"
            strokeLinecap="round"
          />
        </svg>
      </span>
      <span className="text-lg font-semibold tracking-tight">
        Web<span className="text-zinc-500 dark:text-zinc-400">Media</span>
      </span>
    </Link>
  )
}
