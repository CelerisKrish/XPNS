/**
 * Camera and photo access on this device.
 *
 * Camera: a real browser permission, asked once with the phone's own prompt. It needs HTTPS
 * (or localhost); on a plain http:// address the browser offers no camera at all.
 * Photos and files: browsers have no "photos" permission. Choosing a picture opens the phone's own
 * picker (Google Photos, Files, Drive, the gallery), which lets XPNS see only the picture chosen.
 */
const DONE_KEY = "xpns-device-access";

/** Whether this browser can run a live camera inside XPNS at all. */
export const liveCameraPossible = () => typeof navigator !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia) && window.isSecureContext;

/** granted | denied | prompt | unavailable (no camera API here, e.g. an http:// address). */
export async function cameraState() {
    if (!liveCameraPossible())
        return "unavailable";
    try {
        const status = await navigator.permissions.query({ name: "camera" });
        return status.state;
    }
    catch {
        // Some browsers (older Safari) cannot report it; asking is the only way to know.
        return "prompt";
    }
}

/** Shows the phone's camera prompt. Returns granted | denied | unavailable. */
export async function askCamera() {
    if (!liveCameraPossible())
        return "unavailable";
    try {
        const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "environment" } }, audio: false });
        for (const track of stream.getTracks())
            track.stop();
        return "granted";
    }
    catch (error) {
        return error instanceof DOMException && (error.name === "NotFoundError" || error.name === "OverconstrainedError") ? "unavailable" : "denied";
    }
}

/** This device went through the camera and photos step (whatever was answered). */
export function markDeviceReady() {
    try {
        localStorage.setItem(DONE_KEY, new Date().toISOString());
    }
    catch {
        // Private mode: the step simply shows again next time.
    }
}

/** True when the step should show after sign-in: never done here, and the camera not yet allowed. */
export async function needsDeviceSetup() {
    try {
        if (localStorage.getItem(DONE_KEY))
            return false;
    }
    catch {
        return false;
    }
    return (await cameraState()) !== "granted";
}
