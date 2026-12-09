import { query } from "./api";
import { useApi } from "./use-api";
export function useMyTrips(userId) {
    return useApi(`/trips${query({ user_id: userId })}`).data ?? [];
}
