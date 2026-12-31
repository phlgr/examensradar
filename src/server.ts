import handler, { createServerEntry } from "@tanstack/react-start/server-entry";
import { createPageCache } from "@/server/page-cache";

const render = (request: Request) => handler.fetch(request);

export default createServerEntry({
	// In development a cached page would hide code edits for up to a minute.
	fetch: import.meta.env.DEV ? render : createPageCache(render),
});
