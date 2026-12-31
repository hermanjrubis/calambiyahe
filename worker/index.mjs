/**
 * Cloudflare Workers Entrypoint for Calzada (calzadaph.com).
 *
 * Bridges:
 * 1. Clean URLs, 301 canonical redirects, and branded 404 page via Workers Static Assets (`env.ASSETS`).
 * 2. Firebase Auth OAuth handler proxy (`/__/auth/*` -> `calzada-web.firebaseapp.com`).
 * 3. Express API backend (`/api/*`) via `httpServerHandler` from `cloudflare:node`.
 * 4. Scheduled Cron Triggers (`* * * * *` for Smart Travel Reminders, `40 18 * * *` for Data Retention).
 */

import "./polyfill.mjs";
import http from "node:http";
import { httpServerHandler } from "cloudflare:node";
import app from "../server/server.js";
import dataRetention from "../server/data-retention.js";

const nodeServer = http.createServer(app);
const expressWorkerHandler = httpServerHandler(nodeServer);

const CLEAN_PAGES = new Set([
    "about",
    "fares",
    "planner",
    "faq",
    "feedback",
    "places",
    "discover",
    "login",
    "reset-password",
    "business",
    "my-business",
    "submit",
    "admin",
    "calibrate-360",
    "plans",
    "404"
]);

const PRODUCTION_CSP = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://www.gstatic.com https://cdn.jsdelivr.net https://unpkg.com https://apis.google.com https://connect.facebook.net",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://cdn.jsdelivr.net https://unpkg.com",
    "font-src 'self' https://fonts.gstatic.com https://cdn.jsdelivr.net",
    "img-src 'self' data: blob: https://res.cloudinary.com https://lh3.googleusercontent.com https://www.google.com https://*.basemaps.cartocdn.com https://tiles.openfreemap.org https://graph.facebook.com https://*.fbsbx.com https://unpkg.com https://cdn.jsdelivr.net",
    "connect-src 'self' https://fonts.googleapis.com https://fonts.gstatic.com https://unpkg.com https://identitytoolkit.googleapis.com https://securetoken.googleapis.com https://firestore.googleapis.com https://tiles.openfreemap.org https://basemaps.cartocdn.com https://*.basemaps.cartocdn.com https://calzada-web.firebaseapp.com https://cdn.jsdelivr.net https://www.googleapis.com https://router.project-osrm.org https://routing.openstreetmap.de https://geocode.arcgis.com https://nominatim.openstreetmap.org https://res.cloudinary.com",
    "frame-src 'self' https://calzada-web.firebaseapp.com https://accounts.google.com https://www.facebook.com",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "media-src 'self' https://res.cloudinary.com"
].join("; ");

function syncProcessEnv(env) {
    if (!env || typeof env !== "object") return;
    for (const [k, v] of Object.entries(env)) {
        if (typeof v === "string" && v.length > 0) {
            process.env[k] = v;
        }
    }
}

function withPageHeaders(assetResponse, statusOverride = null) {
    const headers = new Headers(assetResponse.headers);
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    headers.set("X-Frame-Options", "SAMEORIGIN");
    headers.set("Cache-Control", "no-cache");
    headers.set("Content-Security-Policy", PRODUCTION_CSP);
    if (!headers.has("Content-Type")) {
        headers.set("Content-Type", "text/html; charset=utf-8");
    }
    return new Response(assetResponse.body, {
        status: statusOverride !== null ? statusOverride : assetResponse.status,
        statusText: assetResponse.statusText,
        headers
    });
}

async function fetchAssetPage(request, env, assetPathname, statusOverride = null) {
    if (!env || !env.ASSETS || typeof env.ASSETS.fetch !== "function") {
        return new Response("Static assets binding unavailable", { status: 500 });
    }
    const assetUrl = new URL(assetPathname, request.url);
    const assetReq = new Request(assetUrl.toString(), {
        method: request.method === "HEAD" ? "HEAD" : "GET",
        headers: request.headers
    });
    const res = await env.ASSETS.fetch(assetReq);
    return withPageHeaders(res, statusOverride);
}

async function proxyFirebaseAuth(request, url) {
    const targetUrl = `https://calzada-web.firebaseapp.com${url.pathname}${url.search}`;
    const headers = new Headers(request.headers);
    headers.set("Host", "calzada-web.firebaseapp.com");
    const init = {
        method: request.method,
        headers,
        redirect: "manual"
    };
    if (request.method !== "GET" && request.method !== "HEAD") {
        init.body = request.body;
    }
    return fetch(targetUrl, init);
}

export default {
    async fetch(request, env, ctx) {
        syncProcessEnv(env);

        const url = new URL(request.url);
        const pathname = url.pathname;

        // 1. Firebase Auth handler proxy (/__/auth/*)
        if (pathname.startsWith("/__/auth/")) {
            return proxyFirebaseAuth(request, url);
        }

        // 2. Express API routes (/api and /api/*)
        if (pathname === "/api" || pathname.startsWith("/api/")) {
            return expressWorkerHandler.fetch(request, env, ctx);
        }

        // 3. Trailing-slash normalization (trailingSlash: false)
        if (pathname.length > 1 && pathname.endsWith("/")) {
            const trimmed = pathname.replace(/\/+$/, "") || "/";
            return Response.redirect(`${url.origin}${trimmed}${url.search}`, 301);
        }

        // 4. Canonical 301 redirects (matching former vercel.json)
        if (
            pathname === "/index.html" ||
            pathname === "/index" ||
            pathname === "/pages/index.html" ||
            pathname === "/pages/index"
        ) {
            return Response.redirect(`${url.origin}/${url.search}`, 301);
        }

        if (pathname === "/explore") {
            return Response.redirect(`${url.origin}/places${url.search}`, 301);
        }

        const pagesMatch = pathname.match(/^\/pages\/([^/]+?)(?:\.html)?$/);
        if (pagesMatch) {
            const slug = pagesMatch[1];
            const dest = slug === "index" ? "/" : `/${slug}`;
            return Response.redirect(`${url.origin}${dest}${url.search}`, 301);
        }

        const rootHtmlMatch = pathname.match(/^\/([^/]+)\.html$/);
        if (rootHtmlMatch) {
            const slug = rootHtmlMatch[1];
            const dest = slug === "index" ? "/" : `/${slug}`;
            return Response.redirect(`${url.origin}${dest}${url.search}`, 301);
        }

        // 5. Root homepage -> /pages/index.html
        if (pathname === "/") {
            return fetchAssetPage(request, env, "/pages/index.html");
        }

        // 6. Clean page URLs -> /pages/<slug>.html
        const cleanSlug = pathname.slice(1);
        if (!cleanSlug.includes("/") && CLEAN_PAGES.has(cleanSlug)) {
            const status = cleanSlug === "404" ? 404 : null;
            return fetchAssetPage(request, env, `/pages/${cleanSlug}.html`, status);
        }

        // 7. Try Static Assets binding directly if available, then fall back to branded 404 page
        if (env && env.ASSETS && typeof env.ASSETS.fetch === "function") {
            const directRes = await env.ASSETS.fetch(request);
            if (directRes.status !== 404) {
                return directRes;
            }
        }

        return fetchAssetPage(request, env, "/pages/404.html", 404);
    },

    async scheduled(controller, env, ctx) {
        syncProcessEnv(env);
        const cron = controller && controller.cron ? controller.cron : "* * * * *";

        const runTasks = async () => {
            try {
                if (cron === "40 18 * * *" && dataRetention && typeof dataRetention.runDataRetention === "function") {
                    const retentionResult = await dataRetention.runDataRetention({ dryRun: false });
                    console.log(JSON.stringify({ event: "cron_data_retention", cron, ...retentionResult }));
                }
                if (typeof app.dispatchDueReminders === "function") {
                    const dispatchResult = await app.dispatchDueReminders();
                    if (dispatchResult && (dispatchResult.processed > 0 || dispatchResult.error)) {
                        console.log(JSON.stringify({ event: "cron_reminders_dispatch", cron, ...dispatchResult }));
                    }
                }
            } catch (err) {
                console.error(JSON.stringify({
                    event: "cron_error",
                    cron,
                    error: err instanceof Error ? err.message : String(err)
                }));
            }
        };

        ctx.waitUntil(runTasks());
    }
};
