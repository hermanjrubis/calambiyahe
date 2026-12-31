/**
 * Runtime bootstrap evaluated before CommonJS server modules load in Cloudflare Workers.
 * Provides CJS globals (__dirname, __filename) and syncs `cloudflare:workers` env bindings
 * into `process.env`.
 */
import { env as cfEnv } from "cloudflare:workers";

if (typeof globalThis.__dirname === "undefined") {
    globalThis.__dirname = "/";
}
if (typeof globalThis.__filename === "undefined") {
    globalThis.__filename = "/index.mjs";
}

if (cfEnv && typeof cfEnv === "object") {
    try {
        for (const [k, v] of Object.entries(cfEnv)) {
            if (typeof v === "string" && v.length > 0) {
                process.env[k] = v;
            }
        }
    } catch (_) {
        // Ignore bindings that cannot be enumerated at startup
    }
}
