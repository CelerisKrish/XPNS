"use client";

import { query } from "@/lib/api";
import { useApi } from "@/lib/use-api";

interface FxResponse {
  rate: string;
  date: string;
}

/** Looks up the bill-date exchange rate whenever currency or date changes. The user can still edit it. */
export function useFxRate(currency: string, date: string, setRate: (rate: string) => void): string | null {
  const needed = currency !== "INR" && currency.length === 3 && Boolean(date);
  const { data, error, isLoading } = useApi<FxResponse>(needed ? `/fx${query({ currency, on: date })}` : null, {
    revalidateOnFocus: false,
    shouldRetryOnError: false,
    onSuccess: (fx) => setRate(fx.rate),
  });
  if (!needed) return null;
  if (isLoading) return "Looking up the exchange rate…";
  if (error || !data) return "Could not look up a rate. Enter the rate you were charged.";
  return `ECB reference rate for ${data.date}. Change it if your card or forex rate was different.`;
}
