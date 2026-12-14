import { createHash } from "node:crypto";
import * as cheerio from "cheerio";

const TIMEOUT_MS = 30_000;
const RETRIES = 3;
const INITIAL_RETRY_DELAY_MS = 1_000;
const MAX_RETRY_DELAY_MS = 10_000;

const LEGACY_CHANGEBOT_USER_AGENT =
	"Mozilla/5.0 (compatible; WebsiteChangeDetection/1.0)";

/**
 * berlin.de's CDN (Bunny Shield) answers requests without Accept-Language
 * with a 403 JavaScript challenge; with it, the page is served normally.
 */
export const ACCEPT_LANGUAGE = "de-DE,de";

export async function fetchPage(url: string): Promise<string> {
	let lastError: unknown;

	for (let attempt = 1; attempt <= RETRIES; attempt++) {
		try {
			const response = await fetch(url, {
				signal: AbortSignal.timeout(TIMEOUT_MS),
				headers: {
					"User-Agent": LEGACY_CHANGEBOT_USER_AGENT,
					"Accept-Language": ACCEPT_LANGUAGE,
				},
			});

			if (!response.ok) {
				throw new Error(`HTTP ${response.status}: ${response.statusText}`);
			}

			return await response.text();
		} catch (error) {
			lastError = error;
			if (attempt < RETRIES) {
				await Bun.sleep(
					Math.min(
						INITIAL_RETRY_DELAY_MS * 2 ** (attempt - 1),
						MAX_RETRY_DELAY_MS,
					),
				);
			}
		}
	}

	throw lastError instanceof Error ? lastError : new Error(String(lastError));
}

export type Extraction =
	| { matched: true; content: string }
	| { matched: false };

export function extractContent(html: string, selector: string): Extraction {
	const $ = cheerio.load(html);
	const element = $(selector).first();

	if (element.length === 0) return { matched: false };

	return { matched: true, content: (element.html() ?? element.text()).trim() };
}

export function hashContent(content: string): string {
	return createHash("sha256").update(content).digest("hex");
}
