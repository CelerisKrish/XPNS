import { useEffect, useState, type ReactNode, type SyntheticEvent } from "react";

import { LogoMark } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { ArrowRightIcon, LockIcon, MailIcon } from "@/components/ui/icons";
import { Notice } from "@/components/ui/notice";
import { PasswordInput } from "@/components/ui/password";
import { ApiError, api } from "@/lib/api";
import type { User } from "@/lib/types";

/* ------------------------------------------------------------------ */
/* The brand panel's story: one bill, six stages, told in one card.    */
/* ------------------------------------------------------------------ */

const STAGES = ["Upload", "Reading", "Check", "Approval", "Excel", "Paid"] as const;
const STAGE_MS = 2600;

function Tick({ className = "text-white/45" }: { className?: string }) {
  return (
    <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true" className={`shrink-0 ${className}`}>
      <path d="m3 7.25 2.5 2.5L11 4.25" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Row({ k, v, end, delay = 0, typed = true }: { k: string; v: ReactNode; end?: ReactNode; delay?: number; typed?: boolean }) {
  return (
    <div className="border-t border-white/[0.08] py-[11px] first:border-t-0">
      <p className="text-[11px] text-white/45">{k}</p>
      <div className="mt-1 flex items-center justify-between gap-4">
        <span className={`${typed ? "type-in " : ""}text-[14.5px] font-medium tracking-[-0.005em] text-white`} style={typed ? { animationDelay: `${String(delay)}ms` } : undefined}>
          {v}
        </span>
        {end}
      </div>
    </div>
  );
}

const READ: [string, string][] = [
  ["Paid to", "Vaishali Restaurant"],
  ["GSTIN", "27AAPFU0939F1ZV"],
  ["Category", "Travel meals"],
  ["Amount", "₹336.00"],
];

/** What the card shows at each stage. Each scene is its own small, honest picture of the step. */
function Scene({ stage }: { stage: number }) {
  if (stage === 0) {
    return (
      <div className="py-4">
        <div className="flex items-center justify-between text-[13px]">
          <span className="text-white/80">Uploading from phone camera</span>
          <span className="text-white/45 tabular">1.2 MB</span>
        </div>
        <div className="mt-3 h-[3px] overflow-hidden rounded-full bg-white/10">
          <span className="grow-x block h-full rounded-full bg-signal" style={{ animationDuration: "2s" }} />
        </div>
        <p className="mt-4 text-[12.5px] leading-relaxed text-white/50">
          A photo or a PDF. Long bills can be added in more than one picture.
        </p>
      </div>
    );
  }
  if (stage === 1 || stage === 2) {
    const checking = stage === 2;
    return (
      <div>
        {READ.map(([k, v], i) => (
          <Row
            key={k}
            k={k}
            v={v}
            typed={!checking}
            delay={200 + i * 320}
            end={
              k === "Amount" ? (
                checking ? (
                  <span className="fade-in flex items-center gap-1.5 text-[12px] text-white/60">
                    <Tick className="text-signal" /> 4 items add up
                  </span>
                ) : (
                  <span className="text-[12px] text-white/35">Adding up…</span>
                )
              ) : checking ? (
                <Tick />
              ) : null
            }
          />
        ))}
      </div>
    );
  }
  if (stage === 3) {
    return (
      <div className="py-3">
        <Row k="Sent by" v="Asha Verma · Product Engineer" end={<Tick />} />
        <Row k="Approved by" v="Meera Founder" end={<span className="text-[12px] text-white/45 tabular">05 Dec, 6:10 pm</span>} delay={250} />
        <div className="border-t border-white/[0.08] pt-3">
          <svg viewBox="0 0 160 30" className="h-7 w-36 text-white/70" aria-hidden="true">
            <path
              className="draw-line"
              d="M4 22c10-14 18-16 20-8s-4 10 2 4 10-12 14-6-2 10 6 6 12-14 18-6 6 8 14 2 14-6 22-4 18 2 30-2"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
            />
          </svg>
        </div>
      </div>
    );
  }
  if (stage === 4) {
    const rows: [string, string, string, boolean][] = [
      ["03 Dec", "Cab to airport", "640.00", false],
      ["05 Dec", "Vaishali Restaurant", "336.00", true],
      ["06 Dec", "Hotel stay, Pune", "4,120.00", false],
    ];
    return (
      <div className="py-3">
        <div className="overflow-hidden rounded-md border border-white/10 text-[12.5px]">
          <div className="grid grid-cols-[64px_1fr_80px] bg-white/[0.05] text-[11px] text-white/45">
            <span className="px-2.5 py-1.5">Date</span>
            <span className="border-l border-white/10 px-2.5 py-1.5">Paid to</span>
            <span className="border-l border-white/10 px-2.5 py-1.5 text-right">Travel meals</span>
          </div>
          {rows.map(([d, p, a, hit], i) => (
            <div
              key={d}
              className={`grid grid-cols-[64px_1fr_80px] border-t border-white/10 ${hit ? "fade-in bg-signal/[0.12] text-white" : "text-white/55"}`}
              style={hit ? { animationDelay: "300ms" } : undefined}
            >
              <span className="px-2.5 py-1.5 tabular">{d}</span>
              <span className="truncate border-l border-white/10 px-2.5 py-1.5">{p}</span>
              <span className="border-l border-white/10 px-2.5 py-1.5 text-right tabular">{i === 2 ? "—" : a}</span>
            </div>
          ))}
        </div>
        <p className="mt-3 text-[12.5px] text-white/50">Row 14 of the December sheet, under Travel meals.</p>
      </div>
    );
  }
  return (
    <div className="py-4">
      <div className="flex items-baseline justify-between">
        <span className="text-[13px] text-white/60">Reimbursed to Asha</span>
        <span className="text-[26px] font-semibold tracking-[-0.02em] text-white tabular">₹336.00</span>
      </div>
      <div className="mt-3 flex items-center justify-between border-t border-white/[0.08] pt-3 text-[12.5px]">
        <span className="text-white/45">UPI reference</span>
        <span className="text-white/80 tabular">4417 2091 8830</span>
      </div>
    </div>
  );
}

function Story() {
  const [stage, setStage] = useState(1);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      setStage((s) => (s + 1) % STAGES.length);
    }, STAGE_MS);
    return () => { window.clearInterval(timer); };
  }, []);

  return (
    <div className="relative w-full max-w-[480px]" aria-hidden="true">
      {/* The bill itself, tucked behind the card. */}
      <div className="absolute -right-10 -top-[150px] w-[168px] rotate-[6deg] xl:-right-24">
        <div className="torn-edge relative overflow-hidden rounded-t-[5px] bg-[#f7f4ec] px-4 pb-7 pt-4 font-mono text-[9.5px] leading-[1.55] text-[#2b3335]/75 shadow-[0_30px_60px_-24px_rgb(0_0_0/0.65)]">
          {stage === 1 ? <span className="scan-line absolute inset-x-0 h-[2px] bg-signal/80" /> : null}
          <p className="text-center font-sans text-[10px] font-semibold tracking-[0.1em] text-[#13201f]">VAISHALI</p>
          <p className="text-center text-[8.5px] text-[#2b3335]/50">FC Road, Pune</p>
          <div className="my-2 border-t border-dashed border-[#2b3335]/25" />
          {[
            ["Masala dosa ×2", "240.00"],
            ["Filter coffee ×2", "80.00"],
            ["CGST 2.5%", "8.00"],
            ["SGST 2.5%", "8.00"],
          ].map(([a, b]) => (
            <div key={a} className="flex justify-between">
              <span>{a}</span>
              <span>{b}</span>
            </div>
          ))}
          <div className="my-2 border-t border-dashed border-[#2b3335]/25" />
          <div className="flex justify-between font-sans text-[10px] font-semibold text-[#13201f]">
            <span>TOTAL</span>
            <span>₹336.00</span>
          </div>
        </div>
      </div>

      <div className="relative overflow-hidden rounded-xl border border-white/[0.13] bg-[#0e2b32] shadow-[0_24px_60px_-28px_rgb(0_0_0/0.8)]">
        <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
          <span className="flex items-center gap-2 font-mono text-[12px] text-white/70">
            <svg width="14" height="14" viewBox="0 0 14 14" fill="none" stroke="currentColor" strokeWidth="1.2">
              <path d="M3 1.5h5.5L11 4v8.5H3z" />
              <path d="M8.5 1.5V4H11" />
            </svg>
            vaishali-bill.jpg
          </span>
          <span className="text-[12px] text-white/40 tabular">05 Dec · 13:42</span>
        </div>
        <div key={stage} className="fade-in min-h-[236px] px-4 pb-1">
          <Scene stage={stage} />
        </div>
      </div>

      <div className="mt-5">
        <div className="flex gap-1.5">
          {STAGES.map((s, i) => (
            <span
              key={s}
              className={`h-[3px] flex-1 rounded-full transition-colors duration-500 ${
                i < stage ? "bg-white/40" : i === stage ? "bg-signal" : "bg-white/[0.12]"
              }`}
            />
          ))}
        </div>
        <div className="mt-2.5 flex justify-between text-[12.5px]">
          <span className="text-white/75">{STAGES[stage]}</span>
          <span className="text-white/40 tabular">
            Stage {stage + 1} of {STAGES.length}
          </span>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */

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
      <section className="brand-panel relative hidden flex-col justify-between overflow-hidden p-[52px] text-white lg:flex">
        <div className="flex items-center gap-2.5">
          <LogoMark size={32} className="[--brand-ink:#ffffff] [--brand-paper:#0b2429]" />
          <span className="text-[15px] font-semibold tracking-[0.06em]">XPNS</span>
        </div>

        <div className="max-w-[480px]">
          <h2 className="text-[36px] font-semibold leading-[1.12] tracking-[-0.028em]">
            From paper bill to Excel,
            <br />
            <span className="text-white/55">without typing a thing.</span>
          </h2>
          <p className="mt-4 max-w-[380px] text-[15px] leading-relaxed text-white/[0.62]">
            XPNS reads every bill, checks the numbers and fills the Celeris reimbursement form. The founder approves each one.
          </p>
          <div className="mt-20">
            <Story />
          </div>
        </div>

        <div className="flex items-center justify-between gap-6 text-[12.5px] text-white/45">
          <span>© {new Date().getFullYear()} Celeris Venture Systems</span>
          <span>Bills are visible only to you and the founder.</span>
        </div>
      </section>

      <section className="relative flex flex-col px-6 py-8 sm:px-10">
        <div className="flex items-center justify-between lg:justify-end">
          <span className="flex items-center gap-2.5 lg:hidden">
            <LogoMark size={30} />
            <span className="text-[15px] font-semibold tracking-[0.06em]">XPNS</span>
          </span>
          <span className="text-[13px] text-subtle">
            Need access? <span className="font-medium text-foreground">Ask the founder</span>
          </span>
        </div>

        <div className="flex flex-1 items-center justify-center py-12">
          <div className="page-enter w-full max-w-[380px]">
            <h1 className="text-[28px] font-semibold tracking-[-0.025em] text-foreground">Sign in</h1>
            <p className="mt-1.5 text-[14.5px] text-muted">Welcome back. Your bills are waiting where you left them.</p>

            <form onSubmit={onSubmit} className="mt-9 space-y-5">
              <Field label="Email address">
                <span className="relative block">
                  <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-subtle">
                    <MailIcon width={17} height={17} />
                  </span>
                  <Input
                    type="email"
                    autoComplete="username"
                    inputMode="email"
                    required
                    value={email}
                    onChange={(e) => { setEmail(e.target.value); }}
                    placeholder="name@company.com"
                    className="h-11 pl-10"
                    autoFocus
                  />
                </span>
              </Field>
              <Field label="Password">
                <PasswordInput
                  leading={<LockIcon width={17} height={17} />}
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => { setPassword(e.target.value); }}
                  placeholder="Enter your password"
                  className="h-11"
                />
              </Field>
              <div className="-mt-1 flex justify-end">
                <button
                  type="button"
                  onClick={() => { setForgot((v) => !v); }}
                  aria-expanded={forgot}
                  className="text-[13px] font-medium text-accent underline-offset-4 hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              {forgot ? (
                <Notice tone="info">
                  The founder manages passwords. Ask them to reset yours and you&apos;ll get a new one to sign in with.
                </Notice>
              ) : null}
              {error ? <Notice tone="error">{error}</Notice> : null}
              <Button type="submit" busy={busy} size="lg" className="group w-full">
                Sign in
                <ArrowRightIcon width={16} height={16} className="transition-transform duration-200 group-hover:translate-x-0.5" />
              </Button>
            </form>

            <div className="mt-10 flex items-center gap-3 text-[12.5px] text-subtle">
              <span className="h-px flex-1 bg-line" />
              <span>Signed in for 12 hours on this device</span>
              <span className="h-px flex-1 bg-line" />
            </div>
          </div>
        </div>

        <p className="text-center text-[12px] text-subtle lg:text-right">Celeris Venture Systems · internal tool</p>
      </section>
    </main>
  );
}
