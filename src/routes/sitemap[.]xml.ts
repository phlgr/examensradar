import { createFileRoute } from "@tanstack/react-router";
import { examCalendarFor } from "@/lib/exam-calendar";
import { jpaPath, latestDate, officeLastmod, SITE_URL } from "@/lib/seo";
import { loadOffices } from "@/server/offices";

export const Route = createFileRoute("/sitemap.xml")({
	server: {
		handlers: {
			GET: async () => {
				const { jpas, summaryOf } = await loadOffices();
				const lastmodOf = (date: Date | undefined) =>
					date ? `<lastmod>${date.toISOString().slice(0, 10)}</lastmod>` : "";
				const offices = jpas.map((jpa) => ({
					path: jpaPath(jpa.slug),
					lastmod: officeLastmod(
						summaryOf(jpa.slug)?.lastRelease,
						examCalendarFor(jpa.slug)?.stand,
						jpa.createdAt,
					),
				}));
				// The landing and overview pages list every office.
				const latest = lastmodOf(latestDate(offices.map((o) => o.lastmod)));

				const urls = [
					{ path: "/", lastmod: latest },
					{ path: "/ergebnisse", lastmod: latest },
					...offices.map((o) => ({
						path: o.path,
						lastmod: lastmodOf(o.lastmod),
					})),
				];

				const body = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((url) => `<url><loc>${SITE_URL}${url.path}</loc>${url.lastmod}</url>`).join("\n")}
</urlset>
`;
				return new Response(body, {
					headers: {
						"Content-Type": "application/xml; charset=utf-8",
						"Cache-Control": "public, max-age=3600",
					},
				});
			},
		},
	},
});
