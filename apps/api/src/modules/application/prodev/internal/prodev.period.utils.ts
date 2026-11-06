export type ProdevPeriod = { year: number; month: number };

/** The month `offset` months from `base`. The offset may be negative. */
export const shiftPeriod = (base: ProdevPeriod, offset: number): ProdevPeriod => {
    const index = base.year * 12 + (base.month - 1) + offset;
    return { year: Math.floor(index / 12), month: (index % 12) + 1 };
};

/** The `months` months that end right before `anchor`, oldest first. */
export const periodsBefore = (anchor: ProdevPeriod, months: number): ProdevPeriod[] =>
    Array.from({ length: months }, (_, index) => shiftPeriod(anchor, index - months));

/** The `months` months that start at `start`, oldest first. */
export const periodsFrom = (start: ProdevPeriod, months: number): ProdevPeriod[] =>
    Array.from({ length: months }, (_, index) => shiftPeriod(start, index));

export const periodKey = (period: ProdevPeriod): string => `${period.year}-${period.month}`;

export const currentPeriod = (now: Date = new Date()): ProdevPeriod => ({
    year: now.getUTCFullYear(),
    month: now.getUTCMonth() + 1,
});
