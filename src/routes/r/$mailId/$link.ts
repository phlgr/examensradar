import { createFileRoute } from "@tanstack/react-router";
import { followLegacyMailLink, redirectTo } from "@/server/tracked-link";

/** Legacy per-mail links; redirect only, never reported. See tracked-link.ts. */
export const Route = createFileRoute("/r/$mailId/$link")({
	server: {
		handlers: {
			GET: async ({ params }) =>
				redirectTo(await followLegacyMailLink(params.mailId, params.link)),
			HEAD: async ({ params }) =>
				redirectTo(await followLegacyMailLink(params.mailId, params.link)),
		},
	},
});
