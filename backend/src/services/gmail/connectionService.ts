import { createHash, randomBytes } from "node:crypto";
import { db } from "../../config/db.js";
import { AppError } from "../../middleware/errorHandler.js";
import {
  createConsentUrl,
  createGmailApi,
  exchangeCode,
  getGmailAddress,
  GmailError,
  revokeToken,
} from "./gmailClient.js";
import { decryptToken, encryptToken } from "./tokenCrypto.js";

export const STATE_LIFETIME_MS = 10 * 60 * 1000;

const randomValue = () => randomBytes(32).toString("base64url");
const hash = (value: string) => createHash("sha256").update(value).digest("hex");

export async function startConnection(userId: string) {
  const state = randomValue();
  const browserValue = randomValue(); // goes into a cookie
  const now = Date.now();

  await db.gmailOAuthState.deleteMany({ where: { expiresAt: { lt: new Date(now) } } });
  await db.gmailOAuthState.create({
    data: {
      stateHash: hash(state),
      browserHash: hash(browserValue),
      userId,
      expiresAt: new Date(now + STATE_LIFETIME_MS),
    },
  });
  return { url: createConsentUrl(state), browserValue };
}

export type ConnectionResult =
  | "connected"
  | "cancelled"
  | "invalid_state"
  | "missing_permission"
  | "missing_refresh_token"
  | "gmail_api_disabled"
  | "failed";

type CallbackInput = { state?: string; code?: string; error?: string; browserValue?: string };

export async function finishConnection(input: CallbackInput): Promise<ConnectionResult> {
  const userId = await useState(input.state, input.browserValue);
  if (!userId) return "invalid_state";
  if (input.error) return input.error === "access_denied" ? "cancelled" : "failed";
  if (!input.code) return "failed";

  try {
    const { refreshToken, hasGmailScope } = await exchangeCode(input.code);
    if (!hasGmailScope) return "missing_permission";
    if (!refreshToken) return "missing_refresh_token";

    const email = await getGmailAddress(createGmailApi(refreshToken));
    await saveConnection(userId, email, refreshToken);
    return "connected";
  } catch (error) {
    if (!(error instanceof GmailError)) throw error;
    console.error("Gmail connection failed:", error.code);
    return error.code === "GMAIL_API_DISABLED" ? "gmail_api_disabled" : "failed";
  }
}

// Deletes the state while reading it, so it can never be used twice.
async function useState(state?: string, browserValue?: string) {
  if (!state) return null;
  const [saved] = await db.$transaction(async (tx) => {
    const found = await tx.gmailOAuthState.findMany({ where: { stateHash: hash(state) } });
    const { count } = await tx.gmailOAuthState.deleteMany({ where: { stateHash: hash(state) } });
    return count === 1 ? found : [];
  });
  if (!saved || saved.expiresAt < new Date()) return null;
  if (!browserValue || hash(browserValue) !== saved.browserHash) return null;
  return saved.userId;
}

async function saveConnection(userId: string, email: string, refreshToken: string) {
  const old = await db.gmailConnection.findUnique({ where: { userId } });
  const isOtherAccount = old !== null && old.email !== email;
  const data = {
    email,
    encryptedRefreshToken: encryptToken(refreshToken, userId),
    status: "CONNECTED" as const,
    connectedAt: new Date(),
  };

  await db.gmailConnection.upsert({
    where: { userId },
    create: { userId, ...data },
    // Another Gmail account starts again with a first sync.
    update: isOtherAccount ? { ...data, lastSyncedAt: null } : data,
  });

  // Never revoke the old token of the SAME account: Google would cancel the new one too.
  if (isOtherAccount) await tryToRevoke(old.encryptedRefreshToken, userId);
}

export async function getConnectionStatus(userId: string) {
  const connection = await db.gmailConnection.findUnique({ where: { userId } });
  return {
    status: connection?.status ?? "NOT_CONNECTED",
    email: connection?.email ?? null,
    connectedAt: connection?.connectedAt ?? null,
    lastSyncedAt: connection?.lastSyncedAt ?? null,
  };
}

export async function disconnect(userId: string) {
  // Also cancel a "Connect Gmail" that is still open in the browser.
  await db.gmailOAuthState.deleteMany({ where: { userId } });

  const connection = await db.gmailConnection.findUnique({ where: { userId } });
  if (!connection) throw new AppError(404, "Gmail is not connected");

  // Delete our copy first, so it is gone even if Google cannot be reached.
  await db.gmailConnection.deleteMany({ where: { userId } });
  await tryToRevoke(connection.encryptedRefreshToken, userId);
}

async function tryToRevoke(encryptedRefreshToken: string, userId: string) {
  try {
    await revokeToken(decryptToken(encryptedRefreshToken, userId));
  } catch (error) {
    const code = error instanceof GmailError ? error.code : "DECRYPT_FAILED";
    console.error("Could not revoke Gmail token:", code);
  }
}
