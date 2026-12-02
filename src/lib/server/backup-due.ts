/** Whether an automatic backup is due, given when the last one was made. Kept apart for testing. */
export function backupDue(lastAt: number | null, now: number, everyHours: number): boolean {
	if (everyHours <= 0) return false;
	return lastAt === null || now - lastAt >= everyHours * 3_600_000;
}
