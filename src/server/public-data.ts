import { createServerFn } from "@tanstack/react-start";
import { getJpas } from "@/db";
import {
	examTimeline,
	officeStatus,
	olderReleases,
	publicSummary,
} from "@/lib/release-summary";
import { findByParam, loadOffices } from "./offices";

async function loadPublic() {
	const { jpas, summaries, summaryOf, now } = await loadOffices();
	return {
		jpas: jpas.map(({ id, slug, name, websiteUrl, land }) => ({
			id,
			slug,
			name,
			websiteUrl,
			land,
		})),
		summaries,
		summaryOf,
		now,
	};
}

/** Office list and release summaries for the landing, overview and manage pages. */
export const getPublicData = createServerFn({ method: "GET" }).handler(
	async () => {
		const { jpas, summaries } = await loadPublic();
		return { jpas, summaries: summaries.map(publicSummary) };
	},
);

// Offices for the site-wide footer, loaded once by the root route.
export const getFooterOffices = createServerFn({ method: "GET" }).handler(
	async () => {
		const jpas = await getJpas();
		return jpas.map(({ slug, name, land }) => ({ slug, name, land }));
	},
);

export const getOfficeData = createServerFn({ method: "GET" })
	.validator((param: string) => param)
	.handler(async ({ data: param }) => {
		const { jpas, summaryOf, now } = await loadPublic();
		const jpa = findByParam(jpas, param);
		if (!jpa) return null;
		const summary = summaryOf(jpa.slug);
		const dates = summary?.dates ?? [];
		const timeline = examTimeline(jpa.slug, dates, now);
		const entries = timeline?.entries ?? [];
		return {
			jpas,
			jpa,
			summary: summary && publicSummary(summary),
			timeline,
			older: olderReleases(jpa.slug, dates, entries),
			status: officeStatus(summary, entries, now),
			now: now.toISOString(),
		};
	});
