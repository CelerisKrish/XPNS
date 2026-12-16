import { useEffect, useRef, useState } from "react";
import { useUser } from "@/components/auth";
import { CategoryGlyph, CategoryTile } from "@/components/expense/category-icon";
import { StatusLabel } from "@/components/status-label";
import { Button, ButtonLink } from "@/components/ui/button";
import { CameraIcon, CheckCircleIcon, DraftIcon, HomeIcon, InboxIcon, PlusIcon, ReceiptIcon, SheetIcon, UploadIcon, UserIcon, UsersIcon, WalletIcon } from "@/components/ui/icons";

/* ---------- Pictures: small, true-to-life pieces of the app ---------- */

function Panel({ children, className = "" }) {
    return <div className={`w-full max-w-[280px] rounded-xl border border-line bg-surface p-3 shadow-raised ${className}`}>{children}</div>;
}

function AddArt() {
    const choices = [
        { Icon: CameraIcon, label: "Take a photo" },
        { Icon: UploadIcon, label: "Choose from gallery" },
        { Icon: DraftIcon, label: "Pick a PDF" },
    ];
    return (<div className="flex w-full max-w-[280px] flex-col items-center gap-4">
      <Panel className="p-1.5">
        {choices.map(({ Icon, label }) => (<div key={label} className="flex items-center gap-3 rounded-lg px-2.5 py-2 text-[13px] font-medium">
            <span className="flex size-8 items-center justify-center rounded-lg bg-accent-soft text-brand-blue"><Icon width={17} height={17}/></span>
            {label}
          </div>))}
      </Panel>
      <div className="grid w-full grid-cols-5 items-end rounded-xl border border-line bg-surface px-1 pb-2 pt-1 text-[10px] text-muted shadow-card">
        {[HomeIcon, ReceiptIcon, null, InboxIcon, UserIcon].map((Icon, i) => Icon ? (<span key={i} className="flex justify-center pb-1"><Icon width={18} height={18}/></span>) : (<span key={i} className="flex justify-center">
            <span className="btn-primary flex size-10 -translate-y-2 items-center justify-center rounded-full ring-4 ring-accent-soft"><PlusIcon width={20} height={20}/></span>
          </span>))}
      </div>
    </div>);
}

function CheckArt() {
    const rows = [
        ["Paid to", "Cafe Madras"],
        ["Date", "15 Dec 2026"],
        ["Amount", "₹357.00"],
    ];
    return (<Panel>
      {rows.map(([k, v]) => (<div key={k} className="flex items-center justify-between gap-3 border-b border-line px-1 py-2 text-[12.5px]">
          <span className="text-subtle">{k}</span>
          <span className="font-medium tabular">{v}</span>
        </div>))}
      <div className="flex items-center justify-between gap-3 px-1 py-2 text-[12.5px]">
        <span className="text-subtle">Category</span>
        <span className="flex items-center gap-1.5 font-medium" style={{ color: "#b25e1f" }}><CategoryGlyph category="travel_meals" size={14}/><span className="text-foreground">Travel meals</span></span>
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <span className="flex h-8 items-center justify-center rounded-lg border border-line text-[12px] font-semibold">Save draft</span>
        <span className="btn-primary flex h-8 items-center justify-center rounded-lg text-[12px] font-semibold">Send for approval</span>
      </div>
    </Panel>);
}

function StatusArt() {
    const steps = [
        ["draft", "Not sent yet"],
        ["submitted", "With the founder"],
        ["approved", "Goes into your Excel form"],
        ["paid", "Money has reached you"],
    ];
    return (<Panel className="p-4">
      <ol className="relative space-y-3.5">
        <span aria-hidden="true" className="absolute bottom-2 left-[5.5px] top-2 w-px bg-line"/>
        {steps.map(([status, note]) => (<li key={status} className="relative flex items-center justify-between gap-3 bg-surface">
            <StatusLabel status={status}/>
            <span className="text-[12px] text-muted">{note}</span>
          </li>))}
      </ol>
    </Panel>);
}

function SentBackArt() {
    return (<Panel className="p-4">
      <div className="flex items-center gap-3">
        <CategoryTile category="hotel" size={36}/>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-semibold">Hotel Sai Palace</p>
          <StatusLabel status="sent_back" small/>
        </div>
        <span className="text-[13px] font-semibold tabular">₹2,688.00</span>
      </div>
      <div className="mt-3 rounded-lg bg-[#fdf0e6] px-3 py-2 text-[12px] leading-snug text-[#7c2d12]">
        <span className="font-semibold">Founder:</span> Please add the GST invoice, not the card slip.
      </div>
    </Panel>);
}

function AlertArt() {
    const notes = [
        { Icon: WalletIcon, tile: "bg-[#e7f6ec] text-[#15803d]", title: "Bill paid", body: "Hotel Sai Palace · ₹2,688.00", time: "2 min ago" },
        { Icon: CheckCircleIcon, tile: "bg-[#e3f4fb] text-[#0a7fb0]", title: "Bill approved", body: "Demo Cabs · ₹450.00", time: "1 h ago" },
    ];
    return (<Panel className="p-1.5">
      {notes.map(({ Icon, tile, title, body, time }) => (<div key={title} className="flex items-start gap-3 rounded-lg px-2.5 py-2.5">
          <span className={`flex size-8 shrink-0 items-center justify-center rounded-lg ${tile}`}><Icon width={16} height={16}/></span>
          <span className="min-w-0 flex-1">
            <span className="flex justify-between gap-2 text-[12.5px] font-semibold">{title}<span className="font-normal text-subtle">{time}</span></span>
            <span className="block truncate text-[12px] text-muted">{body}</span>
          </span>
        </div>))}
    </Panel>);
}

function MonthArt() {
    return (<div className="claim-card relative w-full max-w-[280px] overflow-hidden rounded-xl p-4 text-white">
      <p className="text-[11.5px] text-white/60">Claimed in December 2026</p>
      <p className="mt-2 text-[26px] font-medium leading-none tabular">₹3,140.00</p>
      <div className="mt-4 flex justify-between text-[11.5px]"><span className="text-white/60">Budget ₹5,000.00</span><span className="font-semibold">63% used</span></div>
      <span className="mt-1.5 block h-1 overflow-hidden rounded-full bg-white/15"><span className="bar-fill block h-full w-[63%] rounded-full bg-white"/></span>
    </div>);
}

function DownloadArt() {
    const files = [
        { Icon: SheetIcon, label: "Company Excel form", ext: ".xlsx", note: "Approved and paid bills, with photos" },
        { Icon: DraftIcon, label: "Claim PDF", ext: ".pdf", note: "A statement, then every bill" },
        { Icon: ReceiptIcon, label: "JSON", ext: ".json", note: "Every bill shown, for accounts" },
    ];
    return (<Panel className="p-1.5">
      {files.map(({ Icon, label, ext, note }) => (<div key={label} className="flex items-center gap-3 rounded-lg px-2.5 py-2">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-sunken text-muted"><Icon width={16} height={16}/></span>
          <span className="min-w-0 flex-1">
            <span className="block text-[12.5px] font-semibold">{label}</span>
            <span className="block truncate text-[11.5px] text-muted">{note}</span>
          </span>
          <span className="font-mono text-[11px] text-subtle">{ext}</span>
        </div>))}
    </Panel>);
}

function ApproveArt() {
    return (<Panel className="p-4">
      <div className="flex items-center gap-3">
        <CategoryTile category="travel_domestic" size={36}/>
        <div className="min-w-0 flex-1">
          <p className="truncate text-[13px] font-semibold">Demo Cabs</p>
          <p className="text-[12px] text-muted">Asha Verma · 14 Dec</p>
        </div>
        <span className="text-[13px] font-semibold tabular">₹450.00</span>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2 text-[12px] font-semibold">
        <span className="flex h-8 items-center justify-center rounded-lg border border-danger/25 text-danger">Reject</span>
        <span className="flex h-8 items-center justify-center rounded-lg border border-line">Send back</span>
        <span className="btn-primary flex h-8 items-center justify-center rounded-lg">Approve</span>
      </div>
    </Panel>);
}

function WaitingArt() {
    const bills = [
        ["travel_domestic", "Demo Cabs", "Asha Verma", "₹450.00"],
        ["food_on_job", "Udupi Tadka", "Rohan Mehta", "₹513.00"],
    ];
    return (<Panel className="p-1.5">
      {bills.map(([category, shop, who, amount]) => (<div key={shop} className="flex items-center gap-3 rounded-lg px-2.5 py-2.5">
          <CategoryTile category={category} size={34}/>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[12.5px] font-semibold">{shop}</span>
            <span className="block text-[11.5px] text-muted">{who}</span>
          </span>
          <span className="text-right">
            <span className="block text-[12.5px] font-semibold tabular">{amount}</span>
            <StatusLabel status="submitted" small/>
          </span>
        </div>))}
    </Panel>);
}

function PaidArt() {
    return (<Panel className="p-4">
      <p className="text-[12px] text-subtle">Payment reference (UTR)</p>
      <p className="mt-1 rounded-lg border border-line px-3 py-2 font-mono text-[12.5px]">UTR 4021 7781 0093</p>
      <div className="mt-3 flex items-center justify-between">
        <StatusLabel status="paid"/>
        <span className="text-[12px] text-muted">Asha is told at once</span>
      </div>
    </Panel>);
}

function PeopleArt() {
    const people = [
        ["Asha Verma", 82, "#ffc45c"],
        ["Rohan Mehta", 41, "#5fd49a"],
    ];
    return (<Panel className="p-4">
      {people.map(([name, pct, colour]) => (<div key={name} className="py-1.5">
          <div className="flex justify-between text-[12.5px]"><span className="font-medium">{name}</span><span className="tabular text-muted">{pct}%</span></div>
          <span className="mt-1.5 block h-1.5 overflow-hidden rounded-full bg-sunken"><span className="bar-fill block h-full rounded-full" style={{ width: `${String(pct)}%`, background: colour }}/></span>
        </div>))}
      <div className="mt-2 flex items-center gap-2 text-[12px] font-semibold text-brand-blue"><UsersIcon width={15} height={15}/> Add a person</div>
    </Panel>);
}

/* ---------- The steps ---------- */

const EMPLOYEE = [
    { title: "Add a bill", art: <AddArt />, text: "Tap + in the middle of the bottom bar. Take a photo of the bill, choose one from your gallery, or pick a PDF.", tip: "Keep the whole bill in the frame, flat and in good light. One bill per photo." },
    { title: "Check what XPNS read", art: <CheckArt />, text: "XPNS reads the shop, date, amount and category for you. Correct anything that's wrong, then tap Send for approval.", tip: "Not ready yet? Save it as a draft and send it later from Bills." },
    { title: "Follow your bill", art: <StatusArt />, text: "Every bill shows where it stands, in Bills and on the bill itself. You can open any bill to see its photo and its history.", tip: "Approved bills can't be changed: they are locked into your claim." },
    { title: "When a bill comes back", art: <SentBackArt />, text: "If a founder sends a bill back, their reason is written on it. Open the bill, fix what they asked, and send it again.", tip: "Sent-back bills stay in Bills until you send them again." },
    { title: "Alerts on your phone", art: <AlertArt />, text: "XPNS tells you the moment a bill is approved, paid or sent back, even when the app is closed. The Alerts tab keeps every one.", tip: "Tap an alert to open that bill." },
    { title: "Your month at a glance", art: <MonthArt />, text: "Home shows what you claimed this month and how much of your budget it used: green, amber near the limit, red when over.", tip: "Use the arrows beside the month to look at earlier months." },
    { title: "Download your claim", art: <DownloadArt />, text: "In Bills, tap Download. The Excel form and the claim PDF hold your approved and paid bills, each with a photo of the bill.", tip: "Bills still waiting for approval are not in the Excel or PDF yet. JSON lists every bill you can see." },
];

const FOUNDER = [
    { title: "Bills waiting for you", art: <WaitingArt />, text: "The Approvals tab lists every bill sent to you. Open one to see its photo beside what was typed in.", tip: "Bills whose photo matches what was claimed can be approved right from the list." },
    { title: "Approve, send back or reject", art: <ApproveArt />, text: "Approve a correct bill. Send one back with a reason when something needs fixing. Reject a bill that shouldn't be paid.", tip: "The person is told at once, on their phone." },
    { title: "Mark bills paid", art: <PaidArt />, text: "Once the money is transferred, open the bill and mark it paid with the payment reference.", tip: "Paid bills show on everyone's Home and in their claim PDF." },
    { title: "People and budgets", art: <PeopleArt />, text: "In People, add your team and set each person's monthly budget. Bars turn amber near the limit and red over it.", tip: "Insights shows spending by month, person and category." },
    { title: "Download a claim", art: <DownloadArt />, text: "In Bills, pick a person, then Download. You get their Excel form and claim PDF with every bill's photo, or JSON for accounts.", tip: "Your own bills work the same way as everyone else's." },
];

/** How XPNS works: one step at a time, with Back and Next, a swipe on phones, or the arrow keys. */
export default function GuidePage() {
    const user = useUser();
    const admin = user.role === "admin";
    const steps = admin ? FOUNDER : EMPLOYEE;
    const [at, setAt] = useState(0);
    const startX = useRef(null);
    const last = at === steps.length - 1;
    const go = (i) => { setAt(Math.max(0, Math.min(steps.length - 1, i))); };
    useEffect(() => {
        const onKey = (e) => {
            if (e.target instanceof HTMLElement && e.target.closest("input, textarea, select"))
                return;
            if (e.key === "ArrowRight")
                setAt((i) => Math.min(steps.length - 1, i + 1));
            if (e.key === "ArrowLeft")
                setAt((i) => Math.max(0, i - 1));
        };
        document.addEventListener("keydown", onKey);
        return () => { document.removeEventListener("keydown", onKey); };
    }, [steps.length]);
    return (<div className="mx-auto max-w-4xl">
      <div className="mb-5 hidden md:block">
        <h1 className="text-[28px] font-semibold tracking-[-0.015em]">How XPNS works</h1>
        <p className="mt-1.5 text-[14px] text-muted">{admin ? "Approving, paying and keeping track, for founders." : "From a paper bill to money in your account."}</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-[220px_minmax(0,1fr)]">
        <ol className="hidden space-y-1 lg:block" aria-label="Steps">
          {steps.map((s, i) => (<li key={s.title}>
              <button type="button" onClick={() => { go(i); }} aria-current={i === at ? "step" : undefined} className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-[13.5px] transition-colors ${i === at ? "bg-accent-soft font-semibold text-brand-blue" : "text-muted hover:bg-sunken hover:text-foreground"}`}>
                <span className={`flex size-6 shrink-0 items-center justify-center rounded-full text-[11.5px] tabular ${i < at ? "bg-brand-blue text-white" : i === at ? "border border-brand-blue" : "border border-line-strong"}`}>{i + 1}</span>
                {s.title}
              </button>
            </li>))}
        </ol>

        <section aria-live="polite" className="min-w-0 overflow-hidden rounded-2xl border border-line bg-surface shadow-card" onTouchStart={(e) => { startX.current = e.touches[0]?.clientX ?? null; }} onTouchEnd={(e) => {
            if (startX.current === null)
                return;
            const dx = (e.changedTouches[0]?.clientX ?? startX.current) - startX.current;
            if (dx < -50)
                go(at + 1);
            if (dx > 50)
                go(at - 1);
            startX.current = null;
        }}>
          <div className="flex gap-1.5 px-5 pt-5" aria-hidden="true">
            {steps.map((s, i) => (<span key={s.title} className={`h-1 flex-1 rounded-full transition-colors duration-300 ${i <= at ? "bg-brand-blue" : "bg-line"}`}/>))}
          </div>
          {/* Every step sits in the same grid cell and only the current one shows, so the card
              is always as tall as its tallest step and the buttons below never move. */}
          <div className="grid">
            {steps.map((st, i) => (<div key={st.title} aria-hidden={i !== at} className={`[grid-area:1/1] ${i === at ? "guide-in" : "invisible"}`}>
                <div className="mx-5 mt-5 flex h-[236px] items-center justify-center overflow-hidden rounded-xl bg-[linear-gradient(180deg,#f6f6f8,#ececf0)] px-5">
                  {st.art}
                </div>
                <div className="px-5 pt-5 md:px-6">
                  <p className="text-[12.5px] font-semibold text-brand-blue">Step {i + 1} of {steps.length}</p>
                  <h2 className="mt-1 text-[21px] font-semibold tracking-[-0.01em]">{st.title}</h2>
                  <p className="mt-2 text-[14.5px] leading-relaxed text-foreground/85">{st.text}</p>
                  <p className="mt-3 rounded-lg bg-sunken/70 px-3.5 py-2.5 text-[13px] leading-relaxed text-muted">{st.tip}</p>
                </div>
              </div>))}
          </div>
          <div className="mt-5 grid grid-cols-2 gap-3 border-t border-line px-5 py-4">
            <Button type="button" variant="secondary" onClick={() => { go(at - 1); }} disabled={at === 0} className="w-full">
              Back
            </Button>
            {last ? (<ButtonLink to={admin ? "/admin" : "/expenses/new"} className="w-full">{admin ? "Open approvals" : "Add a bill"}</ButtonLink>) : (<Button type="button" onClick={() => { go(at + 1); }} className="w-full">
                Next
              </Button>)}
          </div>
        </section>
      </div>
    </div>);
}
