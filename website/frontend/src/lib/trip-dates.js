import { todayISO } from "./format";
export const PHASE_LABEL = { now: "On now", upcoming: "Upcoming", past: "Ended" };
export function tripPhase(trip, today = todayISO()) {
    if (today < trip.start_date)
        return "upcoming";
    if (today > trip.end_date)
        return "past";
    return "now";
}
/** Inclusive length of the trip in days. */
export function tripDays(trip) {
    return Math.round((Date.parse(trip.end_date) - Date.parse(trip.start_date)) / 86_400_000) + 1;
}
