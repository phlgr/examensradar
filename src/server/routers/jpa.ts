import { TRPCError } from "@trpc/server";
import { z } from "zod";
import {
	createJpa,
	deleteJpa,
	dropScrapeBaseline,
	getJpaById,
	getJpas,
	getScrapeStates,
	getSubscriptionCountsByJpa,
	updateJpa,
} from "@/db";
import { LAENDER } from "@/lib/laender";
import { SLUG_PATTERN } from "@/lib/seo";
import { checkJpa } from "@/server/scraper";
import { adminProcedure, router } from "@/server/trpc";

const slugInput = z
	.string()
	.regex(SLUG_PATTERN, "Slug: nur a–z, 0–9 und Bindestriche, z. B. koeln");

export const jpaRouter = router({
	adminList: adminProcedure.query(() => getJpas()),

	getById: adminProcedure
		.input(z.object({ id: z.string() }))
		.query(({ input }) => getJpaById(input.id)),

	create: adminProcedure
		.input(
			z.object({
				name: z.string().min(1),
				slug: slugInput,
				websiteUrl: z.string().url().nullable().optional(),
				scrapeUrl: z.string().url().nullable().optional(),
				scrapeSelector: z.string().min(1).nullable().optional(),
				land: z.enum(LAENDER).nullable().optional(),
			}),
		)
		.mutation(async ({ input }) => {
			const jpa = await createJpa(input);
			await checkJpa(jpa);
			return jpa;
		}),

	update: adminProcedure
		.input(
			z.object({
				id: z.string(),
				name: z.string().min(1).optional(),
				slug: slugInput.optional(),
				websiteUrl: z.string().url().nullable().optional(),
				scrapeUrl: z.string().url().nullable().optional(),
				scrapeSelector: z.string().min(1).nullable().optional(),
				land: z.enum(LAENDER).nullable().optional(),
				notificationsDisabled: z.boolean().optional(),
			}),
		)
		.mutation(async ({ input }) => {
			const { id, ...data } = input;
			const existing = await getJpaById(id);
			if (!existing) {
				throw new TRPCError({ code: "NOT_FOUND", message: "JPA not found" });
			}

			const updated = await updateJpa(id, data);

			const scrapeConfigChanged =
				(data.scrapeUrl !== undefined &&
					data.scrapeUrl !== existing.scrapeUrl) ||
				(data.scrapeSelector !== undefined &&
					data.scrapeSelector !== existing.scrapeSelector);

			if (updated && scrapeConfigChanged) {
				await dropScrapeBaseline(id);
				await checkJpa(updated);
			}

			return updated;
		}),

	delete: adminProcedure
		.input(z.object({ id: z.string() }))
		.mutation(async ({ input }) => {
			await deleteJpa(input.id);
			return { success: true };
		}),

	getSubscriptionCounts: adminProcedure.query(async () => {
		const counts = await getSubscriptionCountsByJpa();
		return Object.fromEntries(counts);
	}),

	getScrapeStates: adminProcedure.query(async () => {
		const states = await getScrapeStates();
		return Object.fromEntries(states.map((state) => [state.jpaId, state]));
	}),

	scrapeNow: adminProcedure
		.input(z.object({ id: z.string() }))
		.mutation(async ({ input }) => {
			const jpa = await getJpaById(input.id);
			if (!jpa) {
				throw new TRPCError({ code: "NOT_FOUND", message: "JPA not found" });
			}
			return checkJpa(jpa);
		}),
});
