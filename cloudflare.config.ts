module.exports = (async () => {
    const { bindings, defineConfig, triggers } = await import("cf/config");

    return defineConfig({
        worker: {
            name: "calambiyahe",
            entrypoint: "./worker/index.mjs",
            compatibilityDate: "2026-12-17",
            compatibilityFlags: ["nodejs_compat"],
            observability: {
                enabled: true,
                logs: { enabled: true, headSamplingRate: 1 },
                traces: { enabled: true, headSamplingRate: 0.1 }
            },
            assets: {
                htmlHandling: "none",
                notFoundHandling: "none",
                runWorkerFirst: [
                    "/",
                    "/index",
                    "/index.html",
                    "/explore",
                    "/pages/*",
                    "/*.html",
                    "/__/auth/*",
                    "/api",
                    "/api/*"
                ]
            },
            workersDev: true,
            triggers: [
                // Custom domain routes (active immediately once Hostinger nameservers point to Cloudflare)
                triggers.fetch({ pattern: "calzadaph.com/*", zone: "calzadaph.com" }),
                triggers.fetch({ pattern: "www.calzadaph.com/*", zone: "calzadaph.com" }),
                // Every minute: dispatch due Smart Travel Reminders
                triggers.scheduled({ schedule: "* * * * *" }),
                // Daily at 18:40 UTC (2:40 AM Manila): run data retention cleanup
                triggers.scheduled({ schedule: "40 18 * * *" })
            ],
            env: {
                ASSETS: bindings.assets(),
                PRODUCTION_ORIGIN: bindings.text("https://calzadaph.com"),
                DRY_RUN_EMAIL: bindings.text("false"),
                GROQ_API_KEY: bindings.secret(),
                CARTO_API_KEY: bindings.secret(),
                GMAIL_USER: bindings.secret(),
                GMAIL_APP_PASSWORD: bindings.secret(),
                ADMIN_ALERT_EMAIL: bindings.secret(),
                CLOUDINARY_CLOUD_NAME: bindings.secret(),
                CLOUDINARY_API_KEY: bindings.secret(),
                CLOUDINARY_API_SECRET: bindings.secret(),
                CRON_SECRET: bindings.secret(),
                TOMTOM_API_KEY: bindings.secret(),
                GEOAPIFY_KEY: bindings.secret(),
                FIREBASE_SERVICE_ACCOUNT_KEY: bindings.secret()
            }
        }
    });
})();
