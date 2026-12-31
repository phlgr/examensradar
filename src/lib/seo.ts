import { germanFormat } from "@/lib/time";

export const SITE_URL = "https://examensradar.de";
export const SITE_NAME = "Examensradar";

/**
 * An office slug is its URL segment as-is (`koeln`, `baden-wuerttemberg`):
 * lowercase ASCII words joined by hyphens. Enforced on admin input.
 */
export const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const jpaPath = (slug: string) => `/ergebnisse/${slug}`;

export const formatLongDate = germanFormat({
	day: "numeric",
	month: "long",
	year: "numeric",
});

/** An office page changes when the office is listed, publishes, or its exam calendar is updated. */
export function officeLastmod(
	lastRelease: Date | undefined,
	stand: string | null | undefined,
	listedAt?: Date,
): Date | undefined {
	const standDate = stand
		? new Date(stand.length === 7 ? `${stand}-01` : stand)
		: undefined;
	return latestDate([lastRelease, standDate, listedAt]);
}

export function latestDate(dates: (Date | undefined)[]): Date | undefined {
	return dates.reduce<Date | undefined>(
		(latest, date) => (date && (!latest || date > latest) ? date : latest),
		undefined,
	);
}

const OFFICE_PREFIX: Record<string, string> = {
	OLG: "Justizprüfungsamt beim Oberlandesgericht",
	GJPA: "Gemeinsames Juristisches Prüfungsamt",
	LJPA: "Landesjustizprüfungsamt",
	JPA: "Justizprüfungsamt",
};

/** "LJPA Bayern" → "Landesjustizprüfungsamt Bayern", the name people search for. */
export function officeLongName(name: string): string {
	const [prefix, ...rest] = name.split(" ");
	const long = OFFICE_PREFIX[prefix];
	return long && rest.length > 0 ? `${long} ${rest.join(" ")}` : name;
}

interface SeoOptions {
	title: string;
	description: string;
	path: string;
}

export function seo({ title, description, path }: SeoOptions) {
	const url = `${SITE_URL}${path}`;
	return {
		meta: [
			{ title },
			{ name: "description", content: description },
			{ property: "og:title", content: title },
			{ property: "og:description", content: description },
			{ property: "og:url", content: url },
			{ name: "twitter:title", content: title },
			{ name: "twitter:description", content: description },
		],
		links: [
			{ rel: "canonical", href: url },
			{ rel: "alternate", hrefLang: "de", href: url },
			{ rel: "alternate", hrefLang: "x-default", href: url },
		],
	};
}

export const noindex = { name: "robots", content: "noindex, nofollow" };

export interface Faq {
	question: string;
	answer: string;
	signupCta?: string;
}

/**
 * A JSON-LD block for `head().scripts`. `<` is escaped so no string in the
 * data can close the script tag early.
 */
export function jsonLd(data: Record<string, unknown>) {
	return {
		type: "application/ld+json",
		children: JSON.stringify({
			"@context": "https://schema.org",
			...data,
		}).replace(/</g, "\\u003c"),
	};
}

export function faqJsonLd(faqs: Faq[]) {
	return jsonLd({
		"@type": "FAQPage",
		mainEntity: faqs.map((faq) => ({
			"@type": "Question",
			name: faq.question,
			acceptedAnswer: { "@type": "Answer", text: faq.answer },
		})),
	});
}
