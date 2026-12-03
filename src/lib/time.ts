export const MS_PER_DAY = 86_400_000;

/** Whole days from `from` until `to`, rounded up; negative once `to` is past. */
export const daysUntil = (from: Date, to: Date) =>
	Math.ceil((to.getTime() - from.getTime()) / MS_PER_DAY);

export function median(values: number[]): number {
	const sorted = [...values].sort((a, b) => a - b);
	const mid = Math.floor(sorted.length / 2);
	return sorted.length % 2 === 0
		? (sorted[mid - 1] + sorted[mid]) / 2
		: sorted[mid];
}
