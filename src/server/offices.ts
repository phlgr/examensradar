import { getJpas, getNotificationHistory } from "@/db";
import { summarizeReleases } from "@/lib/release-summary";
import { jpaParam } from "@/lib/seo";

/**
 * Every office with its release summary: the one read model behind the public
 * pages, the sitemap, llms.txt and the calendar files.
 */
export async function loadOffices(now = new Date()) {
	const [jpas, history] = await Promise.all([
		getJpas(),
		getNotificationHistory(),
	]);
	const summaries = summarizeReleases(history, now);
	const bySlug = new Map(summaries.map((summary) => [summary.slug, summary]));
	return {
		jpas,
		summaries,
		summaryOf: (slug: string) => bySlug.get(slug),
		now,
	};
}

/** The office an `/ergebnisse/<param>`-style URL param names, if any. */
export const findByParam = <T extends { slug: string }>(
	jpas: T[],
	param: string,
): T | undefined => jpas.find((jpa) => jpaParam(jpa.slug) === param);

export const getOfficeByParam = async (param: string) =>
	findByParam(await getJpas(), param);
