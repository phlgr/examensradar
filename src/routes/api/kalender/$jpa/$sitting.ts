import { createFileRoute } from "@tanstack/react-router";
import { examCalendarFor, MONTHS } from "@/lib/exam-calendar";
import { sittingCalendar } from "@/lib/ics";
import { expectedReleaseDate, medianReleaseOffset } from "@/lib/prediction";
import { jpaPath } from "@/lib/seo";
import { appUrl } from "@/server/app-url";
import { loadOffices } from "@/server/offices";

const asciiFileName = (month: string, year: string) =>
	`klausuren-${month.toLowerCase().replace("ä", "ae")}-${year}.ics`;

export const Route = createFileRoute("/api/kalender/$jpa/$sitting")({
	server: {
		handlers: {
			GET: async ({ params }) => {
				const { jpas, summaryOf, now } = await loadOffices();
				const jpa = jpas.find((office) => office.slug === params.jpa);
				const sitting = jpa
					? examCalendarFor(jpa.slug)?.sittings.find(
							(s) => s.start === params.sitting,
						)
					: undefined;

				if (!jpa || !sitting) {
					return new Response(null, { status: 404 });
				}

				const releaseDates = summaryOf(jpa.slug)?.dates ?? [];
				const [year, month] = params.sitting.split("-");
				const body = sittingCalendar({
					jpaName: jpa.name,
					jpaUrl: `${appUrl()}${jpaPath(jpa.slug)}`,
					sitting,
					expectedResults: expectedReleaseDate(
						sitting,
						medianReleaseOffset(releaseDates),
					),
					now,
				});

				return new Response(body, {
					headers: {
						"Content-Type": "text/calendar; charset=utf-8",
						"Content-Disposition": `attachment; filename="${asciiFileName(MONTHS[Number(month) - 1], year)}"`,
						"Cache-Control": "public, max-age=3600",
					},
				});
			},
		},
	},
});
