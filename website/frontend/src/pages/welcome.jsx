import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { mutate } from "swr";
import { useAuth } from "@/components/auth";
import { Logo, LogoLoader } from "@/components/brand/logo";
import { Button, Kbd } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { DeviceAccess } from "@/components/device-access";
import { CheckIcon } from "@/components/ui/icons";
import { Notice } from "@/components/ui/notice";
import { PasswordInput, PasswordStrength } from "@/components/ui/password";
import { useToast } from "@/components/ui/toast";
import { ApiError, api } from "@/lib/api";
const STEPS = [
    { title: "Welcome", note: "What XPNS does" },
    { title: "Your details", note: "As they appear on the form" },
    { title: "Your password", note: "Make it your own" },
    { title: "Camera and photos", note: "Snap or pick your bills" },
    { title: "You're set", note: "Tips for clean reading" },
];
/* ---------- Step 1: the three movements of a bill ---------- */
function FlowBill() {
    return (<div className="torn-edge rounded-t-md bg-paper px-4 pb-6 pt-3.5 font-mono text-[10.5px] text-ink/75 shadow-raised ring-1 ring-ink/5">
      <p className="text-center font-sans text-[11px] font-semibold tracking-[0.1em] text-ink">CAFE MADRAS</p>
      <div className="my-2.5 border-t border-dashed border-ink/25"/>
      {[
            ["Idli ×2", "120.00"],
            ["Coffee", "60.00"],
            ["GST 5%", "9.00"],
        ].map(([a, b]) => (<div key={a} className="flex justify-between py-px">
          <span>{a}</span>
          <span>{b}</span>
        </div>))}
      <div className="my-2 border-t border-dashed border-ink/25"/>
      <div className="flex justify-between font-sans text-[11px] font-semibold text-ink">
        <span>Total</span>
        <span className="tabular">₹189.00</span>
      </div>
    </div>);
}
function FlowReading() {
    const rows = [
        ["Paid to", "Cafe Madras"],
        ["Date", "05 Dec 2026"],
        ["Category", "Travel meals"],
        ["Amount", "₹189.00"],
    ];
    return (<div className="relative overflow-hidden rounded-lg border border-line bg-surface p-3.5 shadow-raised">
      <span aria-hidden="true" className="scan-line absolute inset-x-0 h-px bg-signal/70"/>
      {rows.map(([k, v]) => (<div key={k} className="flex items-center justify-between gap-3 border-b border-line py-1.5 text-[11.5px] last:border-0">
          <span className="shrink-0 whitespace-nowrap text-subtle">{k}</span>
          <span className="truncate font-medium">
            {v}
          </span>
        </div>))}
    </div>);
}
function FlowSheet() {
    return (<div className="overflow-hidden rounded-lg border border-line bg-surface text-[10.5px] shadow-raised">
      <div className="flex items-center gap-1.5 border-b border-line bg-sunken/60 px-3 py-1.5 text-[10px] text-muted">
        <span className="size-2 rounded-sm bg-success/70" aria-hidden="true"/>
        Reimbursement Form · Dec
      </div>
      {[
            ["03 Dec", "Cab to airport", "640.00"],
            ["05 Dec", "Cafe Madras", "189.00"],
            ["", "", ""],
        ].map(([d, p, a], i) => (<div key={i} className={`grid grid-cols-[46px_1fr_50px] whitespace-nowrap border-b border-line last:border-0 ${i === 1 ? "bg-accent-soft/70" : ""}`}>
          <span className="border-r border-line px-2 py-1.5 text-muted tabular">{d}</span>
          <span className="truncate border-r border-line px-2 py-1.5">{p}</span>
          <span className="px-2 py-1.5 text-right tabular">{a}</span>
        </div>))}
    </div>);
}
function WelcomeStep({ user }) {
    const first = user.full_name.split(" ")[0] ?? "";
    const admin = user.role === "admin";
    const stages = [
        { label: "Photograph", text: "Snap a bill or drop in a PDF.", art: <FlowBill /> },
        { label: "Check", text: "XPNS reads it. You confirm in seconds.", art: <FlowReading /> },
        {
            label: admin ? "Approve" : "Get paid",
            text: admin ? "You approve; the Excel fills itself." : "Once approved, it lands in your Excel.",
            art: <FlowSheet />,
        },
    ];
    return (<div>
      <h1 className="text-[32px] font-semibold leading-[1.08] tracking-[-0.03em] sm:text-[40px]">
        Welcome to XPNS, {first}.
      </h1>
      <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-muted">
        {admin
            ? "Your team sends bills; you approve them in one place. Every approved bill is written into the Celeris reimbursement form for you."
            : "No more typing bills into Excel. Photograph a bill, check what XPNS read, and send it. The reimbursement form fills itself."}
      </p>
      <ol className="mt-10 grid gap-5 xl:grid-cols-3">
        {stages.map((s, i) => (<li key={s.label} className="flex flex-col sm:flex-row sm:items-center sm:gap-6 xl:flex-col xl:items-stretch xl:gap-0">
            <div className="flex h-[196px] items-center justify-center rounded-xl border border-line bg-sunken/50 px-4 sm:w-[240px] sm:shrink-0 xl:w-auto">
              <div className="w-full max-w-[180px]">{s.art}</div>
            </div>
            <div><p className="mt-4 flex items-baseline gap-2 text-sm font-semibold sm:mt-0 xl:mt-4">
              <span className="text-xs font-medium text-subtle tabular">0{i + 1}</span>
              {s.label}
            </p>
            <p className="mt-1 text-sm leading-relaxed text-muted">{s.text}</p></div>
          </li>))}
      </ol>
    </div>);
}
/* ---------- Step 2: the form header, filled in ---------- */
function DetailsStep({ user }) {
    const cells = [
        ["Name", user.full_name],
        ["Designation", user.designation || "—"],
        ["Reporting manager", user.reporting_manager || "—"],
        ["Email", user.email],
    ];
    return (<div>
      <h1 className="text-[32px] font-semibold leading-[1.08] tracking-[-0.03em] sm:text-[40px]">Is this you?</h1>
      <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-muted">
        These details go at the top of every reimbursement form XPNS fills for you.
      </p>
      <div className="mt-10 max-w-xl overflow-hidden rounded-xl border border-line bg-surface shadow-raised">
        <div className="flex items-center justify-between border-b border-line bg-sunken/60 px-4 py-2.5">
          <span className="flex items-center gap-2 text-xs font-medium text-muted">
            <span className="size-2.5 rounded-sm bg-success/70" aria-hidden="true"/>
            Reimbursement Form_Celeris Ventures_{new Date().getFullYear()}.xlsx
          </span>
          <span className="text-[11px] text-subtle">Header</span>
        </div>
        <dl>
          {cells.map(([label, value]) => (<div key={label} className="grid grid-cols-[150px_1fr] border-b border-line text-sm last:border-0 sm:grid-cols-[180px_1fr]">
              <dt className="border-r border-line bg-sunken/30 px-4 py-3 text-muted">{label}</dt>
              <dd className="truncate px-4 py-3 font-medium">{value}</dd>
            </div>))}
        </dl>
      </div>
      <p className="mt-5 max-w-xl text-sm text-muted">
        {user.role === "admin"
            ? "You can change anyone's details, including yours, from People."
            : "Something wrong? Ask the founder to correct it. You can carry on meanwhile."}
      </p>
    </div>);
}
/* ---------- Step 3: a password only they know ---------- */
function PasswordStep({ admin, required, onDone }) {
    const toast = useToast();
    const [current, setCurrent] = useState("");
    const [next, setNext] = useState("");
    const [repeat, setRepeat] = useState("");
    const [error, setError] = useState(null);
    const [busy, setBusy] = useState(false);
    async function submit(event) {
        event.preventDefault();
        if (next !== repeat) {
            setError("The new passwords do not match.");
            return;
        }
        setBusy(true);
        setError(null);
        try {
            await api.post("/auth/password", { current_password: current, new_password: next });
            toast("Password changed.");
            await mutate("/auth/me");
            onDone();
        }
        catch (err) {
            setError(err instanceof ApiError ? err.message : "Could not change the password.");
        }
        finally {
            setBusy(false);
        }
    }
    return (<div>
      <h1 className="text-[32px] font-semibold leading-[1.08] tracking-[-0.03em] sm:text-[40px]">Make the password yours.</h1>
      <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-muted">
        {required
            ? "Your first password was set for you and others could guess it. Choose one only you know before you start; XPNS opens once it is saved."
            : <>
            {admin
                ? "If this password was shared while XPNS was being set up, replace it with one only you know."
                : "The founder set your first password, so they know it. Choose one only you know."}{" "}
            You can also do this later from your account menu.
          </>}
      </p>
      <form id="password-step" onSubmit={(e) => void submit(e)} className="mt-10 max-w-sm space-y-5">
        <Field label={admin ? "Current password" : "Password you were given"}>
          <PasswordInput autoComplete="current-password" required value={current} onChange={(e) => { setCurrent(e.target.value); }}/>
        </Field>
        <Field label="New password">
          <PasswordInput autoComplete="new-password" minLength={10} required value={next} onChange={(e) => { setNext(e.target.value); }}/>
          <PasswordStrength value={next}/>
        </Field>
        <Field label="Repeat new password" error={repeat && next !== repeat ? "Does not match yet." : null}>
          <PasswordInput autoComplete="new-password" minLength={10} required value={repeat} onChange={(e) => { setRepeat(e.target.value); }}/>
        </Field>
        {error ? <Notice tone="error">{error}</Notice> : null}
        <Button type="submit" busy={busy}>
          Save password and continue
        </Button>
      </form>
    </div>);
}
/* ---------- Step 4: habits that make reading accurate ---------- */
const TIPS = [
    {
        title: "Flat, on something dark",
        text: "A desk or a dark folder makes the edges easy to find.",
        art: (<svg viewBox="0 0 40 40" className="size-10" aria-hidden="true">
        <rect x="2" y="2" width="36" height="36" rx="6" fill="var(--brand-ink)"/>
        <rect x="12" y="8" width="16" height="24" rx="1" fill="var(--brand-paper)"/>
        <path d="M15 14h10M15 18h10M15 22h6" stroke="var(--brand-ink)" strokeOpacity=".35" strokeWidth="1.4" strokeLinecap="round"/>
      </svg>),
    },
    {
        title: "All four corners in view",
        text: "The total is usually at the bottom. Keep it in the frame.",
        art: (<svg viewBox="0 0 40 40" className="size-10" aria-hidden="true" fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round">
        <path d="M5 13V5h8M27 5h8v8M35 27v8h-8M13 35H5v-8"/>
        <rect x="13" y="11" width="14" height="18" rx="1" fill="var(--brand-paper)" stroke="var(--line-strong)" strokeWidth="1.2"/>
      </svg>),
    },
    {
        title: "No shadow, no glare",
        text: "Hold the phone straight above. Turn off the flash on shiny paper.",
        art: (<svg viewBox="0 0 40 40" className="size-10" aria-hidden="true" fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinecap="round">
        <circle cx="20" cy="20" r="6"/>
        <path d="M20 5v4M20 31v4M5 20h4M31 20h4M9.4 9.4l2.8 2.8M27.8 27.8l2.8 2.8M9.4 30.6l2.8-2.8M27.8 12.2l2.8-2.8"/>
      </svg>),
    },
    {
        title: "PDF when there is one",
        text: "Cab, flight and hotel PDFs are read exactly, with no guessing.",
        art: (<svg viewBox="0 0 40 40" className="size-10" aria-hidden="true">
        <path d="M10 4h14l8 8v24H10z" fill="var(--surface)" stroke="var(--line-strong)" strokeWidth="1.4" strokeLinejoin="round"/>
        <path d="M24 4v8h8" fill="none" stroke="var(--line-strong)" strokeWidth="1.4" strokeLinejoin="round"/>
        <rect x="6" y="20" width="20" height="10" rx="2" fill="var(--accent)"/>
        <text x="16" y="27.6" textAnchor="middle" fontSize="7" fontWeight="700" fill="white" fontFamily="Geist Variable, sans-serif">
          PDF
        </text>
      </svg>),
    },
];
function AccessStep() {
    return (<div>
      <h1 className="text-[32px] font-semibold leading-[1.08] tracking-[-0.03em] sm:text-[40px]">Camera and photos.</h1>
      <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-muted">
        Allow these two now, so adding a bill later is one tap: photograph it, or pick it from Google Photos or Files.
      </p>
      <div className="mt-8 max-w-2xl">
        <DeviceAccess />
      </div>
    </div>);
}
function ReadyStep({ user }) {
    return (<div>
      <h1 className="text-[32px] font-semibold leading-[1.08] tracking-[-0.03em] sm:text-[40px]">You're set.</h1>
      <p className="mt-3 max-w-lg text-[15px] leading-relaxed text-muted">
        Four habits that make XPNS read your bills right the first time.
      </p>
      <ul className="mt-10 grid max-w-2xl gap-x-8 gap-y-7 sm:grid-cols-2">
        {TIPS.map((tip) => (<li key={tip.title} className="flex gap-4">
            <div className="shrink-0">{tip.art}</div>
            <div>
              <p className="text-sm font-semibold">{tip.title}</p>
              <p className="mt-1 text-sm leading-relaxed text-muted">{tip.text}</p>
            </div>
          </li>))}
      </ul>
      <div className="mt-10 hidden max-w-2xl items-center gap-6 rounded-xl border border-line bg-surface px-5 py-4 text-sm text-muted md:flex">
        <span className="flex items-center gap-2">
          <Kbd className="text-foreground">N</Kbd> adds a bill
        </span>
        <span className="flex items-center gap-2">
          <Kbd className="text-foreground">Ctrl</Kbd>
          <Kbd className="text-foreground">K</Kbd> jumps anywhere{user.role === "admin" ? " or finds any bill" : ""}
        </span>
      </div>
    </div>);
}
/* ---------- The frame ---------- */
export default function WelcomePage() {
    const { user, loading } = useAuth();
    const navigate = useNavigate();
    const [step, setStep] = useState(0);
    const [finishing, setFinishing] = useState(false);
    const [skipped, setSkipped] = useState(false);
    useEffect(() => {
        if (!loading && !user)
            void navigate("/login", { replace: true });
    }, [loading, user, navigate]);
    if (!user) {
        return (<LogoLoader />);
    }
    const admin = user.role === "admin";
    const last = step === STEPS.length - 1;
    async function finish(to) {
        setFinishing(true);
        await api.post("/auth/onboarded").catch(() => undefined);
        await mutate("/auth/me");
        void navigate(to, { replace: true });
    }
    const forward = () => { setStep((s) => Math.min(s + 1, STEPS.length - 1)); };
    return (<div className="min-h-screen lg:grid lg:grid-cols-[minmax(320px,30%)_1fr]">
      {/* Progress rail */}
      <aside className="brand-panel relative hidden flex-col justify-between overflow-hidden px-10 py-10 text-white lg:flex">
        <div className="flex items-center gap-2.5">
          <Logo onDark/>
        </div>
        <ol className="relative space-y-1">
          <span aria-hidden="true" className="absolute bottom-6 left-[15px] top-6 w-px bg-white/[0.12]"/>
          {STEPS.map((s, i) => {
            const done = i < step;
            const current = i === step;
            return (<li key={s.title}>
                <button type="button" disabled={i > step} onClick={() => { setStep(i); }} className="relative flex w-full items-center gap-4 rounded-lg py-3 text-left disabled:cursor-default">
                  <span className={`relative z-10 flex size-[31px] shrink-0 items-center justify-center rounded-full border text-xs font-medium tabular transition-colors duration-300 ${current
                    ? "border-signal bg-[#15161b] text-white"
                    : done
                        ? "border-white/40 bg-ink text-white"
                        : "border-white/[0.15] bg-ink text-white/40"}`}>
                    {done && skipped && i === 2 ? "–" : done ? <CheckIcon width={14} height={14}/> : `0${String(i + 1)}`}
                  </span>
                  <span>
                    <span className={`block text-sm font-medium ${current ? "text-white" : done ? "text-white/75" : "text-white/40"}`}>
                      {s.title}
                    </span>
                    <span className={`block text-xs ${current ? "text-white/[0.68]" : "text-white/30"}`}>{s.note}</span>
                  </span>
                </button>
              </li>);
        })}
        </ol>
        <p className="text-xs leading-relaxed text-white/45">
          Celeris Venture Systems · internal
          <br />
          Only you and the founder see your bills.
        </p>
      </aside>

      {/* Content */}
      <div className="flex min-h-screen flex-col">
        <header className="flex items-center justify-between px-5 pt-5 sm:px-10 sm:pt-8 lg:justify-end">
          <Logo className="lg:hidden"/>
          {/* A first password must be replaced before XPNS opens, so skipping leads to that step. */}
          {user.must_change_password ? (step < 2 ? (<button type="button" onClick={() => { setStep(2); }} className="text-sm text-muted underline-offset-4 hover:text-foreground hover:underline">
              Skip to password
            </button>) : <span />) : (<button type="button" onClick={() => void finish(admin ? "/admin" : "/")} className="text-sm text-muted underline-offset-4 hover:text-foreground hover:underline">
              Skip intro
            </button>)}
        </header>

        {/* Phone progress */}
        <div className="mt-6 flex gap-1.5 px-5 sm:px-10 lg:hidden" aria-hidden="true">
          {STEPS.map((s, i) => (<span key={s.title} className={`h-1 flex-1 rounded-full transition-colors duration-300 ${i < step ? "bg-accent" : i === step ? "bg-signal" : "bg-line"}`}/>))}
        </div>

        <main className="flex flex-1 items-start px-5 py-10 sm:px-10 lg:items-center lg:px-16 xl:px-24">
          <div key={step} className="w-full max-w-3xl">
            <p className="mb-4 text-[13px] font-medium text-accent">
              Step {step + 1} of {STEPS.length}
            </p>
            {step === 0 ? <WelcomeStep user={user}/> : null}
            {step === 1 ? <DetailsStep user={user}/> : null}
            {step === 2 ? <PasswordStep admin={admin} required={user.must_change_password} onDone={() => {
                setSkipped(false);
                forward();
            }}/> : null}
            {step === 3 ? <AccessStep /> : null}
            {step === 4 ? <ReadyStep user={user}/> : null}
          </div>
        </main>

        <footer className="sticky bottom-0 flex items-center justify-between gap-3 border-t border-line bg-background/95 px-5 py-4 sm:px-10 lg:px-16 xl:px-24">
          <Button type="button" variant="ghost" onClick={() => { setStep((s) => Math.max(s - 1, 0)); }} className={step === 0 ? "invisible" : ""}>
            Back
          </Button>
          <div className="flex gap-2">
            {step === 2 && !user.must_change_password ? (<Button type="button" variant="secondary" onClick={() => {
                setSkipped(true);
                forward();
            }}>
                Later
              </Button>) : null}
            {last ? (<>
                <Button type="button" variant="secondary" busy={finishing} onClick={() => void finish(admin ? "/admin/people" : "/")} className="hidden sm:inline-flex">
                  {admin ? "Add my team" : "Go to my expenses"}
                </Button>
                <Button type="button" size="lg" busy={finishing} onClick={() => void finish(admin ? "/admin" : "/expenses/new")}>
                  {admin ? "Open approvals" : "Add my first bill"}
                </Button>
              </>) : step === 2 ? null : (<Button type="button" size="lg" onClick={forward}>
                Continue
              </Button>)}
          </div>
        </footer>
      </div>
    </div>);
}
