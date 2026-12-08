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

export function StatusLabel({ status }: { status: ExpenseStatus }) {
  return <span className={`text-sm font-medium ${color[status]}`}>{STATUS_LABEL[status]}</span>;
}
