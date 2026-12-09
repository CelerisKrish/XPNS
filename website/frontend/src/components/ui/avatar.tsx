export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

/** A person's initials on the soft accent; muted when the account is switched off. */
export function Avatar({ name, size = 32, muted = false, onDark = false }: { name: string; size?: number; muted?: boolean; onDark?: boolean }) {
  return (
    <span
      aria-hidden="true"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}
      className={`flex shrink-0 items-center justify-center rounded-full font-semibold ${
        onDark ? "bg-white/10 text-white ring-1 ring-white/15" : muted ? "bg-sunken text-subtle" : "bg-accent-soft text-accent"
      }`}
    >
      {initials(name)}
    </span>
  );
}
