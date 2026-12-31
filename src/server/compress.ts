import { promisify } from "node:util";
import { brotliCompress, constants, gzip } from "node:zlib";

const brotliAsync = promisify(brotliCompress);
const gzipAsync = promisify(gzip);

const COMPRESSIBLE = /^(text\/(?!event-stream)|application\/(json|xml))/;
const MIN_BYTES = 1024;
/** Close to the smallest output for our pages at about 1 ms each. */
const BROTLI_QUALITY = 5;

function pickEncoding(accept: string | null): "br" | "gzip" | null {
	const accepted = new Set(
		(accept ?? "")
			.split(",")
			.map((entry) =>
				entry
					.trim()
					.toLowerCase()
					.split(/\s*;\s*q=/),
			)
			.filter(([, quality]) => quality === undefined || Number(quality) > 0)
			.map(([name]) => name),
	);
	if (accepted.has("br")) return "br";
	return accepted.has("gzip") ? "gzip" : null;
}

/**
 * Compresses rendered pages; the proxy in front passes bodies through as they
 * are, and Nitro only precompresses static files.
 *
 * `/api/` stays uncompressed: `email.confirm` answers with the manage token,
 * and compressing a secret next to request-controlled text leaks it through
 * the response size (BREACH). Pages marked private and responses that set a
 * cookie are left alone for the same reason.
 */
export async function compressResponse(
	request: Request,
	response: Response,
): Promise<Response> {
	if (
		!response.body ||
		request.method === "HEAD" ||
		new URL(request.url).pathname.startsWith("/api/") ||
		response.headers.has("content-encoding") ||
		response.headers.has("set-cookie") ||
		/\b(private|no-transform)\b/i.test(
			response.headers.get("cache-control") ?? "",
		) ||
		!COMPRESSIBLE.test(response.headers.get("content-type") ?? "")
	) {
		return response;
	}

	const headers = new Headers(response.headers);
	if (!/\baccept-encoding\b/i.test(headers.get("vary") ?? "")) {
		headers.append("vary", "Accept-Encoding");
	}
	const init = {
		status: response.status,
		statusText: response.statusText,
		headers,
	};

	const encoding = pickEncoding(request.headers.get("accept-encoding"));
	if (!encoding) return new Response(response.body, init);

	const body = new Uint8Array(await response.arrayBuffer());
	if (body.byteLength < MIN_BYTES) return new Response(body, init);

	headers.set("content-encoding", encoding);
	headers.delete("content-length");
	const compressed =
		encoding === "br"
			? await brotliAsync(body, {
					params: { [constants.BROTLI_PARAM_QUALITY]: BROTLI_QUALITY },
				})
			: await gzipAsync(body);
	return new Response(new Uint8Array(compressed), init);
}
