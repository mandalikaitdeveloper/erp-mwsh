// The builder writes across four domains, so a successful submit must
// invalidate all four caches — a stale RM list after creating a paired RM is
// the bug this prevents.
export const FG_BUILDER_INVALIDATE_KEYS = [
  ["inventory.fg"],
  ["inventory.rm"],
  ["forecast.recipes"],
  ["suppliers"],
] as const;
