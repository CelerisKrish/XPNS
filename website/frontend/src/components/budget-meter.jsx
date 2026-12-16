import { Money } from "@/components/ui/money";

/** Up to 90% of the budget is green, above 90% up to 100% is yellow, above 100% is red. */
export const BUDGET_LOOK = {
    green: { bar: "var(--success)", text: "text-success", word: "Within budget" },
    yellow: { bar: "var(--warning)", text: "text-warning", word: "Close to the limit" },
    red: { bar: "var(--danger)", text: "text-danger", word: "Over budget" },
};

function percentText(row) {
    return row.percent === null ? "–" : `${String(Math.round(row.percent))}%`;
}

/** The bar itself: filled to the share used, capped at the end of the track. */
function Track({ row, height = 8 }) {
    const look = BUDGET_LOOK[row.level] ?? BUDGET_LOOK.green;
    const width = Math.min(100, Math.max(0, row.percent ?? 0));
    return (<span className="block w-full overflow-hidden rounded-full bg-sunken" style={{ height }} role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(row.percent ?? 0)} aria-label={`Budget used: ${percentText(row)}`}>
      <span className="bar-fill block h-full rounded-full" style={{ width: `${String(width)}%`, background: look.bar }}/>
    </span>);
}

/** A person's budget for one month: used, left, and a coloured bar. */
export function BudgetMeter({ row, title = "Monthly budget" }) {
    const look = BUDGET_LOOK[row.level] ?? BUDGET_LOOK.green;
    const left = Number(row.left_inr);
    return (<div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
        <p className="text-[14px] font-semibold">{title}</p>
        <p className={`text-[13px] font-semibold ${look.text}`}>
          {look.word} · {percentText(row)}
        </p>
      </div>
      <div className="mt-3">
        <Track row={row} height={10}/>
      </div>
      <div className="mt-2.5 flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-[13px] text-muted">
        <span>
          <span className="font-semibold text-foreground"><Money value={row.spent_inr}/></span> used of <Money value={row.budget_inr}/>
        </span>
        <span className={left < 0 ? "font-semibold text-danger" : ""}>
          {left < 0 ? <><Money value={-left}/> over</> : <><Money value={left}/> left</>}
        </span>
      </div>
    </div>);
}

/** Whole rupees for the narrow bar ("₹18,906"); the exact figures are in its tooltip. */
const rupees = (value) => `₹${Math.round(Number(value ?? 0)).toLocaleString("en-IN")}`;

/** One line for a list of people: a short bar with the figures beside it. */
export function BudgetLine({ row }) {
    const look = BUDGET_LOOK[row.level] ?? BUDGET_LOOK.green;
    return (<div className="min-w-0" title={`${look.word}: ₹${row.spent_inr} of ₹${row.budget_inr} this month`}>
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="tabular whitespace-nowrap text-muted">
          {rupees(row.spent_inr)} / {rupees(row.budget_inr)}
        </span>
        <span className={`font-semibold tabular ${look.text}`}>{percentText(row)}</span>
      </div>
      <div className="mt-1.5">
        <Track row={row} height={6}/>
      </div>
    </div>);
}
