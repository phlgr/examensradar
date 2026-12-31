import { expect, test } from "bun:test";
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { compressResponse } from "./compress.ts";

const PAGE = `<p>${"Ergebnisse ".repeat(500)}</p>`;

const respond = (
	acceptEncoding: string | null,
	{
		path = "/",
		method = "GET",
		body = PAGE,
		headers = { "content-type": "text/html; charset=utf-8" },
	}: {
		path?: string;
		method?: string;
		body?: string;
		headers?: Record<string, string>;
	} = {},
) =>
	compressResponse(
		new Request(`https://example.org${path}`, {
			method,
			headers: acceptEncoding ? { "accept-encoding": acceptEncoding } : {},
		}),
		new Response(body, { status: 200, headers }),
	);

test("a page is compressed in the best encoding the browser accepts", async () => {
	const br = await respond("gzip, deflate, br, zstd");
	expect(br.headers.get("content-encoding")).toBe("br");
	expect(br.headers.get("vary")).toBe("Accept-Encoding");
	expect(brotliDecompressSync(await br.arrayBuffer()).toString()).toBe(PAGE);

	const gzip = await respond("br;q=0, gzip;q=0.5");
	expect(gzip.headers.get("content-encoding")).toBe("gzip");
	expect(gunzipSync(await gzip.arrayBuffer()).toString()).toBe(PAGE);
});

test("a client without compression gets the plain page, marked as varying", async () => {
	for (const accept of [null, "identity", "br;q=0"]) {
		const plain = await respond(accept);
		expect(plain.headers.get("content-encoding")).toBeNull();
		expect(plain.headers.get("vary")).toBe("Accept-Encoding");
		expect(await plain.text()).toBe(PAGE);
	}
});

test("API answers, personal pages, encoded bodies, images, tiny bodies and HEAD pass through", async () => {
	const untouched = await Promise.all([
		respond("br", { path: "/api/trpc/email.confirm" }),
		respond("br", { headers: { "content-type": "image/png" } }),
		respond("br", { headers: { "content-type": "text/event-stream" } }),
		respond("br", {
			headers: { "content-type": "text/html", "cache-control": "private" },
		}),
		respond("br", {
			headers: { "content-type": "text/html", "set-cookie": "a=b" },
		}),
		respond("br", { body: "kurz" }),
		respond("br", { method: "HEAD" }),
	]);
	for (const response of untouched) {
		expect(response.headers.get("content-encoding")).toBeNull();
	}

	const encoded = await respond("br", {
		headers: { "content-type": "text/html", "content-encoding": "gzip" },
	});
	expect(encoded.headers.get("content-encoding")).toBe("gzip");
	expect(await encoded.text()).toBe(PAGE);
});
