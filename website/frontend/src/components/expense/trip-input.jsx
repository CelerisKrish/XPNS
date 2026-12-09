import { useId, useMemo } from "react";
import { Input } from "@/components/ui/field";
import { query } from "@/lib/api";
import { useApi } from "@/lib/use-api";

const key = (name) => name.trim().replace(/\s+/g, " ").toLowerCase();

/** The person's earlier trip names, newest first, one spelling each (the most recent one). */
export function useTripNames(userId) {
    const list = useApi(userId ? `/expenses${query({ user_id: userId })}` : null);
    return useMemo(() => {
        const seen = new Map();
        const rows = [...(list.data ?? [])].sort((a, b) => b.bill_date.localeCompare(a.bill_date));
        for (const e of rows) {
            const name = (e.trip_name ?? "").trim();
            if (name && !seen.has(key(name)))
                seen.set(key(name), name);
        }
        return [...seen.values()];
    }, [list.data]);
}

/**
 * Trip as free text, with the person's earlier trips offered while typing. Leaving the box with
 * "pune client visit" when "Pune client visit" exists keeps the earlier spelling, so one trip
 * stays one trip in the Excel and in reports.
 */
export function TripInput({ userId, value, onChange }) {
    const listId = useId();
    const names = useTripNames(userId);
    function snap() {
        const match = names.find((n) => key(n) === key(value));
        if (match && match !== value)
            onChange(match);
        else if (value !== value.trim())
            onChange(value.trim());
    }
    return (<>
      <Input required maxLength={160} placeholder="e.g. Pune site visit" list={listId} autoComplete="off" value={value} onChange={(e) => { onChange(e.target.value); }} onBlur={snap}/>
      <datalist id={listId}>
        {names.map((n) => (<option key={n} value={n}/>))}
      </datalist>
    </>);
}
