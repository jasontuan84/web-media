import { Link } from 'react-router'

export function Logo() {
  return (
    <Link to="/" className="group flex items-center gap-2.5" aria-label="WebMedia home">
      <span className="relative grid size-9 place-items-center">
        <span className="absolute inset-0 rounded-xl bg-gradient-to-br from-violet-500 to-fuchsia-500 opacity-60 blur-md transition-opacity group-hover:opacity-100" />
        <span className="relative grid size-9 place-items-center rounded-xl bg-gradient-to-br from-violet-500 via-purple-500 to-fuchsia-500 shadow-lg transition-transform group-hover:scale-105">
          <svg viewBox="0 0 24 24" className="size-5 text-white" fill="none" aria-hidden="true">
            <path
              d="M3 12h2M7 8v8M11 5v14M15 9v6M19 11v2"
              stroke="currentColor"
              strokeWidth="2.25"
              strokeLinecap="round"
            />
          </svg>
        </span>
      </span>
      <span className="text-lg font-bold tracking-tight">
        Web<span className="text-gradient">Media</span>
      </span>
    </Link>
  )
}
