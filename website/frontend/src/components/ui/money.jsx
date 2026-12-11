const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });
/**
 * An amount in one solid colour: symbol, rupees and paise read as a single figure.
 * Screen readers get the plain figure.
 */
export function Money({ value, className = "" }) {
    const target = Number(value ?? 0);
    const parts = inr.formatToParts(Number.isFinite(target) ? target : 0);
    const symbol = parts.filter((p) => p.type === "currency").map((p) => p.value).join("");
    const sign = parts.find((p) => p.type === "minusSign")?.value ?? "";
    const whole = parts
        .filter((p) => p.type === "integer" || p.type === "group")
        .map((p) => p.value)
        .join("");
    const fraction = parts.find((p) => p.type === "fraction")?.value ?? "00";
    return (<span className={`tabular whitespace-nowrap ${className}`} aria-label={inr.format(target)}>
      <span aria-hidden="true">
        {sign}
        <span className="mr-[0.06em]">{symbol}</span>
        {whole}
        .{fraction}
      </span>
    </span>);
}
/** A whole number in figures that line up. */
export function Count({ value }) {
    return <span className="tabular">{Math.round(value).toLocaleString("en-IN")}</span>;
}
