import cors from "cors";
import express from "express";
import { env } from "./config/env.js";
import { errorHandler, notFound } from "./middleware/errorHandler.js";
import { authRouter } from "./routes/auth.js";
import { gmailRouter } from "./routes/gmail.js";
import { summaryRouter } from "./routes/summary.js";
import { testLoginRouter } from "./routes/testLogin.js";
import { transactionsRouter } from "./routes/transactions.js";

export const app = express();

app.disable("x-powered-by");
// Only "connect" may use a cookie: it links the Google consent page to this browser.
app.use("/api/gmail/connect", cors({ origin: env.FRONTEND_URL, credentials: true }));
app.use(cors({ origin: env.FRONTEND_URL }));
app.use(express.json());

app.use("/api/auth", authRouter);
app.use("/api/transactions", transactionsRouter);
app.use("/api/summary", summaryRouter);
app.use("/api/gmail", gmailRouter);

if (env.NODE_ENV === "development") {
  app.use(testLoginRouter);
}

// These two must stay last.
app.use(notFound);
app.use(errorHandler);
