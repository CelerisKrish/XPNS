import type { ReactNode } from "react";
import { Link } from "react-router";

import { ChevronLeftIcon } from "@/components/ui/icons";

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-xl border border-line bg-surface shadow-card ${className}`}>{children}</section>;
}

/** A card's own heading row: a title on the left, an optional action on the right, a hairline below. */
export function CardHeader({ title, description, action }: { title: ReactNode; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold tracking-[-0.01em]">{title}</h2>
        {description ? <p className="mt-0.5 text-[13px] text-muted">{description}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
}: {
  title: string;
  description?: ReactNode;
  actions?: ReactNode;
  eyebrow?: ReactNode;
}) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        {eyebrow ? <p className="mb-2 text-[13px] text-muted">{eyebrow}</p> : null}
        <h1 className="text-[26px] font-semibold leading-[1.15] tracking-[-0.02em] sm:text-[28px]">{title}</h1>
        {description ? <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center px-6 py-16 text-center">
      <div aria-hidden="true" className="relative mb-5">
        <div className="torn-edge h-[68px] w-[54px] rounded-t-[5px] border border-b-0 border-line-strong/60 bg-paper px-2.5 pt-3">
          <div className="space-y-1.5">
            <span className="block h-[3px] w-full rounded bg-ink/15" />
            <span className="block h-[3px] w-4/5 rounded bg-ink/15" />
            <span className="block h-[3px] w-3/5 rounded bg-ink/15" />
            <span className="mt-3 block h-[3px] w-full rounded bg-ink/25" />
          </div>
        </div>
      </div>
      <p className="text-[15px] font-medium">{title}</p>
      {children ? <div className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted">{children}</div> : null}
      {action ? <div className="mt-6">{action}</div> : null}
    </div>
  );
}

/** The way back up, shown above a page title. */
export function BackLink({ to, children }: { to: string; children: ReactNode }) {
  return (
    <Link to={to} className="inline-flex items-center gap-1 text-muted transition-colors hover:text-foreground">
      <ChevronLeftIcon width={15} height={15} />
      {children}
    </Link>
  );
}

/**
 * One figure in a row of figures. The first figure of a page is `primary`: it sits on the brand surface,
 * every other one on white. Pass `onClick` to make it select something; `active` then marks the chosen one.
 */
export function Stat({
  label,
  value,
  detail,
  primary = false,
  active,
  onClick,
}: {
  label: string;
  value: ReactNode;
  detail?: ReactNode;
  primary?: boolean;
  active?: boolean;
  onClick?: () => void;
}) {
  const dark = active ?? primary;
  const body = (
    <>
      <span className={`block text-[12.5px] ${dark ? "text-white/60" : "text-muted"}`}>{label}</span>
      <span className="mt-2 flex flex-wrap items-baseline gap-x-2.5 gap-y-1">
        <span className="text-[22px] font-semibold leading-tight tracking-[-0.03em] sm:text-[26px]">{value}</span>
        {detail ? <span className={`text-[13px] tabular ${dark ? "text-white/55" : "text-muted"}`}>{detail}</span> : null}
      </span>
    </>
  );
  const look = `block w-full min-w-0 rounded-xl border p-4 text-left shadow-card transition-colors sm:p-5 ${
    dark ? "brand-panel border-transparent text-white" : "border-line bg-surface"
  }`;
  if (!onClick) return <div className={look}>{body}</div>;
  return (
    <button type="button" aria-pressed={active} onClick={onClick} className={`${look} ${dark ? "" : "hover:border-line-strong"}`}>
      {body}
    </button>
  );
}

export function StatRow({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div
      className={`mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none [&>:first-child:nth-last-child(odd)]:col-span-2 lg:[&>:first-child:nth-last-child(odd)]:col-span-1 ${className}`}
    >
      {children}
    </div>;
}

/** Underlined tabs along the top of a card. */
export function Tabs<T extends string>({
  value,
  onChange,
  items,
  label,
}: {
  value: T;
  onChange: (value: T) => void;
  items: { value: T; label: string; count?: number | null }[];
  label: string;
}) {
  return (
    <div className="border-b border-line px-3 pt-2 sm:px-4">
      <nav className="-mb-px flex gap-1 overflow-x-auto [scrollbar-width:none]" aria-label={label}>
        {items.map((t) => {
          const active = t.value === value;
          return (
            <button
              key={t.value}
              type="button"
              aria-pressed={active}
              onClick={() => { onChange(t.value); }}
              className={`flex shrink-0 items-center gap-2 border-b-2 px-3 pb-3 pt-2 text-[13.5px] transition-colors ${
                active ? "border-accent font-medium text-foreground" : "border-transparent text-muted hover:text-foreground"
              }`}
            >
              {t.label}
              {t.count === undefined ? null : (
                <span
                  className={`min-w-5 rounded px-1.5 py-px text-center text-[11.5px] tabular ${
                    active ? "bg-accent text-white" : "bg-sunken text-subtle"
                  }`}
                >
                  {t.count ?? "–"}
                </span>
              )}
            </button>
          );
        })}
      </nav>
    </div>
  );
}

/** Label-and-value rows, the way every detail panel in the app is laid out. */
export function Details({ children }: { children: ReactNode }) {
  return <dl className="divide-y divide-line px-5">{children}</dl>;
}

export function Detail({ label, children }: { label: string; children?: ReactNode }) {
  return (
    <div className="grid grid-cols-[minmax(0,140px)_minmax(0,1fr)] gap-4 py-3 text-sm sm:grid-cols-[170px_minmax(0,1fr)]">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 break-words">{children || <span className="text-subtle">—</span>}</dd>
    </div>
  );
}

/** A heading between cards on a page, with an optional action at the right. */
export function SectionHeading({ title, description, action }: { title: string; description?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-3 mt-10 flex flex-wrap items-end justify-between gap-3 first:mt-0">
      <div className="min-w-0">
        <h2 className="text-[16px] font-semibold tracking-[-0.012em]">{title}</h2>
        {description ? <p className="mt-0.5 text-[13px] text-muted">{description}</p> : null}
      </div>
      {action ? <div className="shrink-0 text-[13px] text-muted tabular">{action}</div> : null}
    </div>
  );
}

/** One titled part of a long form inside a card, separated from the next by a hairline. */
export function FormSection({ title, description, children }: { title: string; description?: ReactNode; children: ReactNode }) {
  return (
    <div className="border-b border-line px-5 py-5">
      <div className="mb-4">
        <h3 className="text-[13.5px] font-semibold tracking-[-0.005em]">{title}</h3>
        {description ? <p className="mt-0.5 text-[12.5px] text-muted">{description}</p> : null}
      </div>
      {children}
    </div>
  );
}

/** The row of buttons that ends a form card. */
export function FormFooter({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <div className={`flex flex-wrap justify-end gap-2 border-t border-line bg-sunken/40 px-5 py-3.5 ${className}`}>{children}</div>;
}
