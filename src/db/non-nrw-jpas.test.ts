import { expect, test } from "bun:test";
import { extractContent } from "../server/scrape-page.ts";
import { getJpas } from "./index.ts";

const expected = [
	["berlin-brandenburg", "Berlin", ".modul-download__left"],
	["schleswig-holstein", "Schleswig-Holstein", "main .s-richtext"],
	["bremen", "Bremen", "main"],
	["niedersachsen", "Niedersachsen", "#articleContent_158132"],
	[
		"baden-wuerttemberg",
		"Baden-Württemberg",
		'.article__section:has(a[href$=".pdf"])',
	],
	[
		"bayern",
		"Bayern",
		'dt:contains("Aktuelles / Weiteres") + dd li:has(a[href$="mdl.htm"]) strong',
	],
	["thueringen", "Thüringen", "main section.th-box .th-media h2"],
] as const;

const migratedRows = async () => {
	const slugs = new Set<string>(expected.map(([slug]) => slug));
	return (await getJpas()).filter((jpa) => slugs.has(jpa.slug));
};

test("the migration seeds the seven non-NRW offices with their land and selector", async () => {
	const rows = await migratedRows();

	expect(
		rows.map((jpa) => [jpa.slug, jpa.land, jpa.scrapeSelector]).sort(),
	).toEqual(expected.map((row) => [...row]).sort());
	for (const jpa of rows) {
		expect(jpa.scrapeUrl).toBe(jpa.websiteUrl);
		expect(jpa.scrapeUrl).toStartWith("https://");
		expect(jpa.notificationsDisabled).toBe(false);
	}
});

test("the offices carry the short JPA / LJPA name", async () => {
	const names = Object.fromEntries(
		(await migratedRows()).map((jpa) => [jpa.slug, jpa.name]),
	);

	expect(names).toEqual({
		"berlin-brandenburg": "GJPA Berlin-Brandenburg",
		"schleswig-holstein": "JPA Schleswig-Holstein",
		bremen: "JPA Bremen",
		niedersachsen: "LJPA Niedersachsen",
		"baden-wuerttemberg": "LJPA Baden-Württemberg",
		bayern: "LJPA Bayern",
		thueringen: "JPA Thüringen",
	});
});

test("every migrated selector is valid for the scraper's selector engine", () => {
	for (const [, , selector] of expected) {
		expect(extractContent("<html><body></body></html>", selector)).toEqual({
			matched: false,
		});
	}
});
