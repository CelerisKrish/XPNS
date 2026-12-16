import { useEffect, useState } from "react";
import { resolvedTheme, savedTheme, setTheme } from "@/lib/theme";

const OPTIONS = [
    { value: "light", label: "Light", icon: (<><circle cx="10" cy="10" r="3.4"/><path d="M10 2.5v1.6M10 15.9v1.6M2.5 10h1.6M15.9 10h1.6M4.7 4.7l1.1 1.1M14.2 14.2l1.1 1.1M4.7 15.3l1.1-1.1M14.2 5.8l1.1-1.1"/></>) },
    { value: "dark", label: "Dark", icon: <path d="M16.2 12.4A6.6 6.6 0 0 1 7.6 3.8a6.6 6.6 0 1 0 8.6 8.6z"/> },
    { value: "system", label: "Auto", icon: (<><rect x="5.5" y="2.75" width="9" height="14.5" rx="1.8"/><path d="M8.75 14.6h2.5"/></>) },
];

/** Light, Dark or Auto (follow the phone): three equal segments, the chosen one raised. */
export function ThemeSwitch({ onDark = false, className = "" }) {
    const [choice, setChoice] = useState(savedTheme);
    useEffect(() => {
        const sync = () => { setChoice(savedTheme()); };
        window.addEventListener("xpns-theme", sync);
        return () => { window.removeEventListener("xpns-theme", sync); };
    }, []);
    const track = onDark ? "bg-white/[0.06] ring-white/10" : "bg-sunken ring-line";
    return (<div role="radiogroup" aria-label="Appearance" className={`grid grid-cols-3 gap-1 rounded-xl p-1 ring-1 ring-inset ${track} ${className}`}>
      {OPTIONS.map((o) => {
            const on = choice === o.value;
            const look = onDark
                ? on ? "bg-white/[0.14] text-white" : "text-white/60 hover:text-white"
                : on ? "bg-surface text-foreground shadow-card" : "text-muted hover:text-foreground";
            return (<button key={o.value} type="button" role="radio" aria-checked={on} onClick={() => { setChoice(o.value); setTheme(o.value); }} className={`flex h-9 items-center justify-center gap-1.5 rounded-lg text-[13px] font-semibold transition-colors ${look}`}>
            <svg viewBox="0 0 20 20" width={16} height={16} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{o.icon}</svg>
            {o.label}
          </button>);
        })}
    </div>);
}

/**
 * One tap between light and dark, for the Home header: a sun in light, a moon in dark, turning
 * as it changes. It follows the phone too (Auto) until someone taps it; the tap is remembered.
 */
export function ThemeToggle({ className = "" }) {
    const [theme, setLocal] = useState(() => resolvedTheme());
    useEffect(() => {
        const sync = () => { setLocal(document.documentElement.dataset.theme === "dark" ? "dark" : "light"); };
        const watch = new MutationObserver(sync);
        watch.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
        return () => { watch.disconnect(); };
    }, []);
    const dark = theme === "dark";
    return (<button type="button" aria-label={dark ? "Switch to light mode" : "Switch to dark mode"} title={dark ? "Light mode" : "Dark mode"} onClick={() => { setTheme(dark ? "light" : "dark"); }} className={className}>
      <svg viewBox="0 0 20 20" width={21} height={21} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`transition-transform duration-500 ease-out motion-reduce:transition-none ${dark ? "-rotate-[30deg]" : "rotate-0"}`}>
        {dark ? OPTIONS[1].icon : OPTIONS[0].icon}
      </svg>
    </button>);
}
