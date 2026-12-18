import http from "node:http";
import { readFile } from "node:fs/promises";
import Anthropic from "@anthropic-ai/sdk";
import { validate, makeLesson } from "./lesson.js";

const PORT = process.env.PORT || 3000;
const MAX_BODY = 8 * 1024 * 1024; // 5 MB image is ~6.7 MB as base64

function send(res, status, body, type = "application/json") {
  res.writeHead(status, { "Content-Type": type });
  res.end(type === "application/json" ? JSON.stringify(body) : body);
}

http
  .createServer(async (req, res) => {
    if (req.method === "GET" && req.url === "/") {
      return send(res, 200, await readFile(new URL("./index.html", import.meta.url)), "text/html; charset=utf-8");
    }
    if (req.method !== "POST" || req.url !== "/api/lesson") return send(res, 404, { error: "Not found" });

    let raw = "";
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MAX_BODY) return send(res, 413, { error: "Upload too large." });
      raw += chunk;
    }
    let body;
    try {
      body = JSON.parse(raw);
    } catch {
      return send(res, 400, { error: "Invalid JSON." });
    }
    const err = validate(body);
    if (err) return send(res, 400, { error: err });

    try {
      send(res, 200, await makeLesson(body));
    } catch (e) {
      console.error(e);
      if (e instanceof Anthropic.AuthenticationError) return send(res, 500, { error: "Server has no valid Anthropic API key." });
      if (e instanceof Anthropic.RateLimitError) return send(res, 429, { error: "Rate limited, try again in a moment." });
      if (e instanceof Anthropic.APIError) return send(res, 502, { error: "AI service error, try again." });
      send(res, 500, { error: e.message });
    }
  })
  .listen(PORT, "127.0.0.1", () => console.log(`SHIK running on http://localhost:${PORT}`));
