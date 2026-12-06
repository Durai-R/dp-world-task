import { randomBytes } from "node:crypto";
import { config } from "../config.js";

export const SESSION_COOKIE = "document_guest";

export function ensureGuestSession(request, response, next) {
  let sessionId = request.cookies?.[SESSION_COOKIE];
  if (!sessionId || !/^[a-f\d]{64}$/i.test(sessionId)) {
    sessionId = randomBytes(32).toString("hex");
    response.cookie(SESSION_COOKIE, sessionId, {
      httpOnly: true,
      sameSite: "strict",
      secure: config.cookieSecure,
      path: "/",
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });
  }
  request.guestSessionId = sessionId;
  next();
}
