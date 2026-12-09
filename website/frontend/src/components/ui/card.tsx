import type { ReactNode } from "react";

export function Card({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`rounded-xl border border-line bg-surface shadow-card ${className}`}>{children}</section>;
}

/** A card's own heading row: a title on the left, an optional action on the right, a hairline below. */
export function CardHeader({ title, description, action }: { title: string; description?: ReactNode; action?: ReactNode }) {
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
