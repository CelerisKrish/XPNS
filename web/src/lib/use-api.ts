"use client";

import useSWR, { type SWRConfiguration } from "swr";

import { api } from "./api";

/** Cached GET against the XPNS API. Pass null to skip the request. */
export function useApi<T>(path: string | null, config?: SWRConfiguration<T>) {
  return useSWR<T>(path, (p: string) => api.get<T>(p), { revalidateOnFocus: true, ...config });
}
