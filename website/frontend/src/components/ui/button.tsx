import type { ButtonHTMLAttributes } from "react";
import { Link, type LinkProps } from "react-router";

type Variant = "primary" | "secondary" | "danger" | "ghost";
type Size = "md" | "sm" | "lg";

const styles: Record<Variant, string> = {
  primary:
    "bg-accent text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.12),0_1px_2px_rgb(19_58_48/0.3)] hover:bg-accent-strong disabled:bg-accent/45 disabled:shadow-none",
  secondary:
    "border border-line-strong/70 bg-surface text-foreground shadow-card hover:border-line-strong hover:bg-sunken/60 disabled:text-subtle",
  danger: "border border-danger/25 bg-surface text-danger hover:bg-danger/5",
  ghost: "text-muted hover:bg-sunken hover:text-foreground",
};

const sizes: Record<Size, string> = {
  sm: "h-8 rounded-md px-3 text-[13px]",
  md: "h-10 rounded-lg px-4 text-sm",
  lg: "h-12 rounded-lg px-5 text-[15px]",
};

const BASE =
  "inline-flex select-none items-center justify-center gap-2 whitespace-nowrap font-medium transition-[background-color,border-color,color,box-shadow,transform] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:translate-y-px";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  busy?: boolean;
}

export function Button({ variant = "primary", size = "md", busy = false, className = "", children, disabled, ...rest }: ButtonProps) {
  return (
    <button
      {...rest}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={`${BASE} ${sizes[size]} disabled:cursor-not-allowed disabled:active:translate-y-0 ${styles[variant]} ${className}`}
    >
      {busy ? (
        <>
          <span className="size-3.5 animate-spin rounded-full border-2 border-current border-r-transparent" aria-hidden="true" />
          Please wait
        </>
      ) : (
        children
      )}
    </button>
  );
}

/** A link that looks like a button (a button inside a link is invalid HTML). */
export function ButtonLink({
  variant = "primary",
  size = "md",
  className = "",
  ...rest
}: LinkProps & { variant?: Variant; size?: Size }) {
  return <Link {...rest} className={`${BASE} ${sizes[size]} ${styles[variant]} ${className}`} />;
}

/** A keyboard key, for shortcut hints. */
export function Kbd({ children, className = "" }: { children: string; className?: string }) {
  return (
    <kbd
      className={`inline-flex h-5 min-w-5 items-center justify-center rounded border border-current/20 px-1 font-sans text-[11px] font-medium leading-none opacity-70 ${className}`}
    >
      {children}
    </kbd>
  );
}
