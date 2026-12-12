/** Fake-bill risk: how likely the bill file is AI-made, generated or edited. Founder only. */
const LOOK = {
    high: { word: "High", text: "text-danger", bar: "bg-danger", box: "border-[#e8c4bf] bg-[#f8ecea]", title: "Likely fake, AI-made or edited" },
    medium: { word: "Check", text: "text-[#9a5b00]", bar: "bg-[#9a5b00]", box: "border-[#e3cfa8] bg-[#f6eedf]", title: "Some signs: check this bill carefully" },
    low: { word: "Low", text: "text-muted", bar: "bg-[#1e6b45]", box: "border-line bg-surface", title: "No real signs of a fake" },
};
const DOT = { strong: "bg-danger", some: "bg-[#9a5b00]", weak: "bg-line-strong", good: "bg-[#1e6b45]", info: "bg-[#646a76]" };

/**
 * The verdict when the file itself says AI made or changed it: stated plainly, apart from the %.
 * "generated": made by AI; "edited": a real picture changed with AI.
 */
export function AiVerdict({ risk, compact = false }) {
    const ai = risk?.ai;
    if (!ai)
        return null;
    const title = ai.verdict === "generated" ? "AI-generated bill" : "Bill edited with AI";
    if (compact)
        return <span className="rounded bg-[#fdecec] px-1.5 py-0.5 text-[12px] font-semibold text-danger ring-1 ring-inset ring-[#f4c4c4]">{ai.verdict === "generated" ? "AI" : "AI-edited"}</span>;
    return (<div role="alert" className="mb-3 rounded-xl border border-danger/40 bg-[#f8ecea] px-4 py-3">
      <p className="text-sm font-semibold text-danger">
        {title}{ai.tool ? ` · ${ai.tool}` : ""}
      </p>
      <p className="mt-1 text-[13px] text-foreground">{ai.evidence}</p>
      <p className="mt-1.5 text-[12px] text-muted">
        {ai.verdict === "generated"
            ? "The file itself records that it was made by AI, so this is not a photo of a real bill. Reject it or ask for the original."
            : "The file records that a real picture was changed with AI after it was taken. Check the amounts against the original bill."}
      </p>
    </div>);
}

/** For lists: "82%" in the colour of its level, with an AI tag when the file says AI made it. */
export function RiskWord({ risk }) {
    if (!risk)
        return <span className="text-subtle">—</span>;
    if (risk.ai)
        return (<span className="inline-flex items-center gap-1.5" title={risk.ai.evidence}>
        <AiVerdict risk={risk} compact/>
        <span className="text-[12.5px] font-semibold text-danger tabular">{risk.percent}%</span>
      </span>);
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
    if (risk.ai)
        return (<p className="mt-2 rounded-lg border border-danger/40 bg-[#f8ecea] px-3.5 py-2.5 text-sm">
        <span className="font-semibold text-danger">{risk.ai.verdict === "generated" ? "AI-generated bill. " : "Edited with AI. "}</span>
        <span className="text-muted">{risk.ai.evidence}</span>
      </p>);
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
    return (<>
      <AiVerdict risk={risk}/>
      <section aria-label="Fake-bill risk" className={`mb-3 rounded-xl border px-4 py-3.5 ${look.box}`}>
      <div className="flex items-baseline justify-between gap-3">
        <p className="text-sm font-semibold text-foreground">Fake-bill risk</p>
        <p className={`font-display text-[22px] font-semibold leading-none tabular ${look.text}`}>{risk.percent}%</p>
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
        Read from the file&apos;s hidden details (AI labels and content credentials, the app that made or edited it, camera data), Gemini&apos;s visible mark, and the bill&apos;s GSTIN and dates. A screenshot of an AI bill loses its hidden labels and can look clean.
      </p>
    </section>
    </>);
}
