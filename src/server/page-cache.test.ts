import { expect, test } from "bun:test";
import { createPageCache } from "./page-cache.ts";

const setup = () => {
	const state = {
		now: new Date(2026, 11, 26, 12),
		version: 0,
		renders: 0,
		seen: [] as Request[],
		status: 200,
		headers: {} as Record<string, string>,
		gate: Promise.resolve(),
	};
	const get = createPageCache(
		async (request) => {
			state.seen.push(request);
			const n = ++state.renders;
			await state.gate;
			return new Response(`render ${n}`, {
				status: state.status,
				headers: state.headers,
			});
		},
		{ clock: () => state.now, version: () => state.version },
	);
	const text = async (path: string, init?: RequestInit) =>
		(await get(new Request(`http://x${path}`, init))).text();
	return { state, get, text };
};

test("shares one render, also for a burst", async () => {
	const { state, text } = setup();
	const all = await Promise.all(Array.from({ length: 200 }, () => text("/")));
	expect(new Set(all)).toEqual(new Set(["render 1"]));
	expect(state.renders).toBe(1);
});

test("a write, local midnight and the TTL each render anew", async () => {
	const { state, text } = setup();
	await text("/");
	state.version++;
	expect(await text("/")).toBe("render 2");
	state.now = new Date(2026, 11, 26, 23, 59, 59, 900);
	expect(await text("/")).toBe("render 3");
	state.now = new Date(2026, 11, 27);
	expect(await text("/")).toBe("render 4");
	state.now = new Date(2026, 11, 27, 0, 1);
	expect(await text("/")).toBe("render 5");
});

test("a write during a render is not hidden by that render", async () => {
	const { state, text } = setup();
	let open = () => {};
	state.gate = new Promise((r) => {
		open = r;
	});
	const old = text("/");
	state.version++;
	const fresh = text("/");
	open();
	expect([await old, await fresh, await text("/")]).toEqual([
		"render 1",
		"render 2",
		"render 2",
	]);
});

test("credentials, queries, other paths and methods never share", async () => {
	const { state, text } = setup();
	for (const p of [
		"/subscriptions",
		"/subscriptions?manage=t",
		"/ergebnisse?x=1",
		"/admin",
		"/confirm/x",
		"/unsubscribe/x",
		"/api/trpc/email.me",
	]) {
		await text(p);
		await text(p);
	}
	await text("/", { method: "HEAD" });
	await text("/", { method: "HEAD" });
	expect(state.renders).toBe(16);
	await text("/", { headers: { cookie: "examensradar_manage=secret" } });
	expect(state.seen.at(-1)?.headers.get("cookie")).toBeNull();
});

test("errors, 404s, cookies and private pages are not kept", async () => {
	const { state, text } = setup();
	state.status = 404;
	await text("/ergebnisse/nope");
	expect(await text("/ergebnisse/nope")).toBe("render 2");
	state.status = 200;
	state.headers = { "set-cookie": "a=b" };
	await text("/");
	expect(await text("/")).toBe("render 4");
	state.headers = { "cache-control": "private, no-store" };
	await text("/");
	expect(await text("/")).toBe("render 6");
});
