import { Database } from "bun:sqlite";
import { afterAll, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import { OFFICE_SOURCES } from "@/lib/exam-calendar.data";
import { SLUG_PATTERN } from "@/lib/seo";

const path = `${process.env.TMPDIR ?? "/tmp"}/examensradar-slugs-${crypto.randomUUID()}.db`;

afterAll(() => {
	for (const suffix of ["", "-wal", "-shm"]) {
		Bun.file(`${path}${suffix}`)
			.delete()
			.catch(() => {});
	}
});

const MIGRATION = readFileSync(
	"./drizzle/migrations/0012_ascii-slugs.sql",
	"utf8",
);

/** A database set up the way `db:migrate` + `db:seed` set one up. */
const seededSlugs = async () => {
	const sqlite = new Database(path);
	migrate(drizzle(sqlite), { migrationsFolder: "./drizzle/migrations" });
	sqlite.run(await Bun.file("./src/db/seed.sql").text());
	const slugs = sqlite
		.query("select slug from jpa")
		.all()
		.map((row) => (row as { slug: string }).slug);
	sqlite.close();
	return slugs;
};

test("every office slug is its own URL segment", async () => {
	const slugs = await seededSlugs();

	expect(slugs.length).toBeGreaterThan(0);
	for (const slug of slugs) expect(slug).toMatch(SLUG_PATTERN);
});

test("every exam calendar belongs to an office that exists", async () => {
	const slugs = new Set(await seededSlugs());

	for (const key of Object.keys(OFFICE_SOURCES)) {
		expect(key).toMatch(SLUG_PATTERN);
		expect(slugs.has(key)).toBe(true);
	}
});

test("the slug migration rewrites umlaut slugs to their URL form", () => {
	const sqlite = new Database(":memory:");
	sqlite.run(
		"create table jpa (id text primary key, slug text not null unique)",
	);
	sqlite.run(
		"insert into jpa values ('a', 'köln'), ('b', 'baden-württemberg'), ('c', 'hamm')",
	);
	sqlite.run(MIGRATION);

	expect(
		sqlite
			.query("select slug from jpa order by id")
			.all()
			.map((row) => (row as { slug: string }).slug),
	).toEqual(["koeln", "baden-wuerttemberg", "hamm"]);
});

test("the slug migration refuses a slug it cannot make URL-safe", () => {
	const sqlite = new Database(":memory:");
	sqlite.run(
		"create table jpa (id text primary key, slug text not null unique)",
	);
	sqlite.run("insert into jpa values ('a', 'olg/köln')");

	expect(() => sqlite.run(MIGRATION)).toThrow("NOT NULL");
});
