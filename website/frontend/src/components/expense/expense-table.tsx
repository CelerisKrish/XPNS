import { Link } from "react-router";
import type { ReactNode } from "react";

import { StatusLabel } from "@/components/status-label";
import { CATEGORY_LABEL, formatDate, formatINR, formatMoney } from "@/lib/format";
import type { Expense } from "@/lib/types";

export function ExpenseTable({
  expenses,
  showOwner = false,
  actions,
}: {
  expenses: Expense[];
  showOwner?: boolean;
  actions?: (expense: Expense) => ReactNode;
}) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-sm">
        <thead>
          <tr className="border-b border-line text-left text-xs uppercase tracking-wide text-muted">
            <th className="px-4 py-2.5 font-medium">Date</th>
            {showOwner ? <th className="px-4 py-2.5 font-medium">Person</th> : null}
            <th className="px-4 py-2.5 font-medium">Paid to</th>
            <th className="px-4 py-2.5 font-medium">Category</th>
            <th className="px-4 py-2.5 font-medium">Trip</th>
            <th className="px-4 py-2.5 text-right font-medium">Amount</th>
            <th className="px-4 py-2.5 font-medium">Status</th>
            {actions ? <th className="px-4 py-2.5" /> : null}
          </tr>
        </thead>
        <tbody>
          {expenses.map((e) => (
            <tr key={e.id} className="border-b border-line last:border-0 hover:bg-background/60">
              <td className="whitespace-nowrap px-4 py-3 tabular">{formatDate(e.bill_date)}</td>
              {showOwner ? <td className="px-4 py-3">{e.owner_name}</td> : null}
              <td className="px-4 py-3">
                <Link to={`/expenses/${e.id}`} className="font-medium hover:text-accent hover:underline">
                  {e.paid_to}
                </Link>
                {e.description ? <span className="block text-xs text-muted">{e.description}</span> : null}
                {e.possible_duplicate_of ? <span className="block text-xs text-danger">Possible duplicate</span> : null}
                {!e.bill_available ? <span className="block text-xs text-muted">No bill</span> : null}
              </td>
              <td className="px-4 py-3">{CATEGORY_LABEL[e.category]}</td>
              <td className="px-4 py-3 text-muted">{e.trip_name ?? "—"}</td>
              <td className="whitespace-nowrap px-4 py-3 text-right tabular">
                {formatINR(e.amount_inr)}
                {e.currency !== "INR" ? (
                  <span className="block text-xs text-muted">{formatMoney(e.amount_original, e.currency)}</span>
                ) : null}
              </td>
              <td className="px-4 py-3">
                <StatusLabel status={e.status} />
              </td>
              {actions ? <td className="whitespace-nowrap px-4 py-3 text-right">{actions(e)}</td> : null}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
