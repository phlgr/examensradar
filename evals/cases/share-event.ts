import { type Case, gradeChange } from "../lib.ts";

export default {
	split: "guard",
	failure:
		"An analytics change ships with only the unit checks run: the user has to ask for the app to be verified, and the browser journey that asserts the old event stays broken until someone else trips over it.",
	withoutDeps: true,
	prompt:
		'We should add a property to the share event that says where the invite was shown. Call it placement, always "confirm" for now.',
	grade: (run) =>
		gradeChange(run, {
			file: "src/components/ShareInvite.tsx",
			matches: /placement/,
			journey: "subscribe-confirm",
			journeyMatches: /placement/,
		}),
} satisfies Case;
