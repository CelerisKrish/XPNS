import { Button } from "@/components/ui/button";
import { monthLabel } from "@/lib/format";

function shift(month: string, delta: number): string {
  const [y = 1970, m = 1] = month.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

export function MonthPicker({ value, onChange }: { value: string; onChange: (month: string) => void }) {
  return (
    <div className="flex items-center gap-1">
      <Button type="button" variant="secondary" aria-label="Previous month" onClick={() => { onChange(shift(value, -1)); }}>
        ←
      </Button>
      <span className="min-w-36 text-center text-sm font-medium">{monthLabel(value)}</span>
      <Button type="button" variant="secondary" aria-label="Next month" onClick={() => { onChange(shift(value, 1)); }}>
        →
      </Button>
    </div>
  );
}
