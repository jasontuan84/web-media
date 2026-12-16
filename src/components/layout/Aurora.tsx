/** Fixed, slowly drifting purple and pink glows behind every page. */
export function Aurora() {
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div className="animate-float-a absolute -top-[20%] -left-[10%] size-[60vmax] rounded-full bg-purple-400/30 blur-[120px] dark:bg-purple-600/25" />
      <div className="animate-float-b absolute top-[10%] -right-[15%] size-[50vmax] rounded-full bg-fuchsia-300/30 blur-[120px] dark:bg-fuchsia-600/20" />
      <div className="animate-float-b absolute -bottom-[25%] left-[20%] size-[55vmax] rounded-full bg-violet-300/30 blur-[130px] [animation-delay:-8s] dark:bg-indigo-600/20" />
      {/* Fine grid that fades out towards the bottom. */}
      <div className="absolute inset-0 bg-[size:56px_56px] bg-[linear-gradient(to_right,rgb(88_28_135/0.05)_1px,transparent_1px),linear-gradient(to_bottom,rgb(88_28_135/0.05)_1px,transparent_1px)] [mask-image:linear-gradient(to_bottom,black,transparent_70%)] dark:bg-[linear-gradient(to_right,rgb(255_255_255/0.035)_1px,transparent_1px),linear-gradient(to_bottom,rgb(255_255_255/0.035)_1px,transparent_1px)]" />
    </div>
  )
}
