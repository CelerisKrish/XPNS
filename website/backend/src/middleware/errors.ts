import type { NextFunction, Request, Response } from "express";
import multer from "multer";
import { ZodError } from "zod";

import { HttpError } from "../lib/errors.js";

export function errorHandler(err: unknown, _req: Request, res: Response, next: NextFunction): void {
  if (res.headersSent) {
    next(err);
    return;
  }
  if (err instanceof HttpError) {
    res.status(err.status).json({ detail: err.message });
    return;
  }
  if (err instanceof ZodError) {
    const messages = [...new Set(err.issues.map((i) => i.message))];
    res.status(422).json({ detail: messages.join(" ") });
    return;
  }
  if (err instanceof multer.MulterError) {
    const tooBig = err.code === "LIMIT_FILE_SIZE";
    res.status(tooBig ? 413 : 400).json({ detail: tooBig ? "The file is too large." : "Upload one file at a time." });
    return;
  }
  if (err instanceof SyntaxError && "body" in err) {
    res.status(400).json({ detail: "The request was not valid JSON." });
    return;
  }
  // Never log request bodies: they can hold bill contents.
  console.error("Unhandled error:", err instanceof Error ? err.message : "unknown");
  res.status(500).json({ detail: "Something went wrong on the server. Please try again." });
}
