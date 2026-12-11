/** Fake-bill risk: how likely the bill file is AI-made, generated or edited. Founder only. */
const LOOK = {
    high: { word: "High", text: "text-danger", bar: "bg-danger", box: "border-[#f9c9c4] bg-[#fff5f4]", title: "Likely fake, AI-made or edited" },
    medium: { word: "Check", text: "text-[#b45f08]", bar: "bg-[#e08a1e]", box: "border-[#f9d9ad] bg-[#fffaf2]", title: "Some signs: check this bill carefully" },
    low: { word: "Low", text: "text-muted", bar: "bg-[#2f9e6e]", box: "border-line bg-surface", title: "No real signs of a fake" },
};
const DOT = { strong: "bg-danger", some: "bg-[#e08a1e]", weak: "bg-line-strong", good: "bg-[#2f9e6e]", info: "bg-[#8aa0c0]" };

/** For lists: "82%" in the colour of its level. */
export function RiskWord({ risk }) {
    if (!risk)
        return <span className="text-subtle">—</span>;
    const look = LOOK[risk.level] ?? LOOK.low;
    return (<span title={`${look.title}. ${risk.reasons[0]?.text ?? ""}`} className={`whitespace-nowrap text-[12.5px] font-semibold tabular ${look.text}`}>
      {risk.percent}%
    </span>);
}

/** One line, for the approve dialog. */
export function RiskLine({ risk }) {
    if (!risk)
        return null;
    const look = LOOK[risk.level] ?? LOOK.low;
    return (<p className={`mt-2 rounded-lg border px-3.5 py-2.5 text-sm ${look.box}`}>
      <span className={`font-semibold ${look.text}`}>Fake-bill risk {risk.percent}%. </span>
      <span className="text-muted">{risk.reasons[0]?.text}</span>
    </p>);
}

/** The full card on the bill page: the %, a bar, and every reason behind it. */
export function RiskPanel({ risk }) {
    if (!risk)
        return null;
    const look = LOOK[risk.level] ?? LOOK.low;
    return (<section aria-label="Fake-bill risk" className={`mb-3 rounded-xl border px-4 py-3.5 ${look.box}`}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-semibold text-foreground">Fake-bill risk</p>
        <p className={`font-display text-[22px] font-bold leading-none tabular ${look.text}`}>{risk.percent}%</p>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-sunken" role="img" aria-label={`${String(risk.percent)} percent risk`}>
        <div className={`h-full rounded-full ${look.bar}`} style={{ width: `${String(Math.max(risk.percent, 3))}%` }}/>
      </div>
      <p className={`mt-2 text-[13px] font-medium ${look.text}`}>{look.title}</p>
      <ul className="mt-2 space-y-1.5 text-[13px] text-muted">
        {risk.reasons.map((r) => (<li key={r.text} className="flex gap-2">
            <span aria-hidden="true" className={`mt-[7px] size-1.5 shrink-0 rounded-full ${DOT[r.kind] ?? DOT.info}`}/>
            <span>{r.text}</span>
          </li>))}
      </ul>
      <p className="mt-2.5 text-[12px] text-subtle">
        Read from the file&apos;s hidden details (AI labels, the app that made or edited it, camera data) and the bill&apos;s GSTIN and dates. A warning, not proof: a screenshot of an AI bill can look clean.
      </p>
    </section>);
}
