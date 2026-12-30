import { readFile } from "node:fs/promises";
import { Router } from "express";
import { env } from "../config/env.js";

// Development only: app.ts does not add this route in production.
export const testLoginRouter = Router();

testLoginRouter.get("/test-login.html", async (_req, res) => {
  const html = await readFile("public/test-login.html", "utf8");
  // Google sign-in needs this header when the page is on http://localhost.
  res.set("Referrer-Policy", "no-referrer-when-downgrade");
  res.type("html").send(html.replace("GOOGLE_CLIENT_ID_HERE", env.GOOGLE_CLIENT_ID));
});
