import { useId } from "react";
import { Link } from "react-router";
import { ChevronLeftIcon } from "@/components/ui/icons";
export function Card({ children, className = "" }) {
    return <section className={`rounded-xl border border-line bg-surface shadow-card ${className}`}>{children}</section>;
}
/** A card's own heading row: a title on the left, an optional action on the right, a hairline below. */
export function CardHeader({ title, description, action }) {
    return (<div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
      <div className="min-w-0">
        <h2 className="text-[15.5px] font-bold tracking-[-0.015em]">{title}</h2>
        {description ? <p className="mt-0.5 text-[13px] text-muted">{description}</p> : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>);
}
export function PageHeader({ title, description, actions, eyebrow, }) {
    return (<div className="mb-8 flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
      <div className="min-w-0">
        {eyebrow ? <p className="mb-2 text-[12px] font-semibold uppercase tracking-[0.12em] text-brand-blue">{eyebrow}</p> : null}
        <h1 className="text-[27px] font-bold leading-[1.15] tracking-[-0.03em] sm:text-[32px]">{title}</h1>
        {description ? <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-muted">{description}</p> : null}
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
const TONES = {
    slate: { tile: "from-[#eef2f9] to-[#dfe6f2] text-[#2c3e63] ring-[#cfd8e8]", line: "#3a5384", glow: "rgb(58 83 132 / 0.10)" },
    cyan: { tile: "from-[#e0f7ff] to-[#c4eefd] text-[#0284c7] ring-[#a9e3f8]", line: "#06a6e6", glow: "rgb(0 191 255 / 0.16)" },
    amber: { tile: "from-[#fff4e3] to-[#fde4c2] text-[#c2620a] ring-[#f8d4a4]", line: "#ef8f1f", glow: "rgb(239 143 31 / 0.14)" },
    green: { tile: "from-[#e3f8ef] to-[#c8efdd] text-[#0b8a58] ring-[#a9e2c7]", line: "#12b076", glow: "rgb(18 176 118 / 0.14)" },
    blue: { tile: "from-[#e9efff] to-[#d4e0ff] text-[#2f5be8] ring-[#bccdfd]", line: "#2f6bff", glow: "rgb(47 107 255 / 0.15)" },
    red: { tile: "from-[#ffecea] to-[#fdd5d1] text-[#cf3131] ring-[#f9bdb7]", line: "#e5484d", glow: "rgb(229 72 77 / 0.13)" },
    violet: { tile: "from-[#f2edff] to-[#e2d9ff] text-[#6a42e0] ring-[#d0c2fd]", line: "#7c5cff", glow: "rgb(124 92 255 / 0.15)" },
};
/** A coloured icon on a soft gradient tile of the same colour, as used on figures and empty states. */
export function IconTile({ icon: Icon, tone = "slate", size = 40 }) {
    return (<span className={`flex shrink-0 items-center justify-center rounded-[10px] bg-gradient-to-br shadow-[inset_0_1px_0_rgb(255_255_255/0.7)] ring-1 ring-inset ${TONES[tone].tile}`} style={{ width: size, height: size }}>
      <Icon width={Math.round(size * 0.48)} height={Math.round(size * 0.48)}/>
    </span>);
}
/** A short line in the figure's colour that draws itself in, with a soft fill below; flat when there is no data. */
function Trend({ points, color, id }) {
    const w = 72;
    const h = 26;
    const values = points && points.length > 1 ? points : [0.5, 0.5];
    const max = Math.max(...values);
    const min = Math.min(...values);
    const span = max - min || 1;
    const flat = max === min;
    const xy = values.map((v, i) => [(i / (values.length - 1)) * w, flat ? h - 4 : h - 3 - ((v - min) / span) * (h - 6)]);
    const line = xy.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" ");
    const area = `M0,${String(h)} L${xy.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(" L")} L${String(w)},${String(h)} Z`;
    return (<svg width={w} height={h} viewBox={`0 0 ${String(w)} ${String(h)}`} aria-hidden="true" className="shrink-0 overflow-visible">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity="0.22"/>
          <stop offset="100%" stopColor={color} stopOpacity="0"/>
        </linearGradient>
      </defs>
      {flat ? null : <path d={area} fill={`url(#${id})`} className="fade-in"/>}
      <polyline points={line} pathLength={1} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="draw-path"/>
    </svg>);
}
/**
 * One figure in a row of figures: an icon tile, what it counts and over when, the number,
 * and a footnote with a short trend line. Pass `onClick` to make it select a view; `active` marks the chosen one.
 */
export function Stat({ icon, tone = "slate", label, sub, value, detail, foot, trend, active, onClick, }) {
    const gradientId = useId();
    const body = (<>
      <span aria-hidden="true" className="pointer-events-none absolute -right-10 -top-10 size-32 rounded-full blur-2xl transition-opacity duration-300 group-hover:opacity-100" style={{ background: TONES[tone].glow, opacity: active ? 1 : 0.7 }}/>
      <span className="relative flex flex-col items-start gap-2.5 sm:flex-row sm:gap-3">
        <IconTile icon={icon} tone={tone}/>
        <span className="w-full min-w-0 sm:pt-0.5">
          <span className="block truncate text-[14px] font-semibold leading-tight text-foreground">{label}</span>
          {sub ? <span className="mt-1 block truncate text-[12.5px] leading-tight text-muted">{sub}</span> : null}
        </span>
      </span>
      <span className="relative mt-4 flex flex-wrap items-baseline gap-x-2 gap-y-1">
        <span className="font-display text-[24px] font-bold leading-none tracking-[-0.03em] text-foreground sm:text-[28px]">{value}</span>
        {detail ? <span className="text-[13px] text-muted tabular">{detail}</span> : null}
      </span>
      <span className="relative mt-4 flex items-end justify-between gap-3">
        <span className="min-w-0 truncate text-[12px] font-medium text-muted">{foot}</span>
        <Trend points={trend} color={TONES[tone].line} id={gradientId}/>
      </span>
    </>);
    const look = `lift group relative flex w-full min-w-0 flex-col overflow-hidden rounded-xl border bg-surface p-4 text-left shadow-card sm:p-5 ${active ? "border-brand-blue/60 ring-2 ring-brand-blue/25" : "border-line hover:border-line-strong"}`;
    if (!onClick)
        return <div className={look}>{body}</div>;
    return (<button type="button" aria-pressed={active} onClick={onClick} className={look}>
      {body}
    </button>);
}
export function StatRow({ children, className = "" }) {
    return <div className={`stagger mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-3 2xl:auto-cols-fr 2xl:grid-flow-col 2xl:grid-cols-none [&>:first-child:nth-last-child(odd)]:col-span-2 lg:[&>:first-child:nth-last-child(odd)]:col-span-1 ${className}`}>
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
              {active ? <span aria-hidden="true" className="bg-gradient-brand grow-x absolute inset-x-2 bottom-0 h-[2.5px] rounded-full"/> : null}
              {t.label}
              {t.count === undefined ? null : (<span className={`min-w-5 rounded px-1.5 py-px text-center text-[11.5px] tabular ${active ? "bg-gradient-brand text-white" : "bg-sunken text-subtle"}`}>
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
        <h2 className="text-[17px] font-bold tracking-[-0.015em]">{title}</h2>
        {description ? <p className="mt-0.5 text-[13px] text-muted">{description}</p> : null}
      </div>
      {action ? <div className="shrink-0 text-[13px] text-muted tabular">{action}</div> : null}
    </div>);
}
/** One titled part of a long form inside a card, separated from the next by a hairline. */
export function FormSection({ title, description, children }) {
    return (<div className="border-b border-line px-5 py-5">
      <div className="mb-4">
        <h3 className="text-[14px] font-bold">{title}</h3>
        {description ? <p className="mt-0.5 text-[12.5px] text-muted">{description}</p> : null}
      </div>
      {children}
    </div>);
}
/** The row of buttons that ends a form card. */
export function FormFooter({ children, className = "" }) {
    return <div className={`flex flex-wrap justify-end gap-2 border-t border-line bg-sunken/40 px-5 py-3.5 ${className}`}>{children}</div>;
}
