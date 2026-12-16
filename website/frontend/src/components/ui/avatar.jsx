import { useId } from "react";

export function initials(name) {
    return name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? "")
        .join("");
}

/** Ground and shape colours, from the Celeris logo and the XPNS ink. */
const PAIRS = [
    ["#24252c", "#e82088"],
    ["#14303d", "#00b0e8"],
    ["#2a2240", "#9a62d0"],
    ["#123430", "#1aa592"],
    ["#33261a", "#e0913a"],
    ["#22242b", "#8b8e98"],
];

/** A small stable number from a name: the same person always gets the same avatar. */
function seed(name) {
    let h = 7;
    for (const ch of name.trim().toLowerCase())
        h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return h;
}

/** Four quiet shapes on a 40-unit tile; each person's seed picks one and how it is turned. */
function Shape({ kind, fill }) {
    if (kind === 0)
        return <circle cx="31" cy="31" r="17" fill={fill}/>;
    if (kind === 1)
        return <polygon points="22,0 40,0 40,4 4,40 0,40 0,22" fill={fill} opacity="0.9"/>;
    if (kind === 2)
        return <path d="M0 0h18a22 22 0 0 1-18 22z" fill={fill}/>;
    // The XPNS slant: one bar across the tile, as in the logo.
    return <polygon points="26,0 36,0 14,40 4,40" fill={fill}/>;
}

/**
 * A person's avatar: their initials over a shape and colour picked from their name, so everyone
 * is told apart at a glance and keeps the same look everywhere in XPNS. Muted when switched off.
 */
export function Avatar({ name, size = 32, muted = false, onDark = false, solid = false }) {
    const id = useId().replace(/[^a-zA-Z0-9]/g, "");
    const n = seed(name || "?");
    const [ground, shape] = PAIRS[n % PAIRS.length];
    const kind = Math.floor(n / PAIRS.length) % 4;
    const turn = (Math.floor(n / 24) % 4) * 90;
    const ring = onDark ? "ring-1 ring-white/20" : solid ? "ring-2 ring-surface" : "";
    return (<span aria-hidden="true" style={{ width: size, height: size }} className={`relative inline-flex shrink-0 overflow-hidden rounded-full ${ring} ${muted ? "opacity-45 grayscale" : ""}`}>
      <svg viewBox="0 0 40 40" width={size} height={size} className="absolute inset-0">
        <defs>
          <clipPath id={`${id}c`}><circle cx="20" cy="20" r="20"/></clipPath>
        </defs>
        <g clipPath={`url(#${id}c)`}>
          <rect width="40" height="40" fill={ground}/>
          <g transform={`rotate(${String(turn)} 20 20)`}><Shape kind={kind} fill={shape}/></g>
          <rect width="40" height="40" fill="#000" opacity="0.12"/>
        </g>
      </svg>
      <span className="relative m-auto font-semibold tracking-[0.02em] text-white [text-shadow:0_1px_2px_rgb(0_0_0/0.35)]" style={{ fontSize: Math.round(size * 0.36) }}>
        {initials(name)}
      </span>
    </span>);
}
