import { publicDataVersion } from "@/db";
import { localIsoDate } from "@/lib/exam-calendar";

const TTL_MS = 60_000;

/**
 * The landing page, the office index and the office pages: the same HTML for
 * every visitor. `/subscriptions` is left out on purpose. Its HTML is the same
 * for everyone too, but it is the page that shows a subscriber's own data, so
 * it must stay safe to render that on the server one day.
 */
const SHARED_PAGE = /^\/(?:ergebnisse(?:\/[a-z0-9-]+)?)?$/;

interface Page {
	key: string;
	expires: number;
	response: Promise<{
		body: Uint8Array<ArrayBuffer>;
		init: ResponseInit;
		shared: boolean;
	}>;
}

export const createPageCache = (
	render: (request: Request) => Response | Promise<Response>,
	{ clock = () => new Date(), version = publicDataVersion } = {},
) => {
	const pages = new Map<string, Page>();

	return async (request: Request): Promise<Response> => {
		const url = new URL(request.url);
		const shared =
			request.method === "GET" &&
			// `?manage=` carries a credential; any query string skips the cache.
			url.search === "" &&
			SHARED_PAGE.test(url.pathname) &&
			(request.headers.get("accept") ?? "*/*").match(/text\/html|\*\/\*/);
		if (!shared) return render(request);

		const now = clock();
		const key = `${version()} ${localIsoDate(now)}`;
		let page = pages.get(url.pathname);
		if (!page || page.key !== key || page.expires <= now.getTime()) {
			const fresh: Page = {
				key,
				expires: now.getTime() + TTL_MS,
				// Rendered without the visitor's headers, so none can end up in it.
				response: Promise.resolve(
					render(new Request(url, { headers: { accept: "text/html" } })),
				).then(async (response) => ({
					body: await response.bytes(),
					init: { status: response.status, headers: response.headers },
					shared:
						response.status === 200 &&
						!response.headers.has("set-cookie") &&
						!/\b(private|no-store)\b/i.test(
							response.headers.get("cache-control") ?? "",
						),
				})),
			};
			page = fresh;
			pages.set(url.pathname, fresh);
			const drop = () => {
				if (pages.get(url.pathname) === fresh) pages.delete(url.pathname);
			};
			fresh.response.then((r) => r.shared || drop(), drop);
		}
		const { body, init } = await page.response;
		return new Response(body, init);
	};
};
