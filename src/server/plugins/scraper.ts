import { definePlugin } from "nitro";
import { startScraper } from "@/server/scraper";

export default definePlugin(() => {
	startScraper();
});
