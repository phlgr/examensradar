import { TRPCError } from "@trpc/server";
import { z } from "zod";
import { deleteAdminSession } from "@/db";
import {
	buildAdminCookie,
	createAdminToken,
	getAdminTokenFromRequest,
	verifyAdminPassword,
	verifyAdminToken,
} from "@/server/admin-auth";
import { publicProcedure, router } from "@/server/trpc";

export const adminRouter = router({
	session: publicProcedure.query(async ({ ctx }) => {
		const token = getAdminTokenFromRequest(ctx.request);
		return { authenticated: token ? await verifyAdminToken(token) : false };
	}),

	login: publicProcedure
		.input(z.object({ password: z.string().min(1) }))
		.mutation(async ({ ctx, input }) => {
			if (!verifyAdminPassword(input.password)) {
				throw new TRPCError({
					code: "UNAUTHORIZED",
					message: "Falsches Passwort",
				});
			}
			ctx.resHeaders.append(
				"Set-Cookie",
				buildAdminCookie(await createAdminToken()),
			);
			return { ok: true };
		}),

	logout: publicProcedure.mutation(async ({ ctx }) => {
		const token = getAdminTokenFromRequest(ctx.request);
		if (token) await deleteAdminSession(token);
		ctx.resHeaders.append("Set-Cookie", buildAdminCookie("", 0));
		return { ok: true };
	}),
});
