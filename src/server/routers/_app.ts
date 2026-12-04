import { router } from "@/server/trpc";
import { adminRouter } from "./admin";
import { emailRouter } from "./email";
import { jpaRouter } from "./jpa";

export const appRouter = router({
	admin: adminRouter,
	email: emailRouter,
	jpa: jpaRouter,
});

export type AppRouter = typeof appRouter;
