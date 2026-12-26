import handler, { createServerEntry } from "@tanstack/react-start/server-entry";
import { createPageCache } from "@/server/page-cache";

export default createServerEntry({
	fetch: createPageCache((request) => handler.fetch(request)),
});
