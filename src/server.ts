import handler, { createServerEntry } from "@tanstack/react-start/server-entry";
import { compressResponse } from "@/server/compress";
import { createPageCache } from "@/server/page-cache";

const render = (request: Request) => handler.fetch(request);
const cachedPage = createPageCache(render);

export default createServerEntry({
	// Both are off in development: a cached page would hide code edits for up to
	// a minute, and Vite's dev proxy unpacks the body but keeps
	// `content-encoding`, which leaves browsers with a page they cannot read.
	// The cache holds the plain page; each visitor's encoding is applied after it.
	fetch: import.meta.env.DEV
		? render
		: async (request) => compressResponse(request, await cachedPage(request)),
});
