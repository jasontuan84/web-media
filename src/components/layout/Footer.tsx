export function Footer() {
  return (
    <footer className="border-t border-zinc-200 dark:border-zinc-800">
      <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 py-8 text-sm text-zinc-500 sm:flex-row sm:px-6">
        <p>© {new Date().getFullYear()} WebMedia</p>
        <p>Processing runs locally in your browser with WebAssembly. Nothing is uploaded.</p>
      </div>
    </footer>
  )
}
