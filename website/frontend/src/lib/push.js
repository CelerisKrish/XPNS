import { Capacitor } from "@capacitor/core";
import { PushNotifications } from "@capacitor/push-notifications";
import { api } from "@/lib/api";
import { isNativeApp } from "@/lib/native";

/**
 * Phone and desktop alerts. Browsers only allow them on https (or localhost), after the person
 * agrees once. While XPNS is closed they arrive by push; while it is open in the background, the
 * page shows them itself.
 */
const browserPush = () => typeof window !== "undefined" && window.isSecureContext && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
/** The Android app from 1.0.2 on can alert; older installs have no Firebase in them. */
const nativePush = () => isNativeApp() && Capacitor.isPluginAvailable("PushNotifications");
/** An older Android app that must be updated before it can alert. */
export const appNeedsUpdate = () => isNativeApp() && !nativePush();
export const pushSupported = () => nativePush() || browserPush();

/*
 * In the Android app the web view has no Web Push, so alerts come through Firebase Cloud Messaging
 * instead: the phone's own notification centre, even with XPNS closed. The server sends to both.
 */
/** "default" (not asked yet), "granted" or "denied", as for browsers. */
let nativePermission = "default";
let nativeToken = null;
let nativeListening = false;
const fromCapacitor = (state) => (state === "granted" ? "granted" : state === "denied" ? "denied" : "default");

// Never return a Capacitor plugin from an async function: it answers to every method name,
// "then" included, so await would wait on it forever.
async function listenNative() {
    if (nativeListening)
        return;
    nativeListening = true;
    await PushNotifications.addListener("registration", ({ value }) => {
        nativeToken = value;
        void api.post("/notifications/device", { token: value, platform: "android" }).catch(() => undefined);
    });
    // Tapping an alert opens the bill it is about.
    await PushNotifications.addListener("pushNotificationActionPerformed", ({ notification }) => {
        const url = notification.data?.url;
        if (typeof url === "string" && url.startsWith("/") && window.location.pathname !== url)
            window.location.assign(url);
    });
    // Alerts pop up on the screen (heads-up) like a message, not silently in the tray.
    await PushNotifications.createChannel({ id: "bills", name: "Bills", description: "New bills, approvals and payments", importance: 5, visibility: 1, vibration: true }).catch(() => undefined);
}

/** Signs this phone up with Firebase once allowed; asks the first time when ask is true. */
async function syncNative(ask) {
    let state = fromCapacitor((await PushNotifications.checkPermissions()).receive);
    if (state === "default" && ask)
        state = fromCapacitor((await PushNotifications.requestPermissions()).receive);
    nativePermission = state;
    if (state !== "granted")
        return false;
    await listenNative();
    await PushNotifications.register();
    return true;
}

export const permission = () => (nativePush() ? nativePermission : "Notification" in window ? Notification.permission : "unsupported");

let registration = null;
/** True once this browser is signed up for push: alerts then come from the worker, never twice. */
let pushActive = false;
export async function registerWorker() {
    if (!browserPush())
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
    if (appNeedsUpdate())
        return "unsupported";
    if (isNativeApp()) {
        await syncNative(true);
        return nativePermission;
    }
    if (!browserPush())
        return "unsupported";
    const answer = await Notification.requestPermission();
    if (answer !== "granted")
        return answer;
    await syncPush();
    return "granted";
}

/** Keeps this browser's push sign-up current (keys can change); safe to call on every start. */
export async function syncPush() {
    // The app asks once at the first start after signing in, as phone apps do.
    if (appNeedsUpdate())
        return false;
    if (isNativeApp())
        return syncNative(true);
    if (!browserPush() || Notification.permission !== "granted")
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
    if (appNeedsUpdate())
        return;
    if (isNativeApp()) {
        if (nativeToken)
            await api.post("/notifications/device/remove", { token: nativeToken }).catch(() => undefined);
        return;
    }
    if (!browserPush())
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
    if (isNativeApp() || pushActive || permission() !== "granted" || document.visibilityState === "visible")
        return;
    const reg = await registerWorker();
    const options = { body: note.body, tag: note.expense_id ? `bill-${String(note.expense_id)}` : undefined, icon: "/icon-512.png", data: { url: note.expense_id ? `/expenses/${String(note.expense_id)}` : "/" } };
    if (reg)
        await reg.showNotification(note.title, options);
    else
        new Notification(note.title, options);
}
