import { useEffect, useState, type SyntheticEvent } from "react";

import { LogoMark } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { PasswordInput } from "@/components/ui/password";
import { ApiError, api } from "@/lib/api";
import type { User } from "@/lib/types";

/** The six stages a bill goes through, shown as a rail under the demonstration card. */
const STAGES = ["Upload", "Reading", "Check", "Approval", "Excel", "Paid"] as const;

const FIELDS: { key: string; value: string; sure: boolean; mono?: boolean }[] = [
  { key: "Paid to", value: "Vaishali Restaurant", sure: true },
  { key: "GSTIN", value: "27AAPFU0939F1ZV", sure: true, mono: true },
  { key: "Category", value: "Travel meals", sure: true },
  { key: "Amount", value: "₹336.00", sure: false, mono: true },
];

function Confidence({ sure }: { sure: boolean }) {
  return sure ? (
    <span className="flex items-center gap-1.5 text-[11.5px] text-[#7fdcff]">
      <span className="size-1.5 rounded-full bg-signal" aria-hidden="true" />
      Clear
    </span>
  ) : (
    <span className="flex items-center gap-1.5 text-[11.5px] text-[#f2c46d]">
      <span className="size-1.5 rounded-full bg-[#f2b544]" aria-hidden="true" />
      Check total
    </span>
  );
}

/** A bill being read: what XPNS found, how sure it is, and where the bill is in its journey. */
function Demonstration() {
  const [stage, setStage] = useState(1);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      setStage((s) => (s + 1) % STAGES.length);
    }, 2400);
    return () => { window.clearInterval(timer); };
  }, []);

  return (
    <div className="w-full max-w-[480px]" aria-hidden="true">
      <div className="overflow-hidden rounded-xl border border-white/[0.13] bg-white/[0.055] shadow-[0_18px_40px_-28px_rgb(0_0_0/0.75)]">
        <div className="flex items-center justify-between px-3.5 py-3">
          <span className="flex items-center gap-2 font-mono text-[12px] text-white/70">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.2">
              <path d="M3 1.5h5.5L11 4v8.5H3z" />
              <path d="M8.5 1.5V4H11" />
            </svg>
            vaishali-bill.jpg
          </span>
          <span className="flex items-center gap-1.5 rounded-full border border-signal/30 bg-signal/10 py-[3px] pl-[7px] pr-[9px] text-[11.5px] font-medium text-[#7fdcff]">
            <span className="size-1.5 rounded-full bg-signal" />
            {STAGES[stage]}
          </span>
        </div>
        <div className="px-3.5 pb-1">
          {FIELDS.map((f) => (
            <div key={f.key} className="border-t border-white/[0.08] py-[11px]">
              <p className="text-[10.5px] font-medium uppercase tracking-[0.08em] text-white/45">{f.key}</p>
              <div className="mt-1 flex items-center justify-between gap-4">
                <span className={`text-[14px] font-medium text-white ${f.mono ? "tabular" : ""}`}>{f.value}</span>
                <Confidence sure={f.sure} />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="mt-5">
        <div className="flex gap-1.5">
          {STAGES.map((s, i) => (
            <span
              key={s}
              className={`h-[3px] flex-1 rounded-full transition-colors duration-500 ${
                i < stage ? "bg-white/40" : i === stage ? "bg-signal shadow-[0_0_0_1px_rgb(0_191_255/0.22)]" : "bg-white/[0.12]"
              }`}
            />
          ))}
        </div>
        <div className="mt-2.5 flex justify-between text-[12.5px] text-white/[0.68]">
          <span>{STAGES[stage]}</span>
          <span className="text-white/45 tabular">
            Stage {stage + 1} of {STAGES.length}
          </span>
        </div>
      </div>
    </div>
  );
}

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [forgot, setForgot] = useState(false);

  async function onSubmit(event: SyntheticEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { user } = await api.post<{ user: User }>("/auth/login", { email, password });
      window.location.assign(!user.onboarded ? "/welcome" : user.role === "admin" ? "/admin" : "/");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not reach XPNS. Check your connection.");
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-screen bg-surface lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <section className="brand-panel relative hidden flex-col justify-between p-[52px] text-white lg:flex">
        <div className="flex items-center gap-2.5">
          <LogoMark size={32} className="[--brand-ink:#ffffff] [--brand-paper:#0b2429]" />
          <span className="text-[15px] font-semibold tracking-[0.06em]">XPNS</span>
        </div>

        <div className="max-w-[480px]">
          <h2 className="text-[32px] font-semibold leading-[1.18] tracking-[-0.02em]">
            From paper bill to Excel,
            <br />
            without typing a thing.
          </h2>
          <p className="mt-4 max-w-[360px] text-[15px] leading-relaxed text-white/[0.68]">
            XPNS reads every bill, checks the numbers and fills the Celeris reimbursement form, with the founder approving each
            one.
          </p>
          <div className="mt-8">
            <Demonstration />
          </div>
        </div>

        <div className="flex items-center justify-between text-[12.5px] text-white/50">
          <span className="rounded-md border border-white/[0.13] px-3.5 py-1.5 text-white/75">Celeris Venture Systems</span>
          <span>Bills are visible only to you and the founder.</span>
        </div>
      </section>

      <section className="flex items-center justify-center px-8 py-[52px]">
        <div className="page-enter w-full max-w-[364px]">
          <div className="mb-10 flex items-center gap-2.5 lg:hidden">
            <LogoMark size={32} />
            <span className="text-[15px] font-semibold tracking-[0.06em]">XPNS</span>
          </div>

          <h1 className="text-[26px] font-semibold tracking-[-0.02em] text-foreground">Sign in</h1>
          <p className="mt-1.5 text-[14.5px] text-muted">Access your XPNS expenses.</p>

          <form onSubmit={onSubmit} className="mt-8 space-y-4">
            <Field label="Email address">
              <Input
                type="email"
                autoComplete="username"
                inputMode="email"
                required
                value={email}
                onChange={(e) => { setEmail(e.target.value); }}
                placeholder="name@company.com"
                autoFocus
              />
            </Field>
            <Field label="Password">
              <PasswordInput
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => { setPassword(e.target.value); }}
                placeholder="Enter your password"
              />
            </Field>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => { setForgot((v) => !v); }}
                className="text-[13px] font-semibold text-accent hover:underline"
              >
                Forgot password?
              </button>
            </div>
            {forgot ? (
              <Notice tone="info">
                Passwords are managed by the founder. Ask them to reset yours; you&apos;ll get a new one to sign in with.
              </Notice>
            ) : null}
            {error ? <Notice tone="error">{error}</Notice> : null}
            <Button type="submit" busy={busy} className="h-[42px] w-full">
              Sign in
            </Button>
          </form>

          <p className="mt-6 text-center text-[13px] text-subtle">
            Don&apos;t have an account? <span className="font-semibold text-accent">Ask the founder</span>
          </p>
        </div>
      </section>
    </main>
  );
}
