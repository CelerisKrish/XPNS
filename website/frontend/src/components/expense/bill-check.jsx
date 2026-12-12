/** Does the claim match its own bill? The same wording as the Excel and the PDF. */
const LOOK = {
    match: { word: "Matches", text: "text-[#1e6b45]", box: "border-[#c5dccd] bg-[#eaf2ec] text-[#1e6b45]" },
    mismatch: { word: "Differs", text: "text-danger", box: "border-[#e8c4bf] bg-[#f8ecea] text-[#d64545]" },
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
