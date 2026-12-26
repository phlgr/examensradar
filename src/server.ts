import handler, { createServerEntry } from "@tanstack/react-start/server-entry";
import { compressResponse } from "@/server/compress";

export default createServerEntry({
	fetch: async (request, options) => {
		const response = await handler.fetch(request, options);
		// Vite's dev proxy unpacks the body but keeps `content-encoding`, which
		// leaves browsers with a page they cannot read.
		return import.meta.env.DEV ? response : compressResponse(request, response);
	},
});
