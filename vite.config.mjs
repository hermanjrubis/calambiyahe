import { defineConfig } from "vite";
import { cloudflare } from "@cloudflare/vite-plugin";

export default defineConfig({
    plugins: [
        cloudflare()
    ],
    environments: {
        calambiyahe: {
            optimizeDeps: {
                include: [
                    "./server/server.js",
                    "./server/data-retention.js"
                ]
            }
        }
    }
});
