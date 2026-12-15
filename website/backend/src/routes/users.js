/** Founder-only account management: issue logins, edit, deactivate, reset passwords. */
import { Router } from "express";
import { z } from "zod";
import { config } from "../config.js";
import { findAll, findOne, insertOne, updateMany } from "../db/database.js";
import { nowISO } from "../lib/dates.js";
import { badRequest, conflict, notFound } from "../lib/errors.js";
import { hashPassword } from "../lib/security.js";
import { me, requireAdmin } from "../middleware/auth.js";
import { passwordResetSchema, userCreateSchema, userUpdateSchema } from "../schemas.js";
import { publicUser } from "./auth.js";
import { announceData, endStreams } from "../services/live.js";
import { defaultBudget } from "../services/budgets.js";
export const usersRouter = Router();
usersRouter.use(requireAdmin);
const idParam = z.coerce.number().int().positive();
async function getUser(id) {
    const user = await findOne("users", { id });
    if (!user)
        throw notFound("Person not found.");
    return user;
}
usersRouter.get("/", async (_req, res) => {
    const users = await findAll("users", {}, { sort: { is_active: -1, full_name: 1 } });
    res.json(users.map(publicUser));
});
usersRouter.post("/", async (req, res) => {
    const body = userCreateSchema.parse(req.body);
    const domains = config().emailDomains;
    if (domains.length && !domains.includes(body.email.split("@")[1] ?? "")) {
        throw badRequest(`Use a company email address (${domains.map((d) => `@${d}`).join(", ")}).`);
    }
    const exists = await findOne("users", { email: body.email }, { fields: ["id"] });
    if (exists)
        throw conflict("Someone already has this email.");
    const { id } = await insertOne("users", {
        email: body.email,
        full_name: body.full_name,
        designation: body.designation,
        reporting_manager: body.reporting_manager,
        role: body.role,
        password_hash: await hashPassword(body.password),
        is_active: 1,
        token_version: 0,
        created_at: nowISO(),
        onboarded_at: null,
        // The founder knows this first password, so the person replaces it at first sign-in.
        must_change_password: 1,
        monthly_budget_paise: body.monthly_budget_inr ?? defaultBudget(body.role),
    });
    res.status(201).json(publicUser(await getUser(id)));
    announceData("people", id);
});
usersRouter.patch("/:id", async (req, res) => {
    const user = await getUser(idParam.parse(req.params.id));
    const changes = userUpdateSchema.parse(req.body);
    if (user.id === me(res).id && (changes.is_active === false || changes.role === "employee")) {
        throw badRequest("You cannot deactivate or demote your own account.");
    }
    const { is_active, monthly_budget_inr, ...rest } = changes;
    // A new role brings that role's default budget, unless the budget was set by hand.
    const roleChanged = changes.role !== undefined && changes.role !== user.role;
    const budget = monthly_budget_inr ??
        (roleChanged && user.monthly_budget_paise === defaultBudget(user.role) ? defaultBudget(changes.role) : undefined);
    await updateMany("users", { id: user.id }, {
        ...rest,
        ...(budget === undefined ? {} : { monthly_budget_paise: budget }),
        ...(is_active === undefined ? {} : { is_active: is_active ? 1 : 0 }),
        // Deactivating signs them out everywhere.
        ...(is_active === false ? { token_version: user.token_version + 1 } : {}),
    });
    res.json(publicUser(await getUser(user.id)));
    announceData("people", user.id);
    // A new role or a deactivation takes effect on their open screens at once.
    if (is_active === false || (changes.role !== undefined && changes.role !== user.role))
        endStreams(user.id);
});
usersRouter.post("/:id/password", async (req, res) => {
    const user = await getUser(idParam.parse(req.params.id));
    const { password } = passwordResetSchema.parse(req.body);
    await updateMany("users", { id: user.id }, { password_hash: await hashPassword(password), token_version: user.token_version + 1, must_change_password: 1 });
    res.status(204).end();
    endStreams(user.id);
});
