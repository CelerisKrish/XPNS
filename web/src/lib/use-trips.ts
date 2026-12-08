"use client";

import { query } from "./api";
import type { Trip } from "./types";
import { useApi } from "./use-api";

export function useMyTrips(userId: number): Trip[] {
  return useApi<Trip[]>(`/trips${query({ user_id: userId })}`).data ?? [];
}
