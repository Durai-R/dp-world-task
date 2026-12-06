import express from "express";
import cookieParser from "cookie-parser";
import cors from "cors";
import path from "node:path";
import { fileURLToPath } from "node:url";
import documentsRoutes from "./routes/documentsRoutes.js";
import { ensureGuestSession } from "./middleware/guestSession.js";
import { config } from "./config.js";
import { setServers } from 'node:dns/promises';
setServers(['8.8.8.8']);

const app = express();
const clientDist = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "client-dist");

app.disable("x-powered-by");
app.use(cors({
  origin: config.corsOrigin,
  credentials: true,
  methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type"],
}));
app.use(express.json({ limit: "64kb" }));
app.use(cookieParser());
app.use(ensureGuestSession);
app.use("/api/documents", documentsRoutes);
app.use("/api", (request, response) => {
  response.status(404).json({ error: { code: "NOT_FOUND", message: "API endpoint not found." } });
});
app.use(express.static(clientDist, { index: false, maxAge: "1h" }));
app.get("/{*path}", (request, response, next) => {
  const isHtmlNavigation = request.path === "/" || request.get("accept")?.includes("text/html");
  if (!isHtmlNavigation || path.extname(request.path) || request.path.startsWith("/api/")) return next();
  response.sendFile(path.join(clientDist, "index.html"), (error) => error && next(error));
});
app.use((request, response) => {
  response.status(404).send("Not Found");
});

app.use((error, request, response, next) => {
  if (response.headersSent) return next(error);
  let status = error.status ?? 500;
  let code = error.code ?? "INTERNAL_ERROR";
  let message = status >= 500 ? "An unexpected server error occurred." : error.message;
  if (error.code === "LIMIT_FILE_SIZE") {
    status = 413;
    code = "FILE_TOO_LARGE";
    message = `File exceeds the ${Math.round((Number(process.env.MAX_UPLOAD_MB) || 10))} MB upload limit.`;
  } else if (error.code === "LIMIT_FILE_COUNT" || error.code === "LIMIT_UNEXPECTED_FILE") {
    status = 400;
    code = "ONE_FILE_ONLY";
    message = "Upload exactly one file at a time.";
  } else if (error instanceof SyntaxError && "body" in error) {
    status = 400;
    code = "INVALID_JSON";
    message = "Request body must be valid JSON.";
  } else if (error.code === "AI_NOT_CONFIGURED") {
    status = 503;
    message = error.message;
  } else if (error.code?.startsWith("AI_")) {
    status = 503;
    code = error.code;
    message = error.message;
  }
  response.status(status).json({ error: { code, message } });
});

export default app;
