import { OAuth2Client } from "google-auth-library";
import { env } from "../config/env.js";
import { AppError } from "../middleware/errorHandler.js";

export type GoogleProfile = {
  googleId: string;
  email: string;
  name: string;
  picture: string | null;
};

const client = new OAuth2Client();

export async function verifyGoogleToken(idToken: string): Promise<GoogleProfile> {
  // Fetch Google's public keys first (they are cached). If Google cannot be reached,
  // that is a server problem (500), not a bad token (401).
  await client.getFederatedSignonCertsAsync();

  let payload;
  try {
    // "audience" makes sure the token was made for our app, not for another one.
    const ticket = await client.verifyIdToken({ idToken, audience: env.GOOGLE_CLIENT_ID });
    payload = ticket.getPayload();
  } catch {
    throw new AppError(401, "Invalid Google token");
  }

  if (!payload?.email || !payload.email_verified) {
    throw new AppError(401, "Google account has no verified email");
  }

  return {
    googleId: payload.sub,
    email: payload.email,
    name: payload.name ?? payload.email,
    picture: payload.picture ?? null,
  };
}
