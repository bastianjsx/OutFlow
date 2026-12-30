import type { gmail_v1 } from "@googleapis/gmail";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { gmailConfig } from "../../src/config/gmail.js";
import { decodeMessage } from "../../src/services/gmail/decodeMessage.js";
import { createGmailApi, getMessage, listMessageIds } from "../../src/services/gmail/gmailClient.js";
import { apiError, email, reply, startFakeGoogle, type FakeGoogle } from "./fakeGoogle.js";

describe("Gmail client", () => {
  let google: FakeGoogle;
  beforeAll(async () => {
    google = await startFakeGoogle();
  });
  beforeEach(() => {
    google.requests = [];
    google.intercept = async () => undefined;
    google.messages = ["a", "b", "c"].map((id) => email({ id, subject: "Receipt", text: "x" }));
  });
  afterAll(() => google.close());

  it("searches and follows pages", async () => {
    google.pageSize = 2;
    const gmail = createGmailApi("refresh-1");
    const first = await listMessageIds(gmail, "subject:receipt");
    expect(first).toEqual({ ids: ["a", "b"], nextPageToken: "2" });
    const second = await listMessageIds(gmail, "subject:receipt", first.nextPageToken);
    expect(second).toEqual({ ids: ["c"], nextPageToken: undefined });
    expect(google.calls("/gmail")[0].query.get("q")).toBe("subject:receipt");
  });

  it.each([
    ["429", reply(429)],
    ["500", reply(500)],
    ["503", reply(503)],
    ["user rate limit", apiError(403, "userRateLimitExceeded")],
    ["project rate limit", apiError(403, "rateLimitExceeded")],
  ])("tries again after a temporary error: %s", async (_name, error) => {
    let failures = 2;
    google.intercept = async (path) =>
      path.includes("/messages/") && failures-- > 0 ? error : undefined;
    expect((await getMessage(createGmailApi("r"), "a")).id).toBe("a");
    expect(google.calls("/gmail")).toHaveLength(3);
  });

  it("stops after the maximum number of tries", async () => {
    google.intercept = async (path) => (path.includes("/messages/") ? reply(503) : undefined);
    await expect(getMessage(createGmailApi("r"), "a")).rejects.toMatchObject({ code: "TEMPORARY" });
    expect(google.calls("/gmail")).toHaveLength(gmailConfig.maxTries);
  });

  it("does not retry invalid_grant", async () => {
    google.intercept = async (path) =>
      path === "/token" ? reply(400, { error: "invalid_grant" }) : undefined;
    await expect(getMessage(createGmailApi("r"), "a")).rejects.toMatchObject({ code: "NEEDS_RECONNECT" });
    expect(google.calls("/token")).toHaveLength(1);
  });

  it("reports a deleted message without retrying", async () => {
    await expect(getMessage(createGmailApi("r"), "zzz")).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect(google.calls("/gmail")).toHaveLength(1);
  });
});

describe("decodeMessage", () => {
  type Part = gmail_v1.Schema$MessagePart;
  const part = (mimeType: string, content: string | Buffer, charset = "utf-8"): Part => ({
    mimeType,
    headers: [{ name: "Content-Type", value: `${mimeType}; charset="${charset}"` }],
    body: { data: Buffer.from(content as string).toString("base64url") },
  });
  const message = (payload: Part, from = "Toko <a@b.id>", subject = "Struk"): gmail_v1.Schema$Message => ({
    id: "1",
    internalDate: "1798600000000",
    payload: {
      ...payload,
      headers: [...(payload.headers ?? []), { name: "From", value: from }, { name: "Subject", value: subject }],
    },
  });

  it("reads plain text", () => {
    const result = decodeMessage(message(part("text/plain", "Total:  Rp 35.000\r\n\r\n Terima kasih é ")));
    expect(result).toEqual({
      senderName: "Toko",
      senderAddress: "a@b.id",
      subject: "Struk",
      receivedAt: new Date(1798600000000),
      text: "Total: Rp 35.000\nTerima kasih é",
      hasReceiptAttachment: false,
    });
  });

  it("reads HTML tables without scripts, styles, links or images", () => {
    const html = `<style>.x{}</style><script>alert(1)</script><h1>Halo</h1>
      <table><tr><td><table><tr><td>Kopi</td><td>2</td><td>Rp&nbsp;70.000</td></tr>
      <tr><td><b>Total</b></td><td>Rp 70.000</td></tr></table></td></tr></table>
      <a href="http://evil.test/x">Lihat</a><img src="http://evil.test/p.png" alt="logo">`;
    const { text } = decodeMessage(message(part("text/html", html)));
    expect(text).toBe("Halo\nKopi\t2\tRp 70.000\nTotal\tRp 70.000\nLihat");
  });

  it("reads nested multipart, prefers HTML and notices a PDF", () => {
    const { text, hasReceiptAttachment } = decodeMessage(
      message({
        mimeType: "multipart/mixed",
        parts: [
          {
            mimeType: "multipart/related",
            parts: [
              {
                mimeType: "multipart/alternative",
                parts: [part("text/plain", "Open in browser"), part("text/html", "<p>Total $5.00</p>")],
              },
            ],
          },
          { mimeType: "application/pdf", filename: "invoice.pdf", body: { attachmentId: "x" } },
        ],
      }),
    );
    expect(text).toBe("Total $5.00");
    expect(hasReceiptAttachment).toBe(true);
  });

  it("does not count an inline logo as an attachment", () => {
    const logo: Part = {
      mimeType: "image/png",
      filename: "logo.png",
      headers: [{ name: "Content-Disposition", value: 'inline; filename="logo.png"' }],
    };
    const result = decodeMessage(message({ mimeType: "multipart/related", parts: [part("text/html", "<p>x</p>"), logo] }));
    expect(result.hasReceiptAttachment).toBe(false);
  });

  it("reads other and unknown character sets", () => {
    const latin = Buffer.from("Caf\u00e9 \u00a35.00", "latin1");
    expect(decodeMessage(message(part("text/plain", latin, "iso-8859-1"))).text).toBe("Café £5.00");
    expect(decodeMessage(message(part("text/plain", latin, "nonsense"))).text).toBe("Café £5.00");
  });

  it("decodes encoded headers", () => {
    const result = decodeMessage(
      message(part("text/plain", "x"), "=?UTF-8?B?S29waSDimJU=?= <k@k.id>", "=?UTF-8?Q?Struk_Caf=C3=A9?="),
    );
    expect(result).toMatchObject({ senderName: "Kopi ☕", subject: "Struk Café" });
  });

  it("throws on an empty message", () => {
    expect(() => decodeMessage({ id: "1" })).toThrow();
  });
});
