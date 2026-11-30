import { createFileRoute } from "@tanstack/react-router";
import { getClientIp } from "@/lib/client-ip";
import { followTrackedLink } from "@/server/tracked-link";

const redirect = ({ location }: { location: string }) =>
	new Response(null, {
		status: 302,
		headers: {
			Location: location,
			"Cache-Control": "no-store",
			// The mail id stays here; the office's site only sees examensradar.de.
			"Referrer-Policy": "origin",
			"X-Robots-Tag": "noindex",
		},
	});

/** Redirect for links in our mails; clicks are reported to Rybbit. */
export const Route = createFileRoute("/r/$mailId/$link")({
	server: {
		handlers: {
			GET: async ({ params, request }) =>
				redirect(
					await followTrackedLink(params.mailId, params.link, {
						ip: getClientIp(request),
						userAgent: request.headers.get("User-Agent"),
					}),
				),
			// Link scanners in mail gateways often probe with HEAD; those are
			// not readers, so they get the redirect without being reported.
			HEAD: async ({ params }) =>
				redirect(await followTrackedLink(params.mailId, params.link)),
		},
	},
});
