import cors from "cors";
import express from "express";
import { env } from "./config/env.js";
import { errorHandler, notFound } from "./middleware/errorHandler.js";
import { authRouter } from "./routes/auth.js";
import { cronRouter } from "./routes/cron.js";
import { gmailRouter } from "./routes/gmail.js";
import { summaryRouter } from "./routes/summary.js";
import { transactionsRouter } from "./routes/transactions.js";

export const app = express();

app.disable("x-powered-by");
// Only "connect" may use a cookie: it links the Google consent page to this browser.
app.use("/api/gmail/connect", cors({ origin: env.FRONTEND_URL, credentials: true }));
app.use(cors({ origin: env.FRONTEND_URL }));
app.use(express.json());

// Answers are private. The website passes them on, so no server in between may keep a copy.
app.use("/api", (_req, res, next) => {
  res.set("Cache-Control", "no-store");
  next();
});

app.use("/api/auth", authRouter);
app.use("/api/transactions", transactionsRouter);
app.use("/api/summary", summaryRouter);
app.use("/api/gmail", gmailRouter);
app.use("/api/cron", cronRouter);

// These two must stay last.
app.use(notFound);
app.use(errorHandler);

// Vercel starts the app from here. Everywhere else, server.ts does.
export default app;
