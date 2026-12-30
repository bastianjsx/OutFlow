import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import type { gmail_v1 } from "@googleapis/gmail";
import { GMAIL_SCOPE, gmailConfig, googleUrls } from "../../src/config/gmail.js";

type Reply = { status: number; body: object };
export const reply = (status: number, body: object = {}): Reply => ({ status, body });
export const apiError = (status: number, reason: string) =>
  reply(status, { error: { code: status, errors: [{ reason }] } });

// A small server that behaves like Google. Tests change these values.
export async function startFakeGoogle() {
  const fake = {
    email: "budi@gmail.com",
    messages: [] as gmail_v1.Schema$Message[], // newest first, like Gmail
    pageSize: 100,
    token: (_body: URLSearchParams): Reply =>
      reply(200, {
        access_token: "access-1",
        refresh_token: "refresh-1",
        scope: GMAIL_SCOPE,
        expires_in: 3600,
        token_type: "Bearer",
      }),
    revoke: () => reply(200),
    // Return a reply to replace the normal answer, for example to make a request fail.
    intercept: async (_path: string): Promise<Reply | undefined> => undefined,
    requests: [] as { path: string; query: URLSearchParams }[],
    calls: (path: string) => fake.requests.filter((request) => request.path.startsWith(path)),
    close: () => server.close(),
  };

  const answer = async (path: string, query: URLSearchParams, body: string): Promise<Reply> => {
    const special = await fake.intercept(path);
    if (special) return special;
    if (path === "/token") return fake.token(new URLSearchParams(body));
    if (path === "/revoke") return fake.revoke();
    if (path === "/gmail/v1/users/me/profile") return reply(200, { emailAddress: fake.email });
    if (path === "/gmail/v1/users/me/messages") {
      const start = Number(query.get("pageToken") ?? 0);
      const end = start + fake.pageSize;
      return reply(200, {
        messages: fake.messages.slice(start, end).map(({ id }) => ({ id })),
        nextPageToken: end < fake.messages.length ? String(end) : undefined,
      });
    }
    const message = fake.messages.find(({ id }) => path.endsWith(`/messages/${id}`));
    return message ? reply(200, message) : apiError(404, "notFound");
  };

  const server = createServer(async (req, res) => {
    let body = "";
    for await (const chunk of req) body += chunk;
    const url = new URL(req.url ?? "/", "http://fake");
    fake.requests.push({ path: url.pathname, query: url.searchParams });
    const result = await answer(url.pathname, url.searchParams, body);
    res.writeHead(result.status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(result.body));
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));

  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  Object.assign(googleUrls, { token: `${base}/token`, revoke: `${base}/revoke`, api: `${base}/` });
  Object.assign(gmailConfig, { messageDelayMs: 0, retryBaseMs: 1 });
  return fake;
}

export type FakeGoogle = Awaited<ReturnType<typeof startFakeGoogle>>;

// Builds a Gmail message with one text part.
export function email(options: {
  id: string;
  subject: string;
  text: string;
  from?: string;
  receivedAt?: string;
}): gmail_v1.Schema$Message {
  return {
    id: options.id,
    internalDate: String(new Date(options.receivedAt ?? "2026-12-30T10:00:00+07:00").getTime()),
    payload: {
      mimeType: "text/plain",
      headers: [
        { name: "From", value: options.from ?? "Shop <no-reply@shop.example>" },
        { name: "Subject", value: options.subject },
      ],
      body: { data: Buffer.from(options.text).toString("base64url") },
    },
  };
}
