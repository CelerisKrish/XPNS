import { STATUS_LABEL } from "@/lib/format";
const color = {
    draft: "text-muted bg-surface ring-line-strong",
    submitted: "text-foreground bg-[#e3eaf5] ring-[#b9c8dd]",
    sent_back: "text-[#9a5b00] bg-[#f6eedf] ring-[#e3cfa8]",
    approved: "text-[#14305e] bg-[#e8ebf1] ring-[#c3cad8]",
    rejected: "text-danger bg-[#f8ecea] ring-[#e8c4bf]",
    paid: "text-[#1e6b45] bg-[#eaf2ec] ring-[#c5dccd]",
};
/** How far along the claim is, drawn as a circle that fills up: empty, half, full, full with a tick. */
function Progress({ status }) {
    const ring = <circle cx="6" cy="6" r="4.75" fill="none" stroke="currentColor" strokeWidth="1.5"/>;
    return (<svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className="shrink-0">
      {ring}
      {status === "submitted" ? <path d="M6 1.25a4.75 4.75 0 0 1 0 9.5z" fill="currentColor"/> : null}
      {status === "approved" || status === "paid" ? <circle cx="6" cy="6" r="4.75" fill="currentColor"/> : null}
      {status === "paid" ? (<path d="m3.75 6.1 1.5 1.5 3-3.2" fill="none" stroke="white" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/>) : null}
      {status === "rejected" ? <path d="m4.2 4.2 3.6 3.6M7.8 4.2 4.2 7.8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round"/> : null}
      {status === "sent_back" ? <path d="M7.5 4.5H5v2.5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round"/> : null}
    </svg>);
}
export function StatusLabel({ status, small = false }) {
    return (<span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md font-semibold ring-1 ring-inset ${small ? "px-1.5 py-0.5 text-[11.5px]" : "px-2 py-1 text-[12.5px]"} ${color[status]}`}>
      <Progress status={status}/>
      {small && status === "submitted" ? <span title={STATUS_LABEL[status]}>Waiting</span> : STATUS_LABEL[status]}
    </span>);
}
