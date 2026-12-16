import { useEffect, useState } from "react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/field";
import { LockIcon, MailIcon } from "@/components/ui/icons";
import { Notice } from "@/components/ui/notice";
import { PasswordInput } from "@/components/ui/password";
import { ApiError, api } from "@/lib/api";
import { announceAccount } from "@/lib/account-channel";
import { needsDeviceSetup } from "@/lib/device-access";
import { afterSignIn } from "@/lib/next";
/* ------------------------------------------------------------------ */
/* The brand panel: one bill and the row of the company form it        */
/* became. A still picture, no animation. Synthetic demo figures.      */
/* ------------------------------------------------------------------ */
const SHEET = [
    ["12", "02 Dec", "Meru Cabs", ""],
    ["13", "03 Dec", "Hotel Saffron", ""],
    ["14", "05 Dec", "Vaishali Restaurant", "336.00"],
    ["15", "06 Dec", "Cafe Madras", "520.00"],
    ["16", "", "", ""],
];
function Exhibit() {
    return (<figure aria-label="A restaurant bill for ₹336 and row 14 of the December sheet it filled">
      <div className="flex items-start gap-6">
      {/* The bill as photographed. */}
      <div className="w-[196px] shrink-0 -rotate-2" aria-hidden="true">
        <div className="torn-edge bg-paper px-5 pb-7 pt-4 font-mono text-[11px] leading-[1.55] text-ink/80">
          <p className="text-center font-sans text-[12px] font-semibold tracking-[0.1em] text-ink">VAISHALI</p>
          <p className="text-center text-[10px] text-ink/55">FC Road, Pune · 05/12/2026</p>
          <div className="my-2.5 border-t border-dashed border-ink/25"/>
          {[
            ["Masala dosa ×2", "240.00"],
            ["Filter coffee ×2", "80.00"],
            ["CGST 2.5%", "8.00"],
            ["SGST 2.5%", "8.00"],
        ].map(([a, b]) => (<div key={a} className="flex justify-between gap-3">
              <span>{a}</span>
              <span>{b}</span>
            </div>))}
          <div className="my-2.5 border-t border-dashed border-ink/25"/>
          <div className="flex justify-between font-semibold text-ink">
            <span>TOTAL</span>
            <span>₹336.00</span>
          </div>
        </div>
      </div>
      {/* The December sheet, running out to the panel's edge. */}
      <div className="-mr-16 mt-8 min-w-0 flex-1 border-y border-white/20 bg-white/[0.04] font-mono text-[12px] text-white/70" aria-hidden="true">
        <div className="grid grid-cols-[30px_64px_minmax(0,1fr)_96px] border-b border-white/20 font-sans text-[12px] font-semibold text-white/80">
          <span className="px-2 py-1.5 text-right text-white/50">#</span>
          <span className="border-l border-white/15 px-2 py-1.5">Date</span>
          <span className="border-l border-white/15 px-2 py-1.5">Paid to</span>
          <span className="whitespace-nowrap border-l border-white/15 px-2 py-1.5 text-right">Travel meals</span>
        </div>
        {SHEET.map(([n, d, p, amount]) => {
            const hit = n === "14";
            return (<div key={n} className={`grid grid-cols-[30px_64px_minmax(0,1fr)_96px] border-b border-white/10 last:border-b-0 ${hit ? "bg-signal/15 text-white shadow-[inset_3px_0_0_var(--signal)]" : ""}`}>
                <span className="px-2 py-1.5 text-right text-white/45">{n}</span>
                <span className="whitespace-nowrap border-l border-white/10 px-2 py-1.5">{d}</span>
                <span className="truncate border-l border-white/10 px-2 py-1.5 font-sans">{p}</span>
                <span className="border-l border-white/10 px-2 py-1.5 text-right">{amount}</span>
              </div>);
        })}
      </div>
      </div>
      <figcaption className="mt-3 text-[12px] text-white/70">
        Row 14 of the December sheet, under Travel meals. The founder approved it on 05 Dec.
      </figcaption>
    </figure>);
}
/* ------------------------------------------------------------------ */
export default function LoginPage() {
    const nextParam = new URLSearchParams(window.location.search).get("next");
    // Already signed in (a bookmark of this page, the Back button): go straight in.
    useEffect(() => {
        let gone = false;
        void api.get("/auth/me").then((me) => {
            if (!gone && me?.id && me.onboarded && !me.must_change_password)
                window.location.replace(afterSignIn(me, nextParam));
        }, () => undefined);
        return () => { gone = true; };
    }, [nextParam]);
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    const [forgot, setForgot] = useState(false);
    async function onSubmit(event) {
        event.preventDefault();
        setBusy(true);
        setError(null);
        try {
            const { user } = await api.post("/auth/login", { email, password });
            // Other open XPNS tabs now belong to this person; they switch over instead of mixing two people.
            announceAccount(user.id);
            const home = afterSignIn(user, nextParam);
            // New to XPNS: the welcome (it includes camera and photos). New to this phone or
            // browser: the camera and photos step first, then home.
            const next = !user.onboarded ? "/welcome" : (await needsDeviceSetup()) ? `/device?next=${encodeURIComponent(home)}` : home;
            window.location.assign(next);
        }
        catch (err) {
            setError(err instanceof ApiError ? err.message : "Could not reach XPNS. Check your connection.");
            setBusy(false);
        }
    }
    return (<main className="flex min-h-screen flex-col bg-surface lg:grid lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      {/* Phones: the brand on navy at the top, the form on a sheet that rises over it. */}
      <header className="brand-panel px-6 pb-14 pt-10 text-white lg:hidden">
        <Logo onDark/>
        <p className="mt-10 max-w-[19rem] font-display text-[24px] font-semibold leading-[1.25] tracking-[-0.015em]">
          Send a photo of the bill. It comes back as a row in the Celeris expense form.
        </p>
      </header>
      <section className="brand-panel relative hidden flex-col justify-between overflow-hidden px-16 pb-10 pt-12 text-white lg:flex">
        <div className="flex items-center gap-2.5">
          <Logo onDark/>
        </div>

        <div>
          <h2 className="max-w-[620px] text-[44px] font-semibold leading-[1.12]">
            Send a photo of the bill. It comes back as a row in the Celeris expense form.
          </h2>
          <p className="mt-4 max-w-[460px] text-[16px] text-white/75">
            XPNS reads the payee, date, amount and GSTIN, checks them against the bill, and the founder approves each one before it goes into the Excel.
          </p>
          <div className="mt-10">
            <Exhibit />
          </div>
        </div>

        <div className="flex items-center justify-between gap-6 text-[12px] text-white/60">
          <span>© {new Date().getFullYear()} Celeris Venture Systems</span>
          <span>Bills are visible only to you and the founder.</span>
        </div>
      </section>

      <section className="app-canvas relative -mt-6 flex flex-1 flex-col rounded-t-[22px] px-6 py-8 sm:px-10 lg:mt-0 lg:rounded-none">
        <div className="flex flex-1 items-start justify-start py-6 sm:pl-4 lg:items-center lg:py-12 lg:pl-12">
          <div className="w-full max-w-[380px]">
            <h1 className="text-[28px] font-semibold text-foreground">Sign in</h1>
            <p className="mt-1.5 text-[14px] text-muted">Use the email the founder set up for you.</p>

            <form onSubmit={onSubmit} className="mt-9 space-y-5">
              <Field label="Email address">
                <span className="relative block">
                  <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-subtle">
                    <MailIcon width={17} height={17}/>
                  </span>
                  <Input type="email" autoComplete="username" inputMode="email" required value={email} onChange={(e) => { setEmail(e.target.value); }} placeholder="name@company.com" className="h-11 pl-10" autoFocus/>
                </span>
              </Field>
              <Field label="Password">
                <PasswordInput leading={<LockIcon width={17} height={17}/>} autoComplete="current-password" required value={password} onChange={(e) => { setPassword(e.target.value); }} placeholder="Enter your password" className="h-11"/>
              </Field>
              <div className="-mt-1 flex justify-end">
                <button type="button" onClick={() => { setForgot((v) => !v); }} aria-expanded={forgot} className="text-[13px] font-medium text-accent underline-offset-4 hover:underline">
                  Forgot password?
                </button>
              </div>
              {forgot ? (<Notice tone="info">
                  The founder manages passwords. Ask them to reset yours and you&apos;ll get a new one to sign in with.
                </Notice>) : null}
              {error ? <Notice tone="error">{error}</Notice> : null}
              <Button type="submit" busy={busy} size="lg" className="w-full">
                Sign in
              </Button>
            </form>

            <p className="mt-6 text-[12px] text-muted">You stay signed in for 12 hours on this device.</p>
          </div>
        </div>

        <p className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[12px] text-muted lg:justify-start">
          <span>Celeris Venture Systems · internal tool</span>
          <a href="/terms" className="font-medium text-foreground/80 underline-offset-4 hover:underline">Terms</a>
          <a href="/privacy" className="font-medium text-foreground/80 underline-offset-4 hover:underline">Privacy</a>
        </p>
      </section>
    </main>);
}
