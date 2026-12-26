import handler, { createServerEntry } from "@tanstack/react-start/server-entry";
import { compressResponse } from "@/server/compress";

export default createServerEntry({
	fetch: async (request, options) =>
		compressResponse(request, await handler.fetch(request, options)),
});
