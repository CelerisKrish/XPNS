import type { ButtonHTMLAttributes } from "react";
import { Link, type LinkProps } from "react-router";

type Variant = "primary" | "secondary" | "danger" | "ghost";

const styles: Record<Variant, string> = {
  primary:
    "bg-accent text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.12),0_1px_2px_rgb(19_58_48/0.3)] hover:bg-accent-strong disabled:bg-accent/45 disabled:shadow-none",
  secondary:
    "border border-line-strong/70 bg-surface text-foreground shadow-card hover:border-line-strong hover:bg-sunken/60 disabled:text-subtle",
  danger: "border border-danger/25 bg-surface text-danger hover:bg-danger/5",
  ghost: "text-muted hover:bg-sunken hover:text-foreground",
};

const BASE =
  "inline-flex h-10 select-none items-center justify-center gap-2 whitespace-nowrap rounded-lg px-4 text-sm font-medium transition-[background-color,border-color,color,box-shadow] duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent active:translate-y-px";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  busy?: boolean;
}

export function Button({ variant = "primary", busy = false, className = "", children, disabled, ...rest }: ButtonProps) {
  return (
    <button
      {...rest}
      disabled={disabled || busy}
      aria-busy={busy || undefined}
      className={`${BASE} disabled:cursor-not-allowed disabled:active:translate-y-0 ${styles[variant]} ${className}`}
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
export function ButtonLink({ variant = "primary", className = "", ...rest }: LinkProps & { variant?: Variant }) {
  return <Link {...rest} className={`${BASE} ${styles[variant]} ${className}`} />;
}
