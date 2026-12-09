export function initials(name) {
    return name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0]?.toUpperCase() ?? "")
        .join("");
}
/** A person's initials on the soft accent; muted when the account is switched off. */
export function Avatar({ name, size = 32, muted = false, onDark = false, solid = false, }) {
    return (<span aria-hidden="true" style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }} className={`flex shrink-0 items-center justify-center rounded-full font-semibold ${solid ? "bg-gradient-to-br from-[#1f4285] to-[#0f2347] text-white ring-2 ring-white shadow-[0_0_0_3.5px_rgb(0_191_255/0.35)]" : onDark ? "bg-white/10 text-white ring-1 ring-white/15" : muted ? "bg-sunken text-subtle" : "bg-gradient-to-br from-[#e9efff] to-[#d9e4fb] text-accent"}`}>
      {initials(name)}
    </span>);
}
