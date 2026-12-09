/** Exact money handling: amounts are integer paise (or cents), rates are integer millionths. */
const MONEY = /^\d{1,12}(\.\d{1,2})?$/;
const RATE = /^\d{1,8}(\.\d{1,6})?$/;
export function parseMinor(value) {
    // "1,23,456.50" (Indian grouping) and "123,456.50" are both accepted.
    const text = typeof value === "number" ? value.toFixed(2) : value.trim().replace(/,/g, "");
    if (!MONEY.test(text))
        return null;
    const [whole = "0", fraction = ""] = text.split(".");
    return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}
export function parseRateMicros(value) {
    const text = typeof value === "number" ? String(value) : value.trim();
    if (!RATE.test(text))
        return null;
    const [whole = "0", fraction = ""] = text.split(".");
    const micros = Number(whole) * 1_000_000 + Number(fraction.padEnd(6, "0"));
    return micros > 0 ? micros : null;
}
/** amount × rate, rounded half-up to whole paise, using BigInt so nothing is lost. */
export function toInrPaise(amountMinor, rateMicros) {
    const product = BigInt(amountMinor) * BigInt(rateMicros);
    return Number((product + 500000n) / 1000000n);
}
export function minorToString(minor) {
    const sign = minor < 0 ? "-" : "";
    const abs = Math.abs(minor);
    return `${sign}${Math.floor(abs / 100)}.${String(abs % 100).padStart(2, "0")}`;
}
export function microsToString(micros) {
    return `${Math.floor(micros / 1_000_000)}.${String(micros % 1_000_000).padStart(6, "0")}`;
}
