/**
 * The XPNS mark: an X woven from two strokes on a deep-teal tile. The cyan stroke passes under the white one,
 * the way a bill passes through XPNS on its way to the sheet. The tile is the same on light and dark surfaces;
 * on dark ones it gains a hairline edge so it doesn't sink into the background.
 * public/favicon.svg is the same drawing; keep them in step.
 */
export function LogoMark({ size = 28, className = "", onDark = false }) {
    return (<svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className={`shrink-0 ${className}`}>
      <rect width="32" height="32" rx="8" fill="#0b2429"/>
      {onDark ? <rect x="0.5" y="0.5" width="31" height="31" rx="7.5" fill="none" stroke="#ffffff" strokeOpacity="0.16"/> : null}
      <path d="M22.5 9.5 9.5 22.5" stroke="#00bfff" strokeWidth="4" strokeLinecap="round"/>
      <path d="M9.5 9.5l13 13" stroke="#0b2429" strokeWidth="7.5" strokeLinecap="round"/>
      <path d="M9.5 9.5l13 13" stroke="#ffffff" strokeWidth="4" strokeLinecap="round"/>
    </svg>);
}
/**
 * The logo as it appears everywhere in the app: the mark at 28px beside the XPNS wordmark.
 * There is one size on purpose; use `onDark` on the teal brand surface.
 */
export function Logo({ className = "", onDark = false, tagline }) {
    const word = (<span className={`text-[15px] font-semibold leading-none tracking-[0.08em] ${onDark ? "text-white" : "text-foreground"}`}>XPNS</span>);
    return (<span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark size={28} onDark={onDark}/>
      {tagline ? (<span className="flex flex-col gap-1">
          {word}
          <span className={`text-[12px] leading-none ${onDark ? "text-white/55" : "text-muted"}`}>{tagline}</span>
        </span>) : (word)}
    </span>);
}
/** The whole-screen wait while XPNS checks who is signed in: the mark alone, breathing. */
export function LogoLoader() {
    return (<div className="flex min-h-screen items-center justify-center bg-background" role="status">
      <LogoMark size={40} className="logo-breathe"/>
      <span className="sr-only">Loading XPNS</span>
    </div>);
}
