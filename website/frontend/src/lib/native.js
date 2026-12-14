/**
 * The few things the XPNS Android app does differently from a browser. Everywhere else the app
 * runs exactly the same screens as the website.
 *
 * Android's web view cannot save a download or show a PDF or Word file full screen, so in the app
 * those files are written to the phone and handed to Android's "open with / save to" sheet
 * (Excel, Drive, Files, WhatsApp …). In a browser nothing here runs.
 */
import { Capacitor } from "@capacitor/core";

/** True inside the XPNS Android (or later iOS) app, false in any browser. */
export const isNativeApp = () => Capacitor.isNativePlatform();

/** Reads a Blob as base64 without the "data:…;base64," prefix, as the Filesystem plugin wants it. */
function toBase64(blob) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => { resolve(String(reader.result).split(",", 2)[1] ?? ""); };
        reader.onerror = () => { reject(reader.error ?? new Error("Could not read the file.")); };
        reader.readAsDataURL(blob);
    });
}

/** A name that is safe as a file name on the phone. */
const safeName = (name) => name.replace(/[\\/:*?"<>|]+/g, "-").trim() || "XPNS-file";

/**
 * Saves a file in the app and opens Android's share sheet for it, so the person can open it in
 * Excel or a PDF viewer, or save it to Files, Downloads or Drive.
 */
export async function shareFile(blob, name) {
    const [{ Directory, Filesystem }, { Share }] = await Promise.all([import("@capacitor/filesystem"), import("@capacitor/share")]);
    const path = `downloads/${safeName(name)}`;
    const written = await Filesystem.writeFile({ path, data: await toBase64(blob), directory: Directory.Cache, recursive: true });
    try {
        await Share.share({ title: name, files: [written.uri], dialogTitle: `Open or save ${name}` });
    }
    catch (error) {
        // Closing the sheet without choosing an app is not an error.
        if (!/cancel/i.test(String(error?.message ?? error)))
            throw error;
    }
}

/**
 * Opens a bill file from the API in the app: fetched with the person's session, then offered
 * through the share sheet (a PDF viewer, Word, Gallery …). Returns false in a browser, where the
 * ordinary link should open instead.
 */
export async function openFileInApp(src, fallbackName) {
    if (!isNativeApp())
        return false;
    const response = await fetch(src, { credentials: "same-origin" });
    if (!response.ok)
        throw new Error("Could not open the bill.");
    const disposition = response.headers.get("Content-Disposition") ?? "";
    const name = /filename="([^"]+)"/.exec(disposition)?.[1] ?? fallbackName;
    await shareFile(await response.blob(), name);
    return true;
}
