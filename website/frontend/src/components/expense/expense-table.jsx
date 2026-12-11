import { Link } from "react-router";
import { BillCheckWord } from "@/components/expense/bill-check";
import { RiskWord } from "@/components/expense/bill-risk";
import { StatusLabel } from "@/components/status-label";
import { BriefcaseIcon } from "@/components/ui/icons";
import { Money } from "@/components/ui/money";
import { CATEGORY_GROUPS, CATEGORY_LABEL, formatDate, formatMoney } from "@/lib/format";

/** One colour per category group, so a column of categories reads at a glance. */
const GROUP_DOT = { Accommodation: "bg-[#7c5cff]", Travel: "bg-signal", Meals: "bg-[#ef8f1f]", "Office related": "bg-brand-blue" };
const DOT_OF = Object.fromEntries(CATEGORY_GROUPS.flatMap((g) => g.items.map((i) => [i.value, GROUP_DOT[g.group] ?? "bg-subtle"])));

function Category({ value }) {
    return (<span className="inline-flex max-w-full items-center gap-2 whitespace-nowrap rounded-md bg-sunken/80 px-2 py-1 text-[12.5px] font-medium text-foreground/85 ring-1 ring-inset ring-line">
      <span aria-hidden="true" className={`size-1.5 shrink-0 rounded-full ${DOT_OF[value] ?? "bg-subtle"}`}/>
      <span className="truncate">{CATEGORY_LABEL[value]}</span>
    </span>);
}

function Trip({ name }) {
    if (!name)
        return <span className="text-subtle">—</span>;
    return (<span title={name} className="inline-flex max-w-[160px] items-center gap-1.5 text-[13px] text-muted">
      <BriefcaseIcon width={13} height={13} className="shrink-0 text-subtle"/>
      <span className="truncate first-letter:uppercase">{name}</span>
    </span>);
}

/** Small markers under the shop name: no bill, a possible duplicate. */
function Flags({ expense }) {
    if (expense.bill_available && !expense.possible_duplicate_of)
        return null;
    return (<span className="mt-1.5 flex flex-wrap gap-1.5">
      {!expense.bill_available ? <span className="rounded px-1.5 py-px text-[11px] font-semibold uppercase tracking-[0.06em] text-subtle ring-1 ring-inset ring-line">No bill</span> : null}
      {expense.possible_duplicate_of ? <span className="rounded bg-danger/[0.07] px-1.5 py-px text-[11px] font-semibold uppercase tracking-[0.06em] text-danger ring-1 ring-inset ring-danger/20">Possible duplicate</span> : null}
    </span>);
}

const rowDelay = (i) => ({ animationDelay: `${String(Math.min(i, 12) * 35)}ms` });

export function ExpenseTable({ expenses, showOwner = false, showCheck = false, actions, }) {
    return (<>
      <ul className="divide-y divide-line lg:hidden">
        {expenses.map((e, i) => (<li key={e.id} className="row-in px-5 py-4" style={rowDelay(i)}>
            <div className="flex items-start justify-between gap-3">
              <Link to={`/expenses/${String(e.id)}`} className="min-w-0 font-semibold">
                <span className="block truncate">{e.paid_to}</span>
                <span className="mt-0.5 block truncate text-xs font-normal text-muted">
                  {formatDate(e.bill_date)} · {CATEGORY_LABEL[e.category]}
                  {e.trip_name ? ` · ${e.trip_name}` : ""}
                  {showOwner ? ` · ${e.owner_name}` : ""}
                </span>
              </Link>
              <span className="shrink-0 text-right font-semibold tabular">
                <Money value={e.amount_inr}/>
                {e.currency !== "INR" ? (<span className="block text-xs font-normal text-muted">{formatMoney(e.amount_original, e.currency)}</span>) : null}
              </span>
            </div>
            <Flags expense={e}/>
            <div className="mt-3 flex items-center justify-between gap-3">
              <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1">
                <StatusLabel status={e.status}/>
                {showCheck && e.bill_check ? <BillCheckWord check={e.bill_check}/> : null}
                {showCheck && e.bill_authenticity ? (<span className="text-[12.5px] text-muted">Fake risk <RiskWord risk={e.bill_authenticity}/></span>) : null}
              </span>
              {actions ? actions(e) : null}
            </div>
          </li>))}
      </ul>
      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="border-b border-line bg-sunken/70 text-left font-display text-[10.5px] font-bold uppercase tracking-[0.12em] text-subtle">
              <th className="py-3 pl-5 pr-4">Date</th>
              {showOwner ? <th className="px-4 py-3">Person</th> : null}
              <th className="px-4 py-3">Paid to</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Trip</th>
              <th className="px-4 py-3 text-right">Amount</th>
              {showCheck ? <th className="px-4 py-3" title="Does the claim match the bill?">Bill check</th> : null}
              {showCheck ? <th className="px-4 py-3 text-right" title="How likely the bill file is AI-made, generated or edited">Fake risk</th> : null}
              <th className="px-4 py-3">Status</th>
              {actions ? <th className="px-4 py-3"/> : null}
            </tr>
          </thead>
          <tbody>
            {expenses.map((e, i) => (<tr key={e.id} style={rowDelay(i)} className="row-in group relative border-b border-line transition-colors duration-200 last:border-0 hover:bg-[#f5f8ff]">
                <td className="relative whitespace-nowrap py-4 pl-5 pr-4 text-muted tabular">
                  <span aria-hidden="true" className="bg-brand-blue absolute inset-y-2 left-0 w-[3px] origin-center scale-y-0 rounded-r-full transition-transform duration-200 group-hover:scale-y-100"/>
                  {formatDate(e.bill_date)}
                </td>
                {showOwner ? <td className="whitespace-nowrap px-4 py-4">{e.owner_name}</td> : null}
                <td className="max-w-[340px] px-4 py-4">
                  <Link to={`/expenses/${String(e.id)}`} className="block truncate font-semibold transition-colors after:absolute after:inset-0 group-hover:text-brand-blue">
                    {e.paid_to}
                  </Link>
                  {e.description ? <span title={e.description} className="mt-0.5 block truncate text-xs text-muted">{e.description}</span> : null}
                  <Flags expense={e}/>
                </td>
                <td className="px-4 py-4">
                  <Category value={e.category}/>
                </td>
                <td className="px-4 py-4">
                  <Trip name={e.trip_name}/>
                </td>
                <td className="whitespace-nowrap px-4 py-4 text-right font-semibold tabular">
                  <Money value={e.amount_inr}/>
                  {e.currency !== "INR" ? (<span className="block text-xs font-normal text-muted">{formatMoney(e.amount_original, e.currency)}</span>) : null}
                </td>
                {showCheck ? (<td className="whitespace-nowrap px-4 py-4">
                    <BillCheckWord check={e.bill_check}/>
                  </td>) : null}
                {showCheck ? (<td className="whitespace-nowrap px-4 py-4 text-right">
                    <RiskWord risk={e.bill_authenticity}/>
                  </td>) : null}
                <td className="whitespace-nowrap px-4 py-4">
                  <StatusLabel status={e.status}/>
                </td>
                {actions ? <td className="relative z-10 whitespace-nowrap py-4 pl-4 pr-5 text-right">{actions(e)}</td> : null}
              </tr>))}
          </tbody>
        </table>
      </div>
    </>);
}
