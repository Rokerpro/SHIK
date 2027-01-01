import { createHash } from "node:crypto";
import { writeFile } from "node:fs/promises";

// Security headers for Cloudflare (dist/_headers). Written at build time because the policy names the page's one
// inline script by its hash. worker/index.js sets its own headers on API responses.
const headers = {
  name: "headers",
  apply: "build",
  writeBundle(_, bundle) {
    const html = bundle["index.html"].source;
    const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => `'sha256-${createHash("sha256").update(m[1]).digest("base64")}'`);
    const csp = [
      "default-src 'self'",
      `script-src 'self' 'wasm-unsafe-eval' ${inline.join(" ")}`, // wasm: the 3D file decoder
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https://avatars.githubusercontent.com https://*.googleusercontent.com",
      "font-src 'self' data:",
      // Where a visitor's key may be sent. Sketchfab hands out its downloads from the S3 address.
      "connect-src 'self' data: blob: https://api.anthropic.com https://api.sketchfab.com https://sketchfab-prod-media.s3.amazonaws.com",
      "object-src 'none'",
      "base-uri 'none'",
      "form-action 'self'",
      "frame-ancestors 'none'",
    ].join("; ");
    return writeFile(
      "dist/_headers",
      `/*
  Content-Security-Policy: ${csp}
  Strict-Transport-Security: max-age=31536000
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Cross-Origin-Opener-Policy: same-origin
/assets/*
  Cache-Control: public, max-age=31536000, immutable
/glb/*
  Cache-Control: public, max-age=86400
/env/*
  Cache-Control: public, max-age=86400
`,
    );
  },
};

// Relative asset paths so the build works from any subfolder.
export default { base: "./", plugins: [headers] };
