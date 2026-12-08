/** Privacy rules: employees see only their own records; the founder sees everyone's. */
import type { UserRow } from "../db/schema.js";
import { notFound } from "../lib/errors.js";

export const isAdmin = (user: UserRow): boolean => user.role === "admin";

/** 404 rather than 403, so ids of other people's records are not confirmed. */
export function ensureCanView(user: UserRow, ownerId: number): void {
  if (!isAdmin(user) && ownerId !== user.id) throw notFound();
}

/** Which person a request is about. Employees can only ask for themselves. */
export function targetUserId(user: UserRow, requested: number | undefined): number {
  if (requested === undefined || requested === user.id) return user.id;
  if (!isAdmin(user)) throw notFound();
  return requested;
}
