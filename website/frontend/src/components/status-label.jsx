import { STATUS_LABEL } from "@/lib/format";
/**
 * Where a bill stands, as a banking app shows a payment: the word in its colour beside a small
 * ring that fills as the claim moves on. No box around it, so a list of bills reads as text.
 */
const TONE = {
    draft: "text-muted",
    submitted: "text-[#a35c00]",
    sent_back: "text-[#c2410c]",
    approved: "text-[#1f5fd1]",
    rejected: "text-danger",
    paid: "text-[#15803d]",
};
/** Empty (draft), half (waiting), full (approved), full with a tick (paid); a cross or a turn-back arrow. */
function Progress({ status, size }) {
    const ring = <circle cx="6" cy="6" r="4.75" fill="none" stroke="currentColor" strokeWidth="1.5"/>;
    return (<svg width={size} height={size} viewBox="0 0 12 12" aria-hidden="true" className="shrink-0">
      {ring}
      {status === "submitted" ? <path d="M6 1.25a4.75 4.75 0 0 1 0 9.5z" fill="currentColor"/> : null}
      {status === "approved" || status === "paid" ? <circle cx="6" cy="6" r="4.75" fill="currentColor"/> : null}
      {status === "approved" ? <circle cx="6" cy="6" r="1.6" fill="white"/> : null}
      {status === "paid" ? (<path d="m3.75 6.1 1.5 1.5 3-3.2" fill="none" stroke="white" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/>) : null}
      {status === "rejected" ? <path d="m4.2 4.2 3.6 3.6M7.8 4.2 4.2 7.8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/> : null}
      {status === "sent_back" ? <path d="M7.5 4.5H5v2.5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/> : null}
    </svg>);
}
export function StatusLabel({ status, small = false }) {
    return (<span className={`inline-flex items-center gap-1.5 whitespace-nowrap font-semibold ${small ? "text-[12px]" : "text-[13px]"} ${TONE[status] ?? "text-muted"}`}>
      <Progress status={status} size={small ? 11 : 12}/>
      {small && status === "submitted" ? <span title={STATUS_LABEL[status]}>Waiting</span> : STATUS_LABEL[status]}
    </span>);
}
