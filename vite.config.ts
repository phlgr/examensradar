import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

const config = defineConfig({
	resolve: {
		tsconfigPaths: true,
		alias: {
			"@": fileURLToPath(new URL("./src", import.meta.url)),
		},
	},
	plugins: [
		devtools(),
		tailwindcss(),
		// Compressed pages arrive in one piece, so a linked stylesheet would compete
		// with the scripts for a slow connection and could delay the first paint.
		tanstackStart({ server: { build: { inlineCss: true } } }),
		nitro({
			preset: "bun",
			compressPublicAssets: { gzip: true, brotli: true },
			plugins: ["./src/server/plugins/scraper.ts"],
		}),
		viteReact(),
	],
});

export default config;
