/** Does the claim match its own bill? The same wording as the Excel and the PDF. */
const LOOK = {
    match: { word: "Matches", text: "text-[#0b8456]", box: "border-[#b6e6cf] bg-[#f0faf5] text-[#0b5e3e]" },
    mismatch: { word: "Differs", text: "text-danger", box: "border-[#f9c9c4] bg-[#fff5f4] text-[#9b2116]" },
    unchecked: { word: "Not checked", text: "text-subtle", box: "border-line bg-sunken/60 text-muted" },
};

/** One coloured word, for lists. */
export function BillCheckWord({ check }) {
    if (!check)
        return <span className="text-subtle">—</span>;
    const look = LOOK[check.state] ?? LOOK.unchecked;
    return (<span title={check.text} className={`whitespace-nowrap text-[12.5px] font-semibold ${look.text}`}>
      {look.word}
    </span>);
}

/** The full sentence, for the bill page. */
export function BillCheckLine({ check }) {
    if (!check)
        return null;
    const look = LOOK[check.state] ?? LOOK.unchecked;
    return (<p className={`mb-3 rounded-lg border px-3.5 py-2.5 text-sm ${look.box}`}>
      <span className="font-semibold">{look.word}. </span>
      {check.text.replace(/^(Matches the bill|Check this|Not checked automatically|Not checked):\s*/, "").replace(/^./, (c) => c.toUpperCase())}
    </p>);
}
