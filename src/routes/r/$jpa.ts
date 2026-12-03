import { createFileRoute } from "@tanstack/react-router";
import { getClientIp } from "@/server/client-ip";
import { followResultsLink, redirectTo } from "@/server/tracked-link";

/** The results button in mails: redirects to the office, reports to Rybbit. */
export const Route = createFileRoute("/r/$jpa")({
	server: {
		handlers: {
			GET: async ({ params, request }) =>
				redirectTo(
					(
						await followResultsLink(params.jpa, {
							ip: getClientIp(request),
							userAgent: request.headers.get("User-Agent"),
						})
					).location,
				),
			// Link scanners in mail gateways often probe with HEAD; those are
			// not readers, so they get the redirect without being reported.
			HEAD: async ({ params }) =>
				redirectTo((await followResultsLink(params.jpa)).location),
		},
	},
});
