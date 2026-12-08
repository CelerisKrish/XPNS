/** Exchange rates on the bill date (ECB reference rates). Only the currency and date are sent. */
import { config } from "../config.js";
import { parseRateMicros } from "../lib/money.js";

const cache = new Map<string, { micros: number; date: string }>();

export class RateUnavailable extends Error {}

export async function rateToInr(currency: string, on: string): Promise<{ micros: number; date: string }> {
  const code = currency.toUpperCase();
  if (code === "INR") return { micros: 1_000_000, date: on };
  const key = `${code}|${on}`;
  const hit = cache.get(key);
  if (hit) return hit;
  try {
    const url = new URL(`${config().FX_API_URL}/${on}`);
    url.searchParams.set("from", code);
    url.searchParams.set("to", "INR");
    const response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error(String(response.status));
    const body = (await response.json()) as { rates?: { INR?: number }; date?: string };
    const micros = parseRateMicros((body.rates?.INR ?? 0).toFixed(6));
    if (!micros || !body.date) throw new Error("no rate");
    const result = { micros, date: body.date };
    cache.set(key, result);
    return result;
  } catch {
    throw new RateUnavailable(`No exchange rate found for ${code}. Please enter it by hand.`);
  }
}
