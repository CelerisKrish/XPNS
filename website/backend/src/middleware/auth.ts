import type { NextFunction, Request, Response } from "express";

import { db } from "../db/database.js";
import type { UserRow } from "../db/schema.js";
import { HttpError } from "../lib/errors.js";
import { COOKIE_NAME, readToken } from "../lib/security.js";

declare module "express-serve-static-core" {
  interface Locals {
    user?: UserRow;
  }
}

function tokenFrom(req: Request): string | null {
  const header = req.get("authorization");
  if (header?.toLowerCase().startsWith("bearer ")) return header.slice(7).trim();
  const cookies = req.cookies as Record<string, string | undefined> | undefined;
  return cookies?.[COOKIE_NAME] ?? null;
}

/** Every route after this needs a signed-in, active user whose session was not revoked. */
export async function requireUser(req: Request, res: Response, next: NextFunction): Promise<void> {
  const unauthorised = new HttpError(401, "Please sign in.");
  const token = tokenFrom(req);
  if (!token) throw unauthorised;
  const session = await readToken(token);
  if (!session) throw unauthorised;
  const user = await db().selectFrom("users").selectAll().where("id", "=", session.userId).executeTakeFirst();
  if (!user || !user.is_active || user.token_version !== session.version) throw unauthorised;
  res.locals.user = user;
  next();
}

export function requireAdmin(_req: Request, res: Response, next: NextFunction): void {
  if (res.locals.user?.role !== "admin") throw new HttpError(403, "Only the founder can do this.");
  next();
}

export function me(res: Response): UserRow {
  const user = res.locals.user;
  if (!user) throw new HttpError(401, "Please sign in.");
  return user;
}
