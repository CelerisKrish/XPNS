/**
 * Exchange rates on the bill date.
 * Primary: ECB reference rates via Frankfurter (FX_API_URL).
 * Fallback: fawazahmed0 currency-api (supports 170+ currencies including AED, SAR, QAR, etc.).
 */
import { config } from "../config.js";
import { parseRateMicros } from "../lib/money.js";

const cache = new Map();

export class RateUnavailable extends Error {
}

async function fetchFrankfurter(code, on) {
    const url = new URL(`${config().FX_API_URL}/${on}`);
    url.searchParams.set("from", code);
    url.searchParams.set("to", "INR");
    const response = await fetch(url, { signal: AbortSignal.timeout(8_000) });
    if (!response.ok)
        throw new Error(String(response.status));
    const body = await response.json();
    const micros = parseRateMicros((body.rates?.INR ?? 0).toFixed(6));
    if (!micros || !body.date)
        throw new Error("no rate");
    return { micros, date: body.date, source: "ECB reference rate" };
}

async function fetchFallbackCurrencyApi(code, on) {
    const lower = code.toLowerCase();
    for (const tag of [on, "latest"]) {
        try {
            const url = `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${tag}/v1/currencies/${lower}.json`;
            const response = await fetch(url, { signal: AbortSignal.timeout(8_000) });
            if (!response.ok)
                continue;
            const body = await response.json();
            const rate = body?.[lower]?.inr;
            const micros = typeof rate === "number" && rate > 0 ? parseRateMicros(rate.toFixed(6)) : null;
            if (micros)
                return { micros, date: body.date || on, source: "Market reference rate" };
        }
        catch {
            // Try next tag
        }
    }
    throw new Error("no fallback rate");
}

export async function rateToInr(currency, on) {
    const code = currency.toUpperCase();
    if (code === "INR")
        return { micros: 1_000_000, date: on, source: "INR" };
    const key = `${code}|${on}`;
    const hit = cache.get(key);
    if (hit)
        return hit;
    try {
        const result = await fetchFrankfurter(code, on);
        cache.set(key, result);
        return result;
    }
    catch {
        try {
            const fallback = await fetchFallbackCurrencyApi(code, on);
            cache.set(key, fallback);
            return fallback;
        }
        catch {
            throw new RateUnavailable(`No exchange rate found for ${code}. Please enter it by hand.`);
        }
    }
}
