import { useState, type InputHTMLAttributes, type KeyboardEvent, type ReactNode } from "react";

import { Input } from "./field";
import { EyeIcon, EyeOffIcon } from "./icons";

/** A password box with a show/hide switch and a Caps Lock warning. */
export function PasswordInput({ leading, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { leading?: ReactNode }) {
  const [visible, setVisible] = useState(false);
  const [caps, setCaps] = useState(false);
  const watchCaps = (event: KeyboardEvent<HTMLInputElement>) => {
    setCaps(event.getModifierState("CapsLock"));
  };
  return (
    <>
      <span className="relative block">
        {leading ? <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-subtle">{leading}</span> : null}
        <Input
          {...props}
          type={visible ? "text" : "password"}
          onKeyUp={watchCaps}
          onKeyDown={watchCaps}
          className={`pr-11 ${leading ? "pl-10" : ""} ${props.className ?? ""}`}
        />
        <button
          type="button"
          onClick={() => { setVisible((v) => !v); }}
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded-r-md text-subtle hover:text-foreground"
        >
          {visible ? <EyeOffIcon width={17} height={17} /> : <EyeIcon width={17} height={17} />}
        </button>
      </span>
      {caps ? <span className="mt-1.5 block text-xs text-warning">Caps Lock is on.</span> : null}
    </>
  );
}

function score(value: string): number {
  if (value.length < 10) return value ? 1 : 0;
  let points = 2;
  if (/[a-z]/.test(value) && /[A-Z]/.test(value)) points++;
  if (/\d/.test(value) && /[^A-Za-z0-9]/.test(value)) points++;
  if (value.length >= 14) points++;
  return Math.min(points, 4);
}

const LABEL = ["", "Too short: at least 10 characters", "Fair", "Good", "Strong"];

/** Four ruled segments that fill as the password gets stronger. */
export function PasswordStrength({ value }: { value: string }) {
  const s = score(value);
  if (!value) return <span className="mt-1.5 block text-xs text-muted">At least 10 characters.</span>;
  const tone = s <= 1 ? "bg-danger" : s === 2 ? "bg-warning" : "bg-accent";
  return (
    <span className="mt-2 block" aria-live="polite">
      <span className="flex gap-1" aria-hidden="true">
        {[1, 2, 3, 4].map((i) => (
          <span key={i} className={`h-1 flex-1 rounded-full transition-colors duration-300 ${i <= s ? tone : "bg-line"}`} />
        ))}
      </span>
      <span className={`mt-1.5 block text-xs ${s <= 1 ? "text-danger" : "text-muted"}`}>{LABEL[s]}</span>
    </span>
  );
}
