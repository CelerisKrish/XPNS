import { useState, type SyntheticEvent } from "react";

import { Logo, LogoMark } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { ArrowRightIcon } from "@/components/ui/icons";
import { Notice } from "@/components/ui/notice";
import { PasswordInput } from "@/components/ui/password";
import { ApiError, api } from "@/lib/api";
import type { User } from "@/lib/types";

/**
 * The brand panel's demonstration: a paper bill is read, and its line appears in the reimbursement form.
 * Pure CSS motion; with reduced motion everything simply shows at once.
 */
function Demonstration() {
  const rows: [string, string][] = [
    ["Masala dosa ×2", "240.00"],
    ["Filter coffee ×2", "80.00"],
    ["CGST 2.5%", "8.00"],
    ["SGST 2.5%", "8.00"],
  ];
  const fields: [string, string][] = [
    ["Paid to", "Vaishali Restaurant"],
    ["Date", "05 Dec 2026"],
    ["Category", "Travel meals"],
    ["GSTIN", "27AAPFU0939F1ZV"],
  ];
  return (
    <div className="relative mx-auto flex w-full max-w-[560px] items-center gap-5 xl:gap-6" aria-hidden="true">
      <div className="relative w-[200px] shrink-0 -rotate-[2.5deg] xl:w-[240px]">
        <div className="torn-edge relative overflow-hidden rounded-t-md bg-paper px-5 pb-9 pt-5 font-mono text-[11px] text-ink/80 shadow-[0_40px_70px_-30px_rgb(0_0_0/0.7)]">
          <span className="scan-line absolute inset-x-0 h-[2px] bg-[#7fb8a4] shadow-[0_0_0_4px_rgb(127_184_164/0.15)]" />
          <p className="whitespace-nowrap text-center font-sans text-[11px] font-semibold tracking-[0.08em] text-ink xl:text-[12px] xl:tracking-[0.12em]">VAISHALI RESTAURANT</p>
          <p className="mt-0.5 text-center text-[10px] text-ink/50">FC Road, Pune · GSTIN 27AAPFU0939F1ZV</p>
          <div className="my-3.5 border-t border-dashed border-ink/25" />
          {rows.map(([item, amount]) => (
            <div key={item} className="flex justify-between py-0.5">
              <span>{item}</span>
              <span className="tabular">{amount}</span>
            </div>
          ))}
          <div className="my-3 border-t border-dashed border-ink/25" />
          <div className="flex justify-between font-sans text-[12px] font-semibold text-ink">
            <span>Grand total</span>
            <span className="tabular">₹336.00</span>
          </div>
          <p className="mt-3 text-center text-[10px] text-ink/45">05/12/2026 13:42 · UPI</p>
        </div>
      </div>

      <div className="stagger min-w-0 flex-1 space-y-3">
        <div className="rounded-xl border border-white/10 bg-white/[0.04] p-4">
          <p className="mb-2.5 text-[11px] font-medium uppercase tracking-[0.14em] text-paper/45">Read from the bill</p>
          {fields.map(([k, v], i) => (
            <div key={k} className="flex items-baseline justify-between gap-3 border-b border-white/[0.07] py-1.5 text-[12.5px] last:border-0">
              <span className="shrink-0 whitespace-nowrap text-paper/45">{k}</span>
              <span className="type-in truncate font-medium text-paper" style={{ animationDelay: `${String(500 + i * 300)}ms` }}>
                {v}
              </span>
            </div>
          ))}
          <div className="mt-3 flex items-baseline justify-between border-t border-white/15 pt-3">
            <span className="text-[12.5px] text-paper/45">Amount</span>
            <span className="type-in text-[20px] font-semibold tracking-[-0.02em] text-paper tabular" style={{ animationDelay: "1800ms" }}>
              ₹336.00
            </span>
          </div>
        </div>
        <div className="flex items-center gap-3 rounded-xl border border-white/10 bg-[#0d2621] px-4 py-3 text-[12.5px] text-paper">
          <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-[#2f7d5a]/30 text-[#8fd0b3]">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.5">
              <rect x="1.5" y="1.5" width="11" height="11" rx="1.5" />
              <path d="M1.5 5h11M1.5 9h11M5.5 5v7.5" />
            </svg>
          </span>
          <span className="min-w-0 flex-1">
            <span className="block text-paper/50">Reimbursement form · December</span>
            <span className="block font-medium">Row 14 filled</span>
          </span>
          <span className="text-paper/40 tabular">F14</span>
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
    <main className="grid min-h-screen lg:grid-cols-[1fr_minmax(460px,40%)]">
      <section className="relative hidden overflow-hidden bg-ink px-14 py-12 text-paper lg:flex lg:flex-col lg:justify-between">
        {/* Faint ledger rules, like the paper the form is printed on. */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-[0.035] [background-image:repeating-linear-gradient(to_bottom,transparent_0_31px,#f4efe4_31px_32px)]"
        />
        <div className="relative flex items-center gap-2.5">
          <LogoMark size={30} className="[--brand-ink:#f4efe4] [--brand-paper:#12312b]" />
          <span className="text-[17px] font-semibold tracking-[0.14em]">XPNS</span>
        </div>
        <div className="relative">
          <Demonstration />
        </div>
        <div className="relative flex items-end justify-between gap-10">
          <p className="max-w-md text-[30px] font-semibold leading-[1.12] tracking-[-0.025em]">
            Photograph the bill.
            <br />
            <span className="text-paper/50">The reimbursement form fills itself.</span>
          </p>
          <dl className="hidden shrink-0 gap-8 text-sm xl:flex">
            <div>
              <dt className="text-paper/45">Typing</dt>
              <dd className="mt-1 font-medium">None</dd>
            </div>
            <div>
              <dt className="text-paper/45">Excel</dt>
              <dd className="mt-1 font-medium">Filled for you</dd>
            </div>
          </dl>
        </div>
      </section>

      <section className="flex flex-col px-5 py-8 sm:px-10">
        <div className="flex items-center justify-between lg:justify-end">
          <Logo className="lg:hidden" />
          <span className="text-xs text-muted">Celeris Venture Systems</span>
        </div>

        <div className="flex flex-1 items-center justify-center py-12">
          <div className="page-enter w-full max-w-[380px]">
            <h1 className="text-[32px] font-semibold leading-tight tracking-[-0.03em]">Welcome back</h1>
            <p className="mt-2 text-[15px] text-muted">Sign in with the work email and password Celeris gave you.</p>

            <form onSubmit={onSubmit} className="mt-9 space-y-5">
              <Field label="Work email">
                <Input
                  type="email"
                  autoComplete="username"
                  inputMode="email"
                  required
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); }}
                  placeholder="name@company.com"
                  className="h-11"
                  autoFocus
                />
              </Field>
              <Field label="Password">
                <PasswordInput
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => { setPassword(e.target.value); }}
                  className="h-11"
                />
              </Field>
              {error ? <Notice tone="error">{error}</Notice> : null}
              <Button type="submit" size="lg" busy={busy} className="group w-full">
                Sign in
                <ArrowRightIcon width={17} height={17} className="transition-transform duration-200 group-hover:translate-x-0.5" />
              </Button>
            </form>

            <div className="mt-8 border-t border-line pt-6 text-sm text-muted">
              <p>
                <span className="font-medium text-foreground">New here?</span> There is no sign-up. The founder creates your account
                and sends you your first password.
              </p>
              <p className="mt-2">Forgot your password? Ask the founder to reset it.</p>
            </div>
          </div>
        </div>

        <p className="text-center text-xs text-subtle lg:text-right">Your bills are visible only to you and the founder.</p>
      </section>
    </main>
  );
}
