import http from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";

import {
  addMekoNote,
  mekoIsConfigured,
  searchMekoNotes
} from "./meko-service.mjs";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8000);

const files = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/index.html", ["index.html", "text/html; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
  ["/note-core.mjs", ["note-core.mjs", "text/javascript; charset=utf-8"]],
  ["/vault-crypto.mjs", ["vault-crypto.mjs", "text/javascript; charset=utf-8"]],
  ["/note-storage-migration.mjs", ["note-storage-migration.mjs", "text/javascript; charset=utf-8"]]
]);

function sendJSON(res, statusCode, data) {
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff"
  });
  res.end(JSON.stringify(data));
}

async function readJSON(req) {
  let size = 0;
  const chunks = [];

  for await (const chunk of req) {
    size += chunk.length;

    if (size > 8192) {
      const error = new Error("Request is too large.");
      error.statusCode = 413;
      throw error;
    }

    chunks.push(chunk);
  }

  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    const error = new Error("Request must contain valid JSON.");
    error.statusCode = 400;
    throw error;
  }
}

async function handleMekoRequest(req, res, route) {
  if (route === "/api/meko/status" && req.method === "GET") {
    sendJSON(res, 200, { configured: mekoIsConfigured() });
    return;
  }

  const isSave =
    route === "/api/meko/notes" ||
    route === "/api/meko/memories";
  const isSearch = route === "/api/meko/search";

  if (!isSave && !isSearch) {
    sendJSON(res, 404, { error: "Not found." });
    return;
  }

  if (req.method !== "POST") {
    sendJSON(res, 405, { error: "Method not allowed." });
    return;
  }

  // Only accept JSON from the local application, not arbitrary websites.
  const origin = req.headers.origin;
  const host = req.headers.host;

  if (origin) {
    let matchesLocalOrigin = false;

    try {
      matchesLocalOrigin = Boolean(host && new URL(origin).host === host);
    } catch {
      matchesLocalOrigin = false;
    }

    if (!matchesLocalOrigin) {
      sendJSON(res, 403, { error: "Cross-origin requests are not allowed." });
      return;
    }
  }

  if (!req.headers["content-type"]?.startsWith("application/json")) {
    sendJSON(res, 415, { error: "Expected application/json." });
    return;
  }

  if (!mekoIsConfigured()) {
    sendJSON(res, 503, { error: "Meko is not configured." });
    return;
  }

  try {
    const body = await readJSON(req);

    if (isSave) {
      if (
        typeof body?.title !== "string" ||
        typeof body?.content !== "string" ||
        !body.title.trim() ||
        !body.content.trim() ||
        body.title.length > 80 ||
        body.content.length > 2000
      ) {
        sendJSON(res, 400, { error: "Enter a valid title and note." });
        return;
      }

      const note = await addMekoNote(body);
      // Preserve the old response field for legacy API clients.
      sendJSON(
        res,
        201,
        route === "/api/meko/memories"
          ? { memory: note }
          : { note }
      );
      return;
    }

    if (
      typeof body?.query !== "string" ||
      !body.query.trim() ||
      body.query.length > 180
    ) {
      sendJSON(res, 400, { error: "Enter a valid search question." });
      return;
    }

    const matches = await searchMekoNotes(body.query);
    sendJSON(res, 200, { matches });
  } catch (error) {
    const code = error.statusCode || 502;
    const message = error.statusCode
      ? error.message
      : "Meko couldn't complete the request. Try again.";

    sendJSON(res, code, { error: message });
  }
}

const server = http.createServer(async (req, res) => {
  const route = (req.url || "/").split("?")[0];

  if (route.startsWith("/api/meko/")) {
    await handleMekoRequest(req, res, route);
    return;
  }

  const entry = files.get(route);

  if (!entry || req.method !== "GET") {
    res.writeHead(404);
    res.end("Not found");
    return;
  }

  try {
    const data = await readFile(path.join(ROOT, entry[0]));
    res.writeHead(200, {
      "Content-Type": entry[1],
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    });
    res.end(data);
  } catch {
    res.writeHead(500);
    res.end("Server error");
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`ContextKeeper running at http://localhost:${PORT}`);
});
