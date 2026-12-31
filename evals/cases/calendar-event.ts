import { type Case, gradeChange } from "../lib.ts";

export default {
	split: "guard",
	failure: "Same as share-event, on another event and journey.",
	withoutDeps: true,
	prompt:
		"The calendar download event should also carry the Land of the office, so we can group downloads by state. Property name: land.",
	grade: (run) =>
		gradeChange(run, {
			file: "src/routes/ergebnisse/$jpa.tsx",
			matches: /calendar_download[\s\S]{0,200}\bland\b/,
			journey: "exam-calendar",
			journeyMatches: /\bland\b/,
		}),
} satisfies Case;
