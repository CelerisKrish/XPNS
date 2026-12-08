import type { NextFunction, Request, Response } from "express";

import { HttpError } from "../lib/errors.js";

const SAFE = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Defence against cross-site requests on top of SameSite=Lax cookies: a browser request that
 * changes data must come from this site. Requests without an Origin (the mobile app, curl) pass.
 */
export function sameOrigin(req: Request, _res: Response, next: NextFunction): void {
  const origin = req.get("origin");
  if (SAFE.has(req.method) || !origin) {
    next();
    return;
  }
  const host = req.get("x-forwarded-host") ?? req.get("host");
  let originHost = "";
  try {
    originHost = new URL(origin).host;
  } catch {
    // fall through to the error below
  }
  if (!host || originHost !== host) throw new HttpError(403, "Request blocked: it did not come from XPNS.");
  next();
}
