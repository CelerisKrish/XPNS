/** Thin client for the XPNS API. All calls go through the same-origin /api rewrite. */
import { isNativeApp, shareFile } from "@/lib/native";
import { loginUrl } from "@/lib/next";
export class ApiError extends Error {
    status;
    constructor(status, message) {
        super(message);
        this.status = status;
    }
}
function messageFrom(body, status) {
    if (body && typeof body === "object" && "detail" in body) {
        const detail = (body).detail;
        if (typeof detail === "string")
            return detail;
        if (Array.isArray(detail) && detail.length > 0) {
            return detail
                .map((issue) => issue.msg.replace(/^Value error, /, ""))
                .join(" ");
        }
    }
    return status >= 500 ? "Something went wrong on the server. Please try again." : "That did not work.";
}
async function request(path, init = {}) {
    const headers = new Headers(init.headers);
    if (init.body && !(init.body instanceof FormData))
        headers.set("Content-Type", "application/json");
    const response = await fetch(`/api${path}`, { ...init, headers, credentials: "same-origin" });
    if (response.status === 401 && typeof window !== "undefined" && !path.startsWith("/auth/")) {
        // Outside React: a hard redirect also clears any cached data from the expired session.
        window.location.assign(loginUrl());
    }
    if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new ApiError(response.status, messageFrom(body, response.status));
    }
    if (response.status === 204)
        return undefined;
    return (await response.json());
}
export const api = {
    get: (path) => request(path),
    post: (path, body) => request(path, { method: "POST", body: body instanceof FormData ? body : JSON.stringify(body ?? {}) }),
    put: (path, body) => request(path, { method: "PUT", body: JSON.stringify(body) }),
    patch: (path, body) => request(path, { method: "PATCH", body: JSON.stringify(body) }),
    del: (path) => request(path, { method: "DELETE" }),
};
export function query(params) {
    const search = new URLSearchParams();
    for (const [key, value] of Object.entries(params)) {
        if (value !== null && value !== undefined && value !== "")
            search.set(key, String(value));
    }
    const text = search.toString();
    return text ? `?${text}` : "";
}
/** Downloads a file from the API and saves it with the server's filename. Returns any XPNS warnings. */
export async function download(path, fallbackName) {
    const response = await fetch(`/api${path}`, { credentials: "same-origin" });
    if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new ApiError(response.status, messageFrom(body, response.status));
    }
    const disposition = response.headers.get("Content-Disposition") ?? "";
    const name = /filename="([^"]+)"/.exec(disposition)?.[1] ?? fallbackName;
    const warnings = (response.headers.get("X-XPNS-Warnings") ?? "").split(" | ").filter(Boolean);
    if (isNativeApp()) {
        // The Android app keeps the file in Downloads/XPNS and opens it in Excel or a PDF viewer.
        await shareFile(await response.blob(), name);
        return warnings;
    }
    const url = URL.createObjectURL(await response.blob());
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.rel = "noopener";
    link.style.display = "none";
    // In the page while clicked (Firefox needs that), and the file kept until the browser has
    // started saving it: revoking at once makes Safari and Firefox drop the download.
    document.body.append(link);
    link.click();
    link.remove();
    window.setTimeout(() => { URL.revokeObjectURL(url); }, 60_000);
    return warnings;
}
