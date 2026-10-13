/** Wortmarke mit drei kleinen Stickies – nur Design-Tokens. */
export function Logo() {
  return (
    <span className="inline-flex items-center gap-2 text-lg font-semibold tracking-tight">
      <span className="relative inline-block size-5" aria-hidden="true">
        <span className="absolute top-0 left-0 size-3 -rotate-6 rounded-[2px] bg-sticky-yellow" />
        <span className="absolute top-1 left-2 size-3 rotate-3 rounded-[2px] bg-sticky-pink" />
        <span className="absolute top-2 left-1 size-3 -rotate-2 rounded-[2px] bg-sticky-blue" />
      </span>
      wytboard
    </span>
  );
}
