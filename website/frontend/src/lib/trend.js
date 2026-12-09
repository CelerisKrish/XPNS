/** Amounts per week for the last `weeks` weeks (oldest first), by bill date. Feeds the small trend lines. */
export function weeklyTrend(expenses, weeks = 8, today = new Date()) {
    const out = Array.from({ length: weeks }, () => 0);
    const end = today.getTime();
    const week = 7 * 24 * 60 * 60 * 1000;
    for (const e of expenses) {
        const age = Math.floor((end - new Date(`${e.bill_date}T12:00:00`).getTime()) / week);
        if (age >= 0 && age < weeks)
            out[weeks - 1 - age] = (out[weeks - 1 - age] ?? 0) + Number(e.amount_inr);
    }
    return out;
}
