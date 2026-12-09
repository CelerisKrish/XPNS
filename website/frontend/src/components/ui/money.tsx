const inr = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });

/**
 * An amount set like a ledger entry: the rupees carry the weight, the symbol and paise step back.
 * Screen readers get the plain figure.
 */
export function Money({ value, className = "" }: { value: string | number | null | undefined; className?: string }) {
  const number = Number(value ?? 0);
  const parts = inr.formatToParts(Number.isFinite(number) ? number : 0);
  const symbol = parts.filter((p) => p.type === "currency").map((p) => p.value).join("");
  const sign = parts.find((p) => p.type === "minusSign")?.value ?? "";
  const whole = parts
    .filter((p) => p.type === "integer" || p.type === "group")
    .map((p) => p.value)
    .join("");
  const fraction = parts.find((p) => p.type === "fraction")?.value ?? "00";
  return (
    <span className={`tabular whitespace-nowrap ${className}`} aria-label={inr.format(number)}>
      <span aria-hidden="true">
        {sign}
        <span className="mr-[0.08em] font-normal opacity-55">{symbol}</span>
        {whole}
        <span className="opacity-45">.{fraction}</span>
      </span>
    </span>
  );
}
