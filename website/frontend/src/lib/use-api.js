import useSWR from "swr";
import { api } from "./api";
/** Cached GET against the XPNS API. Pass null to skip the request. */
export function useApi(path, config) {
    return useSWR(path, (p) => api.get(p), { revalidateOnFocus: true, ...config });
}
