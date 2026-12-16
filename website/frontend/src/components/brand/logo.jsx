import { useId } from "react";

/*
 * The XPNS mark: a typographic X of two slanted bars with flat-cut ends. The white bar passes over
 * the Celeris magenta one with a clean gap at the crossing, the way a bill passes through XPNS on its way to
 * the sheet. Ink tile, a shade lighter at the top. On dark surfaces it gains a hairline edge.
 * Same drawing (32-unit grid) as public/favicon.svg and the Android launcher icon; keep them in step.
 */
const FRONT = "8,8.5 13,8.5 24,23.5 19,23.5";
const BACK = "19,8.5 24,8.5 13,23.5 8,23.5";
export function LogoMark({ size = 28, className = "", onDark = false }) {
    const id = useId().replace(/[^a-zA-Z0-9]/g, "");
    return (<svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className={`shrink-0 ${className}`}>
      <defs>
        <linearGradient id={`${id}t`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#2a2c34"/>
          <stop offset="1" stopColor="#0c0d10"/>
        </linearGradient>
        <mask id={`${id}m`} maskUnits="userSpaceOnUse" x="0" y="0" width="32" height="32">
          <rect width="32" height="32" fill="#fff"/>
          <polygon points={FRONT} fill="#000" stroke="#000" strokeWidth="2.4" strokeLinejoin="round"/>
        </mask>
      </defs>
      <rect width="32" height="32" rx="8" fill={`url(#${id}t)`}/>
      {onDark ? <rect x="0.5" y="0.5" width="31" height="31" rx="7.5" fill="none" stroke="#ffffff" strokeOpacity="0.18"/> : null}
      <polygon points={BACK} fill="#e82088" mask={`url(#${id}m)`}/>
      <polygon points={FRONT} fill="#ffffff"/>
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
/**
 * The splash while XPNS checks who is signed in: the mark and wordmark, a thin Celeris stroke
 * sweeping beneath them, and the company line at the foot. Follows light and dark.
 */
export function LogoLoader() {
    return (<div className="flex min-h-screen flex-col items-center justify-center bg-background px-6" role="status">
      <div className="flex flex-1 flex-col items-center justify-center">
        <LogoMark size={64}/>
        <span className="mt-5 text-[22px] font-semibold leading-none tracking-[0.14em] text-foreground">XPNS</span>
        <span aria-hidden="true" className="splash-track mt-6 block h-[3px] w-28 overflow-hidden rounded-full bg-line">
          <span className="splash-run block h-full w-1/2 rounded-full"/>
        </span>
      </div>
      <p className="pb-[max(28px,env(safe-area-inset-bottom))] text-[12px] font-medium tracking-[0.04em] text-subtle">Celeris Venture Systems</p>
      <span className="sr-only">Loading XPNS</span>
    </div>);
}
