import { STATUS_LABEL } from "@/lib/format";
import type { ExpenseStatus } from "@/lib/types";

const color: Record<ExpenseStatus, string> = {
  draft: "text-muted",
  submitted: "text-foreground",
  sent_back: "text-warning",
  approved: "text-accent",
  rejected: "text-danger",
  paid: "text-success",
};

/** How far along the claim is, drawn as a circle that fills up: empty, half, full, full with a tick. */
function Progress({ status }: { status: ExpenseStatus }) {
  const ring = <circle cx="6" cy="6" r="4.75" fill="none" stroke="currentColor" strokeWidth="1.5" />;
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className="shrink-0">
      {ring}
      {status === "submitted" ? <path d="M6 1.25a4.75 4.75 0 0 1 0 9.5z" fill="currentColor" /> : null}
      {status === "approved" || status === "paid" ? <circle cx="6" cy="6" r="4.75" fill="currentColor" /> : null}
      {status === "paid" ? (
        <path d="m3.75 6.1 1.5 1.5 3-3.2" fill="none" stroke="white" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
      ) : null}
      {status === "rejected" ? <path d="m4.2 4.2 3.6 3.6M7.8 4.2 4.2 7.8" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" /> : null}
      {status === "sent_back" ? <path d="M7.5 4.5H5v2.5" fill="none" stroke="currentColor" strokeWidth="1.3" strokeLinecap="round" /> : null}
    </svg>
  );
}

export function StatusLabel({ status }: { status: ExpenseStatus }) {
  return (
    <span className={`inline-flex items-center gap-2 text-sm font-medium ${color[status]}`}>
      <Progress status={status} />
      {STATUS_LABEL[status]}
    </span>
  );
}
