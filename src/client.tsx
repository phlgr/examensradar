import rybbit from "@rybbit/js";
import { StartClient } from "@tanstack/react-start/client";
import { StrictMode, startTransition } from "react";
import { hydrateRoot } from "react-dom/client";
import {
	ANALYTICS_MASK_PATTERNS,
	RYBBIT_HOST,
	RYBBIT_SITE_ID,
} from "@/lib/analytics";

window.rybbit = rybbit;
void rybbit.init({
	analyticsHost: RYBBIT_HOST,
	siteId: RYBBIT_SITE_ID,
	maskPatterns: ANALYTICS_MASK_PATTERNS,
});

startTransition(() => {
	hydrateRoot(
		document,
		<StrictMode>
			<StartClient />
		</StrictMode>,
	);
});
