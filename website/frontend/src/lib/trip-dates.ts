import { todayISO } from "./format";
import type { Trip } from "./types";

export type TripPhase = "now" | "upcoming" | "past";

export const PHASE_LABEL: Record<TripPhase, string> = { now: "On now", upcoming: "Upcoming", past: "Ended" };

export function tripPhase(trip: Pick<Trip, "start_date" | "end_date">, today = todayISO()): TripPhase {
  if (today < trip.start_date) return "upcoming";
  if (today > trip.end_date) return "past";
  return "now";
}

/** Inclusive length of the trip in days. */
export function tripDays(trip: Pick<Trip, "start_date" | "end_date">): number {
  return Math.round((Date.parse(trip.end_date) - Date.parse(trip.start_date)) / 86_400_000) + 1;
}
