/**
 * The XPNS mark: a bill with a torn bottom edge, crossed by an X. Ink green on paper.
 * public/favicon.svg is the same drawing; keep them in step.
 */
export function LogoMark({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" className={className}>
      <rect width="32" height="32" rx="8" fill="var(--brand-ink, #12312b)" />
      <path
        d="M9 6.5h14v18l-2.333-1.5-2.334 1.5L16 23l-2.333 1.5-2.334-1.5L9 24.5z"
        fill="var(--brand-paper, #f4efe4)"
      />
      <path d="M12.6 10.6l6.8 6.8M19.4 10.6l-6.8 6.8" stroke="var(--brand-ink, #12312b)" strokeWidth="2.4" strokeLinecap="round" />
    </svg>
  );
}

export function Logo({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark size={size} />
      <span className="text-[17px] font-semibold tracking-[0.14em] text-foreground">XPNS</span>
    </span>
  );
}
