import { useState, type SyntheticEvent } from "react";

import { Logo, LogoMark } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { Notice } from "@/components/ui/notice";
import { ApiError, api } from "@/lib/api";
import type { User } from "@/lib/types";

/** A drawn bill on the brand panel: what goes in, and the reimbursement row it becomes. */
function SampleBill() {
  const rows: [string, string][] = [
    ["Masala dosa ×2", "240.00"],
    ["Filter coffee ×2", "80.00"],
    ["CGST 2.5%", "8.00"],
    ["SGST 2.5%", "8.00"],
  ];
  return (
    <div className="relative mx-auto w-full max-w-[300px]" aria-hidden="true">
      <div className="torn-edge rounded-t-md bg-paper px-6 pb-9 pt-6 font-mono text-[12px] text-ink/80 shadow-[0_30px_60px_-30px_rgb(0_0_0/0.6)]">
        <p className="text-center font-sans text-[13px] font-semibold tracking-[0.12em] text-ink">VAISHALI RESTAURANT</p>
        <p className="mt-0.5 text-center text-[11px] text-ink/50">GSTIN 27AAPFU0939F1ZV</p>
        <div className="my-4 border-t border-dashed border-ink/25" />
        {rows.map(([item, amount]) => (
          <div key={item} className="flex justify-between py-0.5">
            <span>{item}</span>
            <span className="tabular">{amount}</span>
          </div>
        ))}
        <div className="my-3 border-t border-dashed border-ink/25" />
        <div className="flex justify-between font-sans text-[13px] font-semibold text-ink">
          <span>Grand total</span>
          <span className="tabular">₹336.00</span>
        </div>
      </div>
      <div className="absolute -bottom-12 -right-8 rounded-lg border border-white/10 bg-[#0d2621] px-3.5 py-2.5 text-[12px] text-paper shadow-xl">
        <p className="text-paper/55">Travel meals · 05 Dec</p>
        <p className="mt-0.5 font-medium tabular">₹336.00 → row 14</p>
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
      window.location.assign(user.role === "admin" ? "/admin" : "/");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not reach XPNS. Check your connection.");
      setBusy(false);
    }
  }

  return (
    <main className="grid min-h-screen lg:grid-cols-[1fr_minmax(480px,44%)]">
      <section className="relative hidden overflow-hidden bg-ink px-14 py-12 text-paper lg:flex lg:flex-col lg:justify-between">
        <div className="flex items-center gap-2.5">
          <LogoMark size={30} className="[--brand-ink:#f4efe4] [--brand-paper:#12312b]" />
          <span className="text-[17px] font-semibold tracking-[0.14em]">XPNS</span>
        </div>
        <SampleBill />
        <div>
          <p className="max-w-md text-[28px] font-semibold leading-[1.15] tracking-[-0.02em]">
            Photograph the bill.
            <br />
            <span className="text-paper/55">The reimbursement sheet fills itself.</span>
          </p>
          <p className="mt-4 text-sm text-paper/50">Celeris Venture Systems · internal</p>
        </div>
      </section>

      <section className="flex items-center justify-center px-5 py-12">
        <div className="w-full max-w-[360px]">
          <Logo className="mb-10 lg:hidden" />
          <h1 className="text-[26px] font-semibold tracking-[-0.02em]">Sign in</h1>
          <p className="mt-1.5 text-sm text-muted">Use the work email and password Celeris gave you.</p>

          <form onSubmit={onSubmit} className="mt-8 space-y-5">
            <Field label="Work email">
              <Input
                type="email"
                autoComplete="username"
                required
                value={email}
                onChange={(e) => { setEmail(e.target.value); }}
                autoFocus
              />
            </Field>
            <Field label="Password">
              <Input
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => { setPassword(e.target.value); }}
              />
            </Field>
            {error ? <Notice tone="error">{error}</Notice> : null}
            <Button type="submit" busy={busy} className="w-full">
              Sign in
            </Button>
          </form>
          <p className="mt-6 text-xs text-muted">Forgot your password? Ask the founder to reset it.</p>
        </div>
      </section>
    </main>
  );
}
