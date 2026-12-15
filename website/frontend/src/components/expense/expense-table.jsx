import { useRef, useState } from "react";
import { Link } from "react-router";
import { BillCheckWord } from "@/components/expense/bill-check";
import { RiskWord } from "@/components/expense/bill-risk";
import { StatusLabel } from "@/components/status-label";
import { BriefcaseIcon, ChevronLeftIcon, ChevronRightIcon } from "@/components/ui/icons";
import { Money } from "@/components/ui/money";
import { CATEGORY_GROUPS, CATEGORY_LABEL, formatDate, formatMoney } from "@/lib/format";

/** One colour per category group, so a column of categories reads at a glance. */
const GROUP_DOT = { Accommodation: "bg-[#5b6170]", Travel: "bg-signal", Meals: "bg-[#0e9384]", "Office related": "bg-brand-blue" };
/** The same colours as solid tiles, behind the shop's initial in the phone list. */
const GROUP_TILE = { Accommodation: "bg-[#5b6170]", Travel: "bg-[#2f6fd0]", Meals: "bg-[#0e9384]", "Office related": "bg-[#14305e]" };
const TILE_OF = Object.fromEntries(CATEGORY_GROUPS.flatMap((g) => g.items.map((i) => [i.value, GROUP_TILE[g.group] ?? "bg-subtle"])));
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
      {!expense.bill_available ? <span className="rounded px-1.5 py-px text-[12px] font-medium text-muted ring-1 ring-inset ring-line">No bill</span> : null}
      {expense.possible_duplicate_of ? <span className="rounded bg-danger/[0.07] px-1.5 py-px text-[12px] font-medium text-danger ring-1 ring-inset ring-danger/20">Possible duplicate</span> : null}
    </span>);
}


/** Bills per page, on phones and computers alike. */
export const PAGE_SIZE = 10;

/** "11–20 of 34" with Previous and Next, under a list longer than one page. */
function Pager({ page, pages, total, onPage }) {
    const first = (page - 1) * PAGE_SIZE + 1;
    const last = Math.min(total, page * PAGE_SIZE);
    const step = "flex h-10 min-w-10 items-center justify-center gap-1 rounded-lg border border-line-strong/70 px-3 text-sm font-medium text-foreground transition-colors hover:bg-sunken active:bg-sunken disabled:pointer-events-none disabled:opacity-40";
    return (<nav aria-label="Pages" className="flex items-center justify-between gap-3 border-t border-line px-4 py-3">
      <span className="text-sm text-muted tabular">
        {first}–{last} of {total}
      </span>
      <span className="flex items-center gap-2">
        <button type="button" className={step} disabled={page <= 1} onClick={() => { onPage(page - 1); }} aria-label="Previous page">
          <ChevronLeftIcon width={17} height={17}/>
          <span className="hidden sm:inline">Previous</span>
        </button>
        <span className="min-w-[4.5rem] text-center text-sm text-muted tabular" aria-live="polite">
          {page} / {pages}
        </span>
        <button type="button" className={step} disabled={page >= pages} onClick={() => { onPage(page + 1); }} aria-label="Next page">
          <span className="hidden sm:inline">Next</span>
          <ChevronRightIcon width={17} height={17}/>
        </button>
      </span>
    </nav>);
}

export function ExpenseTable({ expenses: all, showOwner = false, showCheck = false, actions, }) {
    const [page, setPage] = useState(1);
    const top = useRef(null);
    const pages = Math.max(1, Math.ceil(all.length / PAGE_SIZE));
    // A new filter (another month, person or status) starts again at the first page.
    const [seenLength, setSeenLength] = useState(all.length);
    if (seenLength !== all.length) {
        setSeenLength(all.length);
        setPage(1);
    }
    const current = Math.min(page, pages);
    const expenses = all.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);
    const goTo = (next) => {
        setPage(next);
        top.current?.scrollIntoView({ block: "start", behavior: "smooth" });
    };
    return (<>
      <div ref={top} className="scroll-mt-24" aria-hidden="true"/>
      {/* Phones: one tappable row per bill, as in a banking app: the shop's initial in its
          category colour, name and amount on top, who / when / what and the status below. */}
      <ul className="divide-y divide-line lg:hidden">
        {expenses.map((e) => {
            const extra = actions ? actions(e) : null;
            return (<li key={e.id} className="relative">
            <Link to={`/expenses/${String(e.id)}`} className="flex gap-3.5 px-4 py-3.5 transition-colors active:bg-sunken">
              <span aria-hidden="true" className={`mt-0.5 flex size-10 shrink-0 items-center justify-center rounded-xl text-[15px] font-semibold text-white ${TILE_OF[e.category] ?? "bg-subtle"}`}>
                {(e.paid_to.trim()[0] ?? "?").toUpperCase()}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-[15px] font-semibold">{e.paid_to}</span>
                  <span className="shrink-0 text-[15px] font-semibold tabular">
                    <Money value={e.amount_inr}/>
                  </span>
                </span>
                <span className="mt-1 flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate text-[12.5px] text-muted">
                    {showOwner ? `${e.owner_name} · ` : ""}{formatDate(e.bill_date)} · {CATEGORY_LABEL[e.category]}
                  </span>
                  <StatusLabel status={e.status} small/>
                </span>
                {e.currency !== "INR" || !e.bill_available || e.possible_duplicate_of || (showCheck && (e.bill_check || e.bill_authenticity)) ? (<span className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px]">
                    {e.currency !== "INR" ? <span className="text-muted tabular">{formatMoney(e.amount_original, e.currency)}</span> : null}
                    {!e.bill_available ? <span className="rounded px-1.5 py-px font-medium text-muted ring-1 ring-inset ring-line">No bill</span> : null}
                    {e.possible_duplicate_of ? <span className="rounded bg-danger/[0.07] px-1.5 py-px font-medium text-danger ring-1 ring-inset ring-danger/20">Possible duplicate</span> : null}
                    {showCheck && e.bill_check ? <BillCheckWord check={e.bill_check}/> : null}
                    {showCheck && e.bill_authenticity ? (<span className="text-muted">Fake risk <RiskWord risk={e.bill_authenticity}/></span>) : null}
                  </span>) : null}
              </span>
            </Link>
            {extra ? <div className="flex justify-end px-4 pb-3.5 pl-[70px]">{extra}</div> : null}
          </li>);
        })}
      </ul>
      <div className="hidden overflow-x-auto lg:block">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="border-b border-line bg-sunken/70 text-left text-[12px] font-semibold text-muted">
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
            {expenses.map((e) => (<tr key={e.id} className="group relative border-b border-line transition-colors duration-200 last:border-0 hover:bg-[#e3eaf5]">
                <td className="relative whitespace-nowrap py-4 pl-5 pr-4 text-muted tabular">
                  {formatDate(e.bill_date)}
                </td>
                {showOwner ? <td className="whitespace-nowrap px-4 py-4">{e.owner_name}</td> : null}
                <td className="max-w-[340px] px-4 py-4">
                  <Link to={`/expenses/${String(e.id)}`} className="block truncate font-semibold transition-colors after:absolute after:inset-0 group-hover:text-accent">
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
      {pages > 1 ? <Pager page={current} pages={pages} total={all.length} onPage={goTo}/> : null}
    </>);
}
