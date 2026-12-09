import { ChevronLeftIcon, ChevronRightIcon } from "@/components/ui/icons";
import { currentMonth, monthLabel } from "@/lib/format";

function shift(month: string, delta: number): string {
  const [y = 1970, m = 1] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${String(d.getFullYear())}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

const arrow =
  "flex size-9 items-center justify-center text-muted transition-colors hover:bg-sunken hover:text-foreground disabled:pointer-events-none disabled:text-line-strong";

/** Previous / month / next, joined into one control. The future is out of reach. */
export function MonthPicker({ value, onChange }: { value: string; onChange: (month: string) => void }) {
  const now = currentMonth();
  return (
    <div className="flex items-center rounded-lg border border-line-strong/70 bg-surface shadow-card">
      <button type="button" aria-label="Previous month" className={`${arrow} rounded-l-lg`} onClick={() => { onChange(shift(value, -1)); }}>
        <ChevronLeftIcon width={16} height={16} />
      </button>
      <button
        type="button"
        onClick={() => { onChange(now); }}
        title={value === now ? undefined : "Back to this month"}
        className="h-9 min-w-36 border-x border-line px-3 text-center text-sm font-medium tabular"
      >
        {monthLabel(value)}
      </button>
      <button
        type="button"
        aria-label="Next month"
        disabled={value >= now}
        className={`${arrow} rounded-r-lg`}
        onClick={() => { onChange(shift(value, 1)); }}
      >
        <ChevronRightIcon width={16} height={16} />
      </button>
    </div>
  );
}
