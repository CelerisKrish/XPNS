/**
 * The few things the XPNS Android app does differently from a browser. Everywhere else the app
 * runs exactly the same screens as the website.
 *
 * Android's web view cannot save a download or show a PDF or Word file full screen, so in the app
 * a download is kept in the phone's Downloads/XPNS folder and opened straight away in the app that
 * handles it (Excel, Sheets, a PDF viewer). Only when no such app is installed does Android's
 * "open with / save to" sheet appear instead. In a browser nothing here runs.
 */
import { Capacitor, registerPlugin } from "@capacitor/core";

/** XPNS's own native helper (app/android/.../XpnsFilesPlugin.java). */
const XpnsFiles = registerPlugin("XpnsFiles");

/** True inside the XPNS Android (or later iOS) app, false in any browser. */
export const isNativeApp = () => Capacitor.isNativePlatform();

/** In the Android app, colours the status-bar strip and its icons for light or dark. Apps before 1.0.8 lack it: ignored. */
export function setNativeBars(dark) {
    if (!isNativeApp())
        return;
    XpnsFiles.setBars({ dark }).catch(() => { });
}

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

/** Offers a file already written to the app's cache through Android's share sheet. */
async function shareWritten(uri, name) {
    const { Share } = await import("@capacitor/share");
    try {
        await Share.share({ title: name, files: [uri], dialogTitle: `Open or save ${name}` });
    }
    catch (error) {
        // Closing the sheet without choosing an app is not an error.
        if (!/cancel/i.test(String(error?.message ?? error)))
            throw error;
    }
}

/**
 * Opens a file in the app that handles it (Excel, a PDF viewer …). With save, a copy is also kept
 * in Downloads/XPNS. Falls back to the share sheet when nothing on the phone opens that kind of file.
 * Returns true when the copy was saved to Downloads.
 */
export async function shareFile(blob, name, { save = true } = {}) {
    const { Directory, Filesystem } = await import("@capacitor/filesystem");
    const path = `downloads/${safeName(name)}`;
    const written = await Filesystem.writeFile({ path, data: await toBase64(blob), directory: Directory.Cache, recursive: true });
    let result = { saved: false, opened: false };
    try {
        result = await XpnsFiles.saveAndOpen({ path, name: safeName(name), mime: blob.type || "application/octet-stream", save });
    }
    catch {
        // An older app without the native helper: the share sheet still works.
    }
    if (!result.opened)
        await shareWritten(written.uri, name);
    return Boolean(result.saved);
}

/**
 * Opens a bill file from the API in the app: fetched with the person's session, then opened in a
 * PDF viewer, Word, Gallery … (not copied to Downloads). Returns false in a browser, where the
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
    await shareFile(await response.blob(), name, { save: false });
    return true;
}
