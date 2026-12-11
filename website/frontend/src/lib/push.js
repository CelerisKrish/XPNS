import { api } from "@/lib/api";

/**
 * Phone and desktop alerts. Browsers only allow them on https (or localhost), after the person
 * agrees once. While XPNS is closed they arrive by push; while it is open in the background, the
 * page shows them itself.
 */
export const pushSupported = () => typeof window !== "undefined" && window.isSecureContext && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
export const permission = () => ("Notification" in window ? Notification.permission : "unsupported");

let registration = null;
/** True once this browser is signed up for push: alerts then come from the worker, never twice. */
let pushActive = false;
export async function registerWorker() {
    if (!pushSupported())
        return null;
    registration ??= await navigator.serviceWorker.register("/sw.js").catch(() => null);
    return registration;
}

function keyBytes(base64) {
    const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
    return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

/** Asks once, then signs this browser up. Returns "granted", "denied" or "unsupported". */
export async function enablePush() {
    if (!pushSupported())
        return "unsupported";
    const answer = await Notification.requestPermission();
    if (answer !== "granted")
        return answer;
    await syncPush();
    return "granted";
}

/** Keeps this browser's push sign-up current (keys can change); safe to call on every start. */
export async function syncPush() {
    if (!pushSupported() || Notification.permission !== "granted")
        return false;
    const reg = await registerWorker();
    if (!reg)
        return false;
    await navigator.serviceWorker.ready;
    const { publicKey } = await api.get("/notifications/push-key");
    let sub = await reg.pushManager.getSubscription();
    if (!sub)
        sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) });
    await api.post("/notifications/subscribe", sub.toJSON());
    pushActive = true;
    return true;
}

/** On sign-out: this browser stops alerting that person. */
export async function disablePush() {
    if (!pushSupported())
        return;
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = await reg?.pushManager.getSubscription();
    if (!sub)
        return;
    await api.post("/notifications/unsubscribe", { endpoint: sub.endpoint }).catch(() => undefined);
    await sub.unsubscribe().catch(() => undefined);
    pushActive = false;
}

/** With XPNS open but in the background, the page shows the alert itself (push is for closed). */
export async function showLocally(note) {
    if (pushActive || permission() !== "granted" || document.visibilityState === "visible")
        return;
    const reg = await registerWorker();
    const options = { body: note.body, tag: note.expense_id ? `bill-${String(note.expense_id)}` : undefined, icon: "/icon-512.png", data: { url: note.expense_id ? `/expenses/${String(note.expense_id)}` : "/" } };
    if (reg)
        await reg.showNotification(note.title, options);
    else
        new Notification(note.title, options);
}
