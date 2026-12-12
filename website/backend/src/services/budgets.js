/**
 * Monthly budgets. Each person has a budget in paise; what counts against it is every bill
 * dated in that month that is not a draft or rejected (the same bills the month's total counts).
 *
 * Colours: up to 90% of the budget is green, above 90% up to 100% is yellow, above 100% is red.
 */
import { col, findAll } from "../db/database.js";
import { monthRange } from "../lib/dates.js";
import { minorToString } from "../lib/money.js";
export const EMPLOYEE_BUDGET_PAISE = 400_000;
export const FOUNDER_BUDGET_PAISE = 500_000;
export const defaultBudget = (role) => (role === "admin" ? FOUNDER_BUDGET_PAISE : EMPLOYEE_BUDGET_PAISE);
/** "green" up to 90%, "yellow" above 90% up to 100%, "red" above 100%. Integer maths, so 90.00% is green. */
export function budgetLevel(spentPaise, budgetPaise) {
    if (budgetPaise <= 0)
        return spentPaise > 0 ? "red" : "green";
    if (spentPaise * 100 <= budgetPaise * 90)
        return "green";
    if (spentPaise <= budgetPaise)
        return "yellow";
    return "red";
}
/** One row per person: their budget for the month, what they have used and what is left. */
export async function monthBudgets(month, userIds) {
    const { from, to } = monthRange(Number(month.slice(0, 4)), Number(month.slice(5, 7)));
    const users = await findAll("users", userIds ? { id: { $in: userIds } } : { is_active: 1 }, {
        fields: ["id", "full_name", "role", "is_active", "monthly_budget_paise"],
        sort: { full_name: 1 },
    });
    if (!users.length)
        return [];
    const spent = await col("expenses")
        .aggregate([
        { $match: { user_id: { $in: users.map((u) => u.id) }, bill_date: { $gte: from, $lte: to }, status: { $nin: ["draft", "rejected"] } } },
        { $group: { _id: "$user_id", paise: { $sum: "$amount_inr_paise" }, bills: { $sum: 1 } } },
    ])
        .toArray();
    const byUser = new Map(spent.map((r) => [r._id, { paise: r.paise, bills: r.bills }]));
    return users.map((u) => {
        const used = byUser.get(u.id) ?? { paise: 0, bills: 0 };
        const budget = u.monthly_budget_paise ?? defaultBudget(u.role);
        return {
            user_id: u.id,
            full_name: u.full_name,
            role: u.role,
            month,
            budget_inr: minorToString(budget),
            spent_inr: minorToString(used.paise),
            left_inr: minorToString(budget - used.paise),
            bills: used.bills,
            percent: budget > 0 ? Math.round((used.paise / budget) * 1000) / 10 : null,
            level: budgetLevel(used.paise, budget),
        };
    });
}
