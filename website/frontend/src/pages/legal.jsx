import { Link, useLocation } from "react-router";
import { Logo } from "@/components/brand/logo";

/*
 * The terms of use and the privacy notice. Written from how XPNS actually works and from what
 * Celeris agreed before it was built (docs/DECISIONS.md): who sees what, who approves, what goes
 * into the company form, and which outside services handle data. Change a fact in the app,
 * change it here too.
 */
const UPDATED = "16 December 2026";

function Section({ title, children }) {
    return (<section className="border-t border-line pt-6">
      <h2 className="text-[17px] font-semibold tracking-[-0.01em]">{title}</h2>
      <div className="mt-3 space-y-3 text-[14.5px] leading-relaxed text-foreground/85 [&_li]:pl-1 [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5">{children}</div>
    </section>);
}

function LegalLayout({ title, intro, children }) {
    const { pathname } = useLocation();
    const tab = (to, label) => (<Link to={to} replace aria-current={pathname === to ? "page" : undefined} className={`rounded-lg px-3 py-1.5 text-[13.5px] font-semibold transition-colors ${pathname === to ? "bg-accent-soft text-brand-blue" : "text-muted hover:text-foreground"}`}>
        {label}
      </Link>);
    return (<div className="min-h-screen bg-background">
      <header className="nav-surface">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-5">
          <Link to="/" aria-label="Open XPNS"><Logo onDark/></Link>
          <Link to="/" className="text-[13.5px] font-medium text-white/80 hover:text-white">Open XPNS</Link>
        </div>
      </header>
      <main className="page-enter mx-auto max-w-3xl px-5 pb-16 pt-8">
        <nav className="mb-6 flex gap-1" aria-label="Policies">
          {tab("/terms", "Terms of use")}
          {tab("/privacy", "Privacy")}
        </nav>
        <h1 className="text-[28px] font-semibold tracking-[-0.015em]">{title}</h1>
        <p className="mt-1 text-[13px] text-subtle">Last updated {UPDATED}</p>
        <p className="mt-4 text-[15px] leading-relaxed text-foreground/85">{intro}</p>
        <div className="mt-8 space-y-8">{children}</div>
        <p className="mt-10 rounded-xl border border-line bg-surface px-5 py-4 text-[13.5px] leading-relaxed text-muted">
          Questions about these terms or your data: ask a founder of Celeris Venture Systems. Where Celeris's own employment terms or
          expense policy say something different, they apply.
        </p>
      </main>
    </div>);
}

export function TermsPage() {
    return (<LegalLayout title="Terms of use" intro="XPNS is Celeris Venture Systems' own app for claiming back money you spent on company work. By signing in you agree to use it as set out here.">
      <Section title="Who can use XPNS">
        <p>XPNS is for Celeris staff only. There is no sign-up: a founder creates each login with your company email. Keep your password to yourself and change the first one you are given. A founder can switch a login off, for example when someone leaves Celeris.</p>
        <p>You stay signed in for 12 hours on a device. Changing your password signs you out everywhere else.</p>
      </Section>
      <Section title="What you can claim">
        <ul>
          <li>Only real expenses you paid for Celeris work, within Celeris's expense policy.</li>
          <li>Each bill once. XPNS warns about bills that look like ones already claimed.</li>
          <li>Bills in another currency are converted at the rate on the bill's date. You can correct the rate before you send the bill.</li>
          <li>Your monthly budget is a guide. Going over it does not block a bill; the founder decides.</li>
        </ul>
      </Section>
      <Section title="Bills must be genuine">
        <p>Upload the bill exactly as you received it: a photo, a screenshot of a UPI payment, or the PDF. Do not edit, combine or make up bills. XPNS keeps a fingerprint of every file, so any later change to a bill is detected and shown on the claim. It also checks each bill and shows the founders how likely it is to be altered.</p>
        <p>Claiming for a false or altered bill is misconduct, handled under Celeris's policies.</p>
      </Section>
      <Section title="How a claim moves">
        <ul>
          <li><strong>Draft</strong>: saved, not sent. Only drafts can be deleted.</li>
          <li><strong>Waiting</strong>: sent to the founders. Only a founder approves.</li>
          <li><strong>Sent back</strong>: a founder asked for a change; the reason is on the bill. Fix it and send it again.</li>
          <li><strong>Rejected</strong>: will not be paid.</li>
          <li><strong>Approved</strong>: goes into your Celeris reimbursement form. From here the bill is locked and cannot be edited or deleted.</li>
          <li><strong>Paid</strong>: a founder transferred the money and recorded the payment reference.</li>
        </ul>
        <p>Approval is not payment. A bill is paid when a founder marks it paid.</p>
      </Section>
      <Section title="Reading bills automatically">
        <p>XPNS reads the shop, date, amount, tax details and category from each bill. Reading can be wrong. You are responsible for checking what it read before you send a bill.</p>
      </Section>
      <Section title="Downloads">
        <p>The Excel form and the claim PDF contain your approved and paid bills, with a picture of each bill. The JSON file lists the bills you can see. These files contain company and personal information: keep them inside Celeris.</p>
      </Section>
      <Section title="Availability">
        <p>XPNS is provided as it is, for internal use. After a quiet spell it can take up to a minute to open. Celeris does not promise it will always be available. If XPNS is down, tell a founder.</p>
      </Section>
      <Section title="Changes">
        <p>Celeris may change these terms. The date at the top shows when they last changed.</p>
      </Section>
    </LegalLayout>);
}

export function PrivacyPage() {
    return (<LegalLayout title="Privacy" intro="What XPNS keeps about you, who can see it, which outside services handle it, and how long it stays. XPNS is run by Celeris Venture Systems for its own staff.">
      <Section title="What XPNS keeps">
        <ul>
          <li><strong>Your account</strong>: name, company email, designation, reporting manager (printed on the reimbursement form) and role.</li>
          <li><strong>Your bills</strong>: the photo or file, what was read from it (shop, date, amounts, GSTIN, items), category, trip, currency and rate, and any notes.</li>
          <li><strong>The record of each bill</strong>: who sent, approved, sent back, rejected or paid it, and when, with the payment reference.</li>
          <li><strong>Your devices</strong>: if you turn on alerts, a token that lets XPNS send notifications to that phone or browser.</li>
          <li><strong>Signing in</strong>: a session cookie on your device for 12 hours. Failed sign-in attempts are counted for a short time to stop password guessing.</li>
        </ul>
        <p>XPNS has no adverts, no tracking and no analytics. Your data is not sold.</p>
      </Section>
      <Section title="Who can see it">
        <ul>
          <li><strong>You</strong> see only your own bills.</li>
          <li><strong>The founders</strong> see, approve, filter and download everyone's bills once they are sent. Your drafts stay private to you. Founders also see an automatic score of how likely a bill is to be altered; you do not.</li>
          <li><strong>No one else at Celeris</strong> sees your bills through XPNS.</li>
        </ul>
      </Section>
      <Section title="Outside services">
        <ul>
          <li><strong>Render</strong> (Singapore) runs the XPNS server.</li>
          <li><strong>MongoDB Atlas</strong> stores the database and the bill files, privately.</li>
          <li><strong>Google Gemini</strong> reads every photo and scanned PDF of a bill, so that picture is sent to Google. Digital PDFs, Word, Excel and email bills are read on the XPNS server, and go to Gemini only when that reading fails its checks. XPNS uses Gemini's free tier, under which Google may use what it receives to improve its products and people at Google may review it. Do not upload anything that is not part of the bill.</li>
          <li><strong>Google Firebase</strong> delivers alerts to the Android app: the alert's text and your device's token.</li>
          <li><strong>GitHub</strong> keeps an encrypted copy of the database each day for up to 90 days, so data can be restored after a failure. It cannot be read without a passphrase held by the founders.</li>
          <li><strong>A public currency-rate service</strong> is asked for exchange rates. It receives only currencies and dates, nothing about you.</li>
        </ul>
      </Section>
      <Section title="How it is protected">
        <ul>
          <li>Every connection is encrypted (HTTPS).</li>
          <li>Passwords are stored only as a salted scrypt hash; nobody can read them, including the founders.</li>
          <li>The sign-in cookie cannot be read by scripts on the page.</li>
          <li>Each bill file has a fingerprint (SHA-256), so any change after upload shows up.</li>
        </ul>
      </Section>
      <Section title="How long it stays">
        <p>Bills that were sent, and their records, are kept as Celeris's financial records. A draft you delete is removed with its photo. If your login is switched off, your past claims stay on record. Daily backups are kept for up to 90 days.</p>
      </Section>
      <Section title="Your choices">
        <ul>
          <li>Download your bills at any time from Bills (JSON lists everything you can see).</li>
          <li>Correct a bill until it is approved. For your name or designation, ask a founder.</li>
          <li>Turn alerts off in your phone's settings, and allow or deny the camera and photos whenever you like.</li>
          <li>Ask a founder for a copy of your data, or to correct or erase it, as India's Digital Personal Data Protection Act, 2023 allows. Records Celeris must keep by law, such as paid claims, may have to stay.</li>
        </ul>
      </Section>
    </LegalLayout>);
}
