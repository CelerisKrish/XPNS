import { Link } from "react-router";
import { StatusLabel } from "@/components/status-label";
import { Money } from "@/components/ui/money";
import { CATEGORY_LABEL, formatDate, formatMoney } from "@/lib/format";
export function ExpenseTable({ expenses, showOwner = false, actions, }) {
    return (<>
      <ul className="divide-y divide-line sm:hidden">
        {expenses.map((e) => (<li key={e.id} className="px-5 py-4">
            <div className="flex items-start justify-between gap-3">
              <Link to={`/expenses/${e.id}`} className="min-w-0 font-medium">
                <span className="block truncate">{e.paid_to}</span>
                <span className="block text-xs font-normal text-muted">
                  {formatDate(e.bill_date)} · {CATEGORY_LABEL[e.category]}
                  {showOwner ? ` · ${e.owner_name}` : ""}
                </span>
              </Link>
              <span className="shrink-0 text-right font-semibold">
                <Money value={e.amount_inr}/>
                {e.currency !== "INR" ? (<span className="block text-xs font-normal text-muted">{formatMoney(e.amount_original, e.currency)}</span>) : null}
              </span>
            </div>
            {e.possible_duplicate_of ? <p className="mt-1 text-xs text-danger">Possible duplicate</p> : null}
            <div className="mt-3 flex items-center justify-between gap-3">
              <StatusLabel status={e.status}/>
              {actions ? actions(e) : null}
            </div>
          </li>))}
      </ul>
      <div className="hidden overflow-x-auto sm:block">
        <table className="w-full min-w-[720px] text-sm">
          <thead>
            <tr className="border-b border-line bg-sunken/70 text-left font-display text-[10.5px] font-bold uppercase tracking-[0.12em] text-subtle">
              <th className="py-3 pl-5 pr-4 font-medium">Date</th>
              {showOwner ? <th className="px-4 py-3 font-medium">Person</th> : null}
              <th className="px-4 py-3 font-medium">Paid to</th>
              <th className="px-4 py-3 font-medium">Category</th>
              <th className="px-4 py-3 font-medium">Trip</th>
              <th className="px-4 py-3 text-right font-medium">Amount</th>
              <th className="px-4 py-3 font-medium">Status</th>
              {actions ? <th className="px-4 py-3"/> : null}
            </tr>
          </thead>
          <tbody>
            {expenses.map((e) => (<tr key={e.id} className="group relative border-b border-line transition-colors duration-200 last:border-0 hover:bg-[#f5f8ff]">
                <td className="relative whitespace-nowrap py-3.5 pl-5 pr-4 text-muted tabular">
                  <span aria-hidden="true" className="bg-gradient-brand absolute inset-y-2 left-0 w-[3px] origin-center scale-y-0 rounded-r-full transition-transform duration-200 group-hover:scale-y-100"/>
                  {formatDate(e.bill_date)}
                </td>
                {showOwner ? <td className="px-4 py-3">{e.owner_name}</td> : null}
                <td className="px-4 py-3">
                  <Link to={`/expenses/${String(e.id)}`} className="font-semibold after:absolute after:inset-0 group-hover:text-brand-blue">
                    {e.paid_to}
                  </Link>
                  {e.description ? <span className="block text-xs text-muted">{e.description}</span> : null}
                  {e.possible_duplicate_of ? <span className="block text-xs text-danger">Possible duplicate</span> : null}
                  {!e.bill_available ? <span className="block text-xs text-muted">No bill</span> : null}
                </td>
                <td className="px-4 py-3">{CATEGORY_LABEL[e.category]}</td>
                <td className="px-4 py-3 text-muted">{e.trip_name ?? "—"}</td>
                <td className="whitespace-nowrap px-4 py-3 text-right font-medium">
                  <Money value={e.amount_inr}/>
                  {e.currency !== "INR" ? (<span className="block text-xs font-normal text-muted">{formatMoney(e.amount_original, e.currency)}</span>) : null}
                </td>
                <td className="px-4 py-3">
                  <StatusLabel status={e.status}/>
                </td>
                {actions ? <td className="relative z-10 whitespace-nowrap py-3 pl-4 pr-5 text-right">{actions(e)}</td> : null}
              </tr>))}
          </tbody>
        </table>
      </div>
    </>);
}
