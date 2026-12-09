/**
 * The XPNS mark: a bill with a torn bottom edge, crossed by an X. Deep teal on white; inverted on dark surfaces.
 * public/favicon.svg is the same drawing; keep them in step.
 */
export function LogoMark({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className={className}>
      <rect width="32" height="32" rx="8" fill="var(--brand-ink, #0b2429)" />
      <path
        d="M9 6.5h14v18l-2.333-1.5-2.334 1.5L16 23l-2.333 1.5-2.334-1.5L9 24.5z"
        fill="var(--brand-paper, #ffffff)"
      />
      <path d="M12.6 10.6l6.8 6.8M19.4 10.6l-6.8 6.8" stroke="var(--brand-ink, #0b2429)" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ size = 28, className = "", onDark = false }: { size?: number; className?: string; onDark?: boolean }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark size={size} className={onDark ? "[--brand-ink:#ffffff] [--brand-paper:#0b2429]" : ""} />
      <span className={`text-[15px] font-semibold tracking-[0.06em] ${onDark ? "text-white" : "text-foreground"}`}>XPNS</span>
    </span>
  );
}
