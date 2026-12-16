/**
 * Light or dark, remembered on this device. "system" follows the phone or computer's own setting.
 * index.html applies the saved choice before the first paint, so the page never flashes the wrong
 * theme; this module changes it afterwards, cross-fading every colour instead of flipping at once.
 */
import { setNativeBars } from "./native";

const KEY = "xpns-theme";
const BAR = { light: "#e9e9ed", dark: "#141519" };
const dark = () => window.matchMedia("(prefers-color-scheme: dark)");

export function savedTheme() {
    try {
        const v = localStorage.getItem(KEY);
        return v === "light" || v === "dark" ? v : "system";
    }
    catch {
        return "system";
    }
}

export function resolvedTheme(choice = savedTheme()) {
    return choice === "system" ? (dark().matches ? "dark" : "light") : choice;
}

function paint(theme, fade) {
    const root = document.documentElement;
    if (root.dataset.theme === theme)
        return;
    const calm = fade && !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (calm)
        root.classList.add("theme-fade");
    root.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", BAR[theme]);
    setNativeBars(theme === "dark");
    if (calm)
        window.setTimeout(() => { root.classList.remove("theme-fade"); }, 700);
}

export function setTheme(choice) {
    try {
        if (choice === "system")
            localStorage.removeItem(KEY);
        else
            localStorage.setItem(KEY, choice);
    }
    catch {
        // Private mode: the choice lasts until the tab closes.
    }
    paint(resolvedTheme(choice), true);
    window.dispatchEvent(new Event("xpns-theme"));
}

/** Keeps "system" in step when the phone switches between light and dark by itself. */
export function watchSystemTheme() {
    // The Android app's status bar follows the theme the page opened in.
    setNativeBars(resolvedTheme() === "dark");
    const media = dark();
    const onChange = () => {
        if (savedTheme() === "system")
            paint(resolvedTheme("system"), true);
        // Android recolours its bars when the phone switches mode; put back the theme XPNS shows.
        window.setTimeout(() => { setNativeBars(resolvedTheme() === "dark"); }, 300);
    };
    media.addEventListener("change", onChange);
    return () => { media.removeEventListener("change", onChange); };
}
