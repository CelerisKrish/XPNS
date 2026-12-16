import { useLayoutEffect, useRef } from "react";
import { Link } from "react-router";
import { useTopBarTitle } from "@/components/page-title";
import { ChevronLeftIcon } from "@/components/ui/icons";
/**
 * min-w-0: inside a grid or flex row a card may shrink to the screen, never push the page wider
 * (a chart's natural width once pushed the Home cards against the phone's right edge).
 */
export function Card({ children, className = "" }) {
    return <section className={`min-w-0 rounded-xl border border-line bg-surface shadow-card ${className}`}>{children}</section>;
}
/** A card's own heading row: a title on the left, an optional action on the right, a hairline below. */
export function CardHeader({ title, description, action }) {
    return (<div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
      <div className="min-w-0">
        <h2 className="text-[20px] font-semibold">{title}</h2>
        {description ? <p className="mt-0.5 text-[13px] text-muted">{description}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>);
}
export function PageHeader({ title, description, actions, eyebrow, }) {
    // On phones the top bar already names the screen: the same heading again would only repeat it.
    const repeated = useTopBarTitle() === title;
    return (<div className="mb-6 flex flex-wrap items-end justify-between gap-x-6 gap-y-3 pt-1 md:mb-8 md:pt-4">
      <div className="min-w-0">
        {eyebrow ? <p className="mb-1.5 text-[12px] font-semibold text-muted">{eyebrow}</p> : null}
        <h1 className={`${repeated ? "max-md:sr-only " : ""}text-[24px] font-semibold leading-[1.2] tracking-[-0.015em] md:text-[28px]`}>{title}</h1>
        {description ? <p className={`${repeated ? "" : "mt-1.5 "}max-w-2xl md:mt-2 text-[13.5px] leading-relaxed text-muted md:text-[14px]`}>{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </div>);
}
export function Empty({ title, children, action }) {
    return (<div className="flex flex-col items-center px-6 py-16 text-center">
      <div aria-hidden="true" className="relative mb-5">
        <div className="torn-edge h-[68px] w-[54px] rounded-t-[5px] border border-b-0 border-line-strong/60 bg-paper px-2.5 pt-3">
          <div className="space-y-1.5">
            <span className="block h-[3px] w-full rounded bg-ink/15"/>
            <span className="block h-[3px] w-4/5 rounded bg-ink/15"/>
            <span className="block h-[3px] w-3/5 rounded bg-ink/15"/>
            <span className="mt-3 block h-[3px] w-full rounded bg-ink/25"/>
          </div>
        </div>
      </div>
      <p className="text-[15px] font-medium">{title}</p>
      {children ? <div className="mt-1.5 max-w-sm text-sm leading-relaxed text-muted">{children}</div> : null}
      {action ? <div className="mt-6">{action}</div> : null}
    </div>);
}
/** The way back up, shown above a page title. */
export function BackLink({ to, children }) {
    return (<Link to={to} className="inline-flex items-center gap-1 text-muted transition-colors hover:text-foreground">
      <ChevronLeftIcon width={15} height={15}/>
      {children}
    </Link>);
}
/**
 * A figure that always stays inside its card: full size when it fits, scaled down just enough
 * when it does not (a lakh-rupee total on a narrow card), re-checked as the card resizes or the
 * number changes.
 */
function FitValue({ children }) {
    const box = useRef(null);
    const text = useRef(null);
    useLayoutEffect(() => {
        const outer = box.current;
        const inner = text.current;
        if (!outer || !inner)
            return;
        const fit = () => {
            inner.style.fontSize = "";
            const room = outer.clientWidth;
            const need = inner.scrollWidth;
            if (need > room && room > 0) {
                const base = parseFloat(getComputedStyle(inner).fontSize);
                inner.style.fontSize = `${String(Math.max(11, Math.floor(base * (room / need) * 10) / 10))}px`;
            }
        };
        fit();
        // The card resizing, or the number itself growing (the display font arriving after the
        // first paint makes it wider), both re-check the fit.
        const watch = new ResizeObserver(fit);
        watch.observe(outer);
        watch.observe(inner);
        void document.fonts?.ready.then(fit);
        const changes = new MutationObserver(fit);
        changes.observe(inner, { subtree: true, childList: true, characterData: true });
        return () => {
            watch.disconnect();
            changes.disconnect();
        };
    }, []);
    return (<span ref={box} className="block w-full min-w-0 overflow-hidden">
      <span ref={text} className="tabular inline-block whitespace-nowrap text-[22px] font-medium leading-none text-foreground sm:text-[26px]">{children}</span>
    </span>);
}
/**
 * One column of the ledger strip: what it counts, the figure in Plex Mono, and a short note.
 * Pass `onClick` to make the column choose a view; the chosen one is marked by a blue rule on top.
 * (icon and tone are accepted for older callers and ignored: figures carry no icons.)
 */
export function Stat({ label, sub, value, detail, foot, active, onClick, }) {
    const body = (<>
      <span className="block text-[12px] font-semibold text-muted">
        {label}
        {sub ? <span className="font-normal text-subtle"> · {sub}</span> : null}
      </span>
      <span className="mt-2.5 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <FitValue>{value}</FitValue>
        {detail ? <span className="text-[13px] text-muted tabular">{detail}</span> : null}
      </span>
      {foot ? <span className="mt-2 block text-[12px] leading-snug text-muted">{foot}</span> : null}
    </>);
    const look = `relative flex w-full min-w-0 flex-col px-4 py-4 text-left sm:px-5 ${active ? "bg-sunken before:absolute before:inset-x-0 before:top-0 before:h-[3px] before:bg-brand-blue" : ""}`;
    if (!onClick)
        return <div className={look}>{body}</div>;
    return (<button type="button" aria-pressed={active} onClick={onClick} className={`${look} hover:bg-sunken/60`}>
      {body}
    </button>);
}
/**
 * The ledger strip: a page's figures side by side, divided by hairlines like the columns of a
 * printed ledger. No cards and no icons.
 */
export function StatRow({ children, className = "" }) {
    return <div className={`mb-6 grid grid-cols-2 border-y border-line-strong bg-surface max-lg:[&>*]:border-b max-lg:[&>*]:border-line sm:grid-cols-3 lg:auto-cols-fr lg:grid-flow-col lg:grid-cols-none lg:divide-x lg:divide-line ${className}`}>
      {children}
    </div>;
}
/** Underlined tabs along the top of a card. */
export function Tabs({ value, onChange, items, label, }) {
    return (<div className="border-b border-line px-3 pt-2 sm:px-4">
      <nav className="-mb-px flex gap-1 overflow-x-auto [scrollbar-width:none]" aria-label={label}>
        {items.map((t) => {
            const active = t.value === value;
            return (<button key={t.value} type="button" aria-pressed={active} onClick={() => { onChange(t.value); }} className={`relative flex shrink-0 items-center gap-2 px-3 pb-3 pt-2 text-[13.5px] transition-colors ${active ? "font-semibold text-foreground" : "text-muted hover:text-foreground"}`}>
              {active ? <span aria-hidden="true" className="bg-brand-blue absolute inset-x-2 bottom-0 h-[3px]"/> : null}
              {t.label}
              {t.count === undefined ? null : (<span className={`min-w-5 rounded px-1.5 py-px text-center text-[11.5px] tabular ${active ? "bg-accent text-white" : "bg-sunken text-muted"}`}>
                  {t.count ?? "–"}
                </span>)}
            </button>);
        })}
      </nav>
    </div>);
}
/** Label-and-value rows, the way every detail panel in the app is laid out. */
export function Details({ children }) {
    return <dl className="divide-y divide-line px-5">{children}</dl>;
}
export function Detail({ label, children }) {
    return (<div className="grid grid-cols-[minmax(0,140px)_minmax(0,1fr)] gap-4 py-3 text-sm sm:grid-cols-[170px_minmax(0,1fr)]">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 break-words">{children || <span className="text-subtle">—</span>}</dd>
    </div>);
}
/** A heading between cards on a page, with an optional action at the right. */
export function SectionHeading({ title, description, action }) {
    return (<div className="mb-3 mt-10 flex flex-wrap items-end justify-between gap-3 first:mt-0">
      <div className="min-w-0">
        <h2 className="text-[20px] font-semibold">{title}</h2>
        {description ? <p className="mt-0.5 text-[13px] text-muted">{description}</p> : null}
      </div>
      {action ? <div className="shrink-0 text-[13px] text-muted tabular">{action}</div> : null}
    </div>);
}
/** One titled part of a long form inside a card, separated from the next by a hairline. */
export function FormSection({ title, description, children }) {
    return (<div className="border-b border-line px-5 py-5">
      <div className="mb-4">
        <h3 className="text-[14px] font-semibold">{title}</h3>
        {description ? <p className="mt-0.5 text-[12.5px] text-muted">{description}</p> : null}
      </div>
      {children}
    </div>);
}
/** The row of buttons that ends a form card. */
export function FormFooter({ children, className = "" }) {
    return <div className={`flex flex-wrap justify-end gap-2 border-t border-line bg-sunken/40 px-5 py-3.5 ${className}`}>{children}</div>;
}
