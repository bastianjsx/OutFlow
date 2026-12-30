import type { ErrorRequestHandler, RequestHandler } from "express";
import { ZodError } from "zod";

// Throw this anywhere to send a specific error to the client.
export class AppError extends Error {
  constructor(
    public status: 400 | 401 | 403 | 404 | 409 | 429,
    message: string,
  ) {
    super(message);
  }
}

export const notFound: RequestHandler = () => {
  throw new AppError(404, "Route not found");
};

// Express knows this is an error handler because it has four parameters.
export const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({
      field: issue.path.join("."),
      message: issue.message,
    }));
    res.status(400).json({ error: { message: "Invalid input", details } });
    return;
  }

  if (err instanceof AppError) {
    res.status(err.status).json({ error: { message: err.message, details: [] } });
    return;
  }

  // Express itself reports bad requests, such as broken JSON, with a 4xx status.
  if (err?.status >= 400 && err?.status < 500) {
    const message =
      err.type === "entity.parse.failed" ? "Request body is not valid JSON" : "Bad request";
    res.status(400).json({ error: { message, details: [] } });
    return;
  }

  // Anything else is our bug: log it here, but tell the client nothing internal.
  console.error(err);
  res.status(500).json({ error: { message: "Something went wrong", details: [] } });
};
