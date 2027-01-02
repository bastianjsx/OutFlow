import { setTimeout as sleep } from "node:timers/promises";
import { gmail, type gmail_v1 } from "@googleapis/gmail";
import { OAuth2Client } from "google-auth-library";
import { env } from "../../config/env.js";
import { GMAIL_SCOPE, gmailConfig, googleUrls } from "../../config/gmail.js";

type GmailErrorCode =
  | "NEEDS_RECONNECT" // access was removed or has expired
  | "GMAIL_API_DISABLED" // the Gmail API is not turned on in Google Cloud
  | "NOT_FOUND"
  | "TEMPORARY" // rate limit, network, or Google server problem
  | "GOOGLE_ERROR";

// Errors from Google's library can contain tokens. Only this safe version leaves this file.
export class GmailError extends Error {
  constructor(public code: GmailErrorCode) {
    super(`Gmail request failed: ${code}`);
  }
}

export type GmailApi = gmail_v1.Gmail;

function createOAuthClient() {
  return new OAuth2Client({
    clientId: env.GMAIL_CLIENT_ID,
    clientSecret: env.GMAIL_CLIENT_SECRET,
    redirectUri: env.GMAIL_REDIRECT_URI,
    endpoints: { oauth2TokenUrl: googleUrls.token, oauth2RevokeUrl: googleUrls.revoke },
    transporterOptions: { timeout: gmailConfig.requestTimeoutMs },
  });
}

export function createConsentUrl(state: string) {
  return createOAuthClient().generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: GMAIL_SCOPE,
    state,
  });
}

export async function exchangeCode(code: string) {
  try {
    const { tokens } = await createOAuthClient().getToken(code);
    return {
      refreshToken: tokens.refresh_token ?? null,
      hasGmailScope: (tokens.scope ?? "").split(" ").includes(GMAIL_SCOPE),
    };
  } catch (error) {
    throw toGmailError(error);
  }
}

// Google's library gets a new access token from the refresh token when it needs one.
// The access token stays in memory only.
export function createGmailApi(refreshToken: string): GmailApi {
  const auth = createOAuthClient();
  auth.setCredentials({ refresh_token: refreshToken });
  return gmail({ version: "v1", auth, rootUrl: googleUrls.api });
}

export async function getGmailAddress(api: GmailApi) {
  const { data } = await withRetry(() =>
    api.users.getProfile({ userId: "me" }, requestOptions()),
  );
  if (!data.emailAddress) throw new GmailError("GOOGLE_ERROR");
  return data.emailAddress;
}

export async function listMessageIds(api: GmailApi, q: string, pageToken?: string) {
  const { data } = await withRetry(() =>
    api.users.messages.list({ userId: "me", q, pageToken, maxResults: 500 }, requestOptions()),
  );
  return {
    ids: (data.messages ?? []).flatMap((message) => message.id ?? []),
    nextPageToken: data.nextPageToken ?? undefined,
  };
}

export async function getMessage(api: GmailApi, id: string) {
  const { data } = await withRetry(() =>
    api.users.messages.get({ userId: "me", id, format: "full" }, requestOptions()),
  );
  return data;
}

export async function getAttachment(api: GmailApi, messageId: string, id: string) {
  const { data } = await withRetry(() =>
    api.users.messages.attachments.get({ userId: "me", messageId, id }, requestOptions()),
  );
  return data.data ?? "";
}

export async function revokeToken(refreshToken: string) {
  try {
    await createOAuthClient().revokeToken(refreshToken);
  } catch (error) {
    throw toGmailError(error);
  }
}

// We do our own retries, so turn off the library's.
const requestOptions = () => ({ retry: false, timeout: gmailConfig.requestTimeoutMs });

// Waits 1, 2, 4... seconds plus a random part, as Google recommends.
async function withRetry<T>(request: () => Promise<T>): Promise<T> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await request();
    } catch (cause) {
      const error = toGmailError(cause);
      if (error.code !== "TEMPORARY" || attempt >= gmailConfig.maxTries) throw error;
      const wait = Math.min(gmailConfig.retryBaseMs * 2 ** (attempt - 1), 32_000);
      await sleep(wait + Math.random() * gmailConfig.retryBaseMs);
    }
  }
}

type GoogleErrorBody = {
  error?: string | { errors?: { reason?: string }[]; status?: string };
};

function toGmailError(cause: unknown): GmailError {
  if (cause instanceof GmailError) return cause;

  const response = (cause as { response?: { status?: number; data?: GoogleErrorBody } } | null)
    ?.response;
  if (!response?.status) return new GmailError("TEMPORARY"); // no answer: network or timeout

  const { status } = response;
  const body = response.data?.error;
  if (body === "invalid_grant" || status === 401) return new GmailError("NEEDS_RECONNECT");
  if (status === 404) return new GmailError("NOT_FOUND");
  if (status === 429 || status >= 500) return new GmailError("TEMPORARY");

  if (status === 403 && typeof body === "object") {
    const reason = body.errors?.[0]?.reason;
    if (reason === "rateLimitExceeded" || reason === "userRateLimitExceeded") {
      return new GmailError("TEMPORARY");
    }
    if (reason === "accessNotConfigured") return new GmailError("GMAIL_API_DISABLED");
    if (reason === "insufficientPermissions") return new GmailError("NEEDS_RECONNECT");
  }
  return new GmailError("GOOGLE_ERROR");
}
