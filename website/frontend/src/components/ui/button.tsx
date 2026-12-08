import type { ButtonHTMLAttributes } from "react";
import { Link, type LinkProps } from "react-router";

type Variant = "primary" | "secondary" | "danger" | "ghost";

const styles: Record<Variant, string> = {
  primary: "bg-accent text-white hover:bg-accent-strong disabled:bg-accent/50",
  secondary: "border border-line bg-surface text-foreground hover:bg-background disabled:text-muted",
  danger: "border border-danger/30 bg-surface text-danger hover:bg-danger/5",
  ghost: "text-muted hover:text-foreground hover:bg-background",
};

const BASE =
  "inline-flex h-9 items-center justify-center gap-2 rounded-md px-3.5 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  busy?: boolean;
}

export function Button({ variant = "primary", busy = false, className = "", children, disabled, ...rest }: ButtonProps) {
  return (
    <button
      {...rest}
      disabled={disabled || busy}
      className={`${BASE} disabled:cursor-not-allowed ${styles[variant]} ${className}`}
    >
      {busy ? "Please wait…" : children}
    </button>
  );
}

/** A link that looks like a button (a button inside a link is invalid HTML). */
export function ButtonLink({ variant = "primary", className = "", ...rest }: LinkProps & { variant?: Variant }) {
  return <Link {...rest} className={`${BASE} ${styles[variant]} ${className}`} />;
}
