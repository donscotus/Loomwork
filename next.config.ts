import type { NextConfig } from "next";

const dev = process.env.NODE_ENV !== "production";
// apis.google.com and docs.google.com are here for the Drive file picker.
const csp = [
  "default-src 'self'", `script-src 'self' 'unsafe-inline' https://apis.google.com${dev ? " 'unsafe-eval'" : ""}`, "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: https://*.googleusercontent.com https://*.gstatic.com", "font-src 'self'", `connect-src 'self' https://*.googleapis.com${dev ? " ws:" : ""}`,
  "frame-src https://docs.google.com https://content.googleapis.com", "frame-ancestors 'none'", "base-uri 'self'", "form-action 'self'", "object-src 'none'",
].join("; ");

export default {
  poweredByHeader: false,
  headers: async () => [{ source: "/(.*)", headers: [
    { key: "content-security-policy", value: csp }, { key: "x-content-type-options", value: "nosniff" },
    { key: "referrer-policy", value: "strict-origin-when-cross-origin" }, { key: "x-frame-options", value: "DENY" },
  ] }, { source: "/(invite|reset)/:path*", headers: [{ key: "referrer-policy", value: "no-referrer" }] }],
} satisfies NextConfig;
