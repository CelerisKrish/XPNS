import { STATUS_LABEL } from "@/lib/format";
const color = {
    draft: "text-muted bg-sunken ring-line-strong/60",
    submitted: "text-[#0277b0] bg-[#e3f6fd] ring-[#b4e6f9]",
    sent_back: "text-[#b45f08] bg-[#fff3e2] ring-[#f9d9ad]",
    approved: "text-[#2a55d6] bg-[#ebf0ff] ring-[#c8d6fd]",
    rejected: "text-danger bg-[#ffeeec] ring-[#f9c9c4]",
    paid: "text-[#0b8456] bg-[#e5f7ef] ring-[#b6e6cf]",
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
export function StatusLabel({ status }) {
    return (<span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-1 text-[12.5px] font-semibold ring-1 ring-inset ${color[status]}`}>
      <Progress status={status}/>
      {STATUS_LABEL[status]}
    </span>);
}
