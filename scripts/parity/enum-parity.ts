export type EnumMismatch = {
  shared: string;
  prisma: string;
  onlyShared: string[];
  onlyPrisma: string[];
};
export type EnumResult = {
  mismatches: EnumMismatch[];
  skipped: { name: string; side: "shared" | "prisma" }[];
};

export const normalizeName = (n: string): string => n.replace(/_/g, "").toUpperCase();

export const parsePrismaEnums = (schema: string): Map<string, string[]> => {
  const out = new Map<string, string[]>();
  const re = /enum\s+(\w+)\s*\{([^}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(schema)) !== null) {
    const name = m[1]!;
    const members = m[2]!
      .split("\n")
      .map((l) => l.replace(/\/\/.*$/, "").trim())
      .map((l) => l.split(/\s+/)[0] ?? "")
      .filter((l) => /^[A-Za-z_]\w*$/.test(l));
    out.set(name, members);
  }
  return out;
};

/** `sharedName → Prisma enum name` for pairs that `normalizeName` cannot match (for example RM_ANCHOR_ROLES → RmAnchorRole). */
export type EnumNameAliases = Record<string, string>;

export const checkEnumParity = (
  shared: Record<string, readonly string[]>,
  prisma: Map<string, string[]>,
  aliases: EnumNameAliases = {},
): EnumResult => {
  const prismaByNorm = new Map<string, { name: string; members: string[] }>();
  for (const [name, members] of prisma) prismaByNorm.set(normalizeName(name), { name, members });

  const mismatches: EnumMismatch[] = [];
  const skipped: EnumResult["skipped"] = [];
  const pairedNorms = new Set<string>();

  for (const [sharedName, arr] of Object.entries(shared)) {
    const aliased = aliases[sharedName];
    const p = prismaByNorm.get(normalizeName(aliased ?? sharedName));
    if (!p) {
      skipped.push({ name: sharedName, side: "shared" });
      continue;
    }
    pairedNorms.add(normalizeName(p.name));
    const s = new Set(arr);
    const pm = new Set(p.members);
    const onlyShared = [...s].filter((x) => !pm.has(x));
    const onlyPrisma = [...pm].filter((x) => !s.has(x));
    if (onlyShared.length || onlyPrisma.length) {
      mismatches.push({ shared: sharedName, prisma: p.name, onlyShared, onlyPrisma });
    }
  }
  for (const [norm, { name }] of prismaByNorm) {
    if (!pairedNorms.has(norm)) skipped.push({ name, side: "prisma" });
  }
  return { mismatches, skipped };
};

// --- inline copies of a Prisma enum in packages/shared/src (L348) ---

export type SharedSource = { file: string; text: string };
export type InlineEnumCopy = {
  file: string;
  line: number;
  prisma: string;
  /** The array of `enums.ts` that pairs with the Prisma enum, or `null` when none exists. */
  sharedArray: string | null;
};
/** A known copy: `count` copies of the Prisma enum in the file. Each entry needs a reason. */
export type InlineBaselineEntry = { file: string; prisma: string; count: number; reason: string };

const ENUM_LITERAL = /z\s*\.enum\(\s*\[([^\]]*)\]/g;
const STRING_LITERAL = /(["'])((?:(?!\1).)*)\1/g;

const lineOf = (text: string, index: number): number => text.slice(0, index).split("\n").length;

const isCommentLine = (text: string, index: number): boolean => {
  const lineStart = text.lastIndexOf("\n", index) + 1;
  const before = text.slice(lineStart, index);
  return /^\s*(\/\/|\*|\/\*)/.test(before) || before.includes("//");
};

const literalValues = (body: string): string[] =>
  [...body.replace(/\/\/.*$/gm, "").matchAll(STRING_LITERAL)].map((m) => m[2]!);

/** Finds every `z.enum([...])` literal whose value set equals a Prisma enum (equal set only, no subsets). Skips `*.test.ts`. */
export const findInlineEnumCopies = (
  sources: SharedSource[],
  prisma: Map<string, string[]>,
  sharedArrays: Record<string, readonly string[]>,
  aliases: EnumNameAliases = {},
): InlineEnumCopy[] => {
  const arrayFor = (prismaName: string): string | null =>
    Object.keys(sharedArrays).find(
      (key) => aliases[key] === prismaName || (aliases[key] === undefined && normalizeName(key) === normalizeName(prismaName)),
    ) ?? null;

  const copies: InlineEnumCopy[] = [];
  for (const { file, text } of sources) {
    if (file.endsWith(".test.ts")) continue;
    for (const match of text.matchAll(ENUM_LITERAL)) {
      const index = match.index ?? 0;
      if (isCommentLine(text, index)) continue;
      const values = new Set(literalValues(match[1]!));
      if (values.size === 0) continue;
      // Two Prisma enums can share one value set (ItemType and MovementEntityType). Sort by name: the pick stays stable.
      const equal = [...prisma]
        .filter(([, members]) => members.length === values.size && members.every((member) => values.has(member)))
        .sort(([a], [b]) => a.localeCompare(b));
      if (equal.length === 0) continue;
      const paired = equal.find(([name]) => arrayFor(name) !== null) ?? equal[0]!;
      copies.push({
        file,
        line: lineOf(text, index + match[0].indexOf(".enum")),
        prisma: paired[0],
        sharedArray: arrayFor(paired[0]),
      });
    }
  }
  return copies;
};

const copyMessage = (copy: InlineEnumCopy): string =>
  `${copy.file}:${copy.line} inline copy of Prisma enum ${copy.prisma}: ` +
  (copy.sharedArray ? `use ${copy.sharedArray} from enums.ts` : `Prisma enum ${copy.prisma} has no array in enums.ts`);

/**
 * One error per copy that the baseline does not cover. A baseline entry that finds fewer copies than its
 * `count` (or none) is a stale baseline error, so the list can only shrink.
 */
export const checkInlineEnumCopies = (
  sources: SharedSource[],
  prisma: Map<string, string[]>,
  sharedArrays: Record<string, readonly string[]>,
  baseline: readonly InlineBaselineEntry[],
  aliases: EnumNameAliases = {},
): string[] => {
  const groups = new Map<string, InlineEnumCopy[]>();
  for (const copy of findInlineEnumCopies(sources, prisma, sharedArrays, aliases)) {
    const key = `${copy.file}#${copy.prisma}`;
    groups.set(key, [...(groups.get(key) ?? []), copy]);
  }

  const errors: string[] = [];
  for (const [key, copies] of groups) {
    const allowed = baseline.find((entry) => `${entry.file}#${entry.prisma}` === key)?.count ?? 0;
    if (copies.length > allowed) errors.push(...copies.map(copyMessage));
  }
  for (const entry of baseline) {
    const found = groups.get(`${entry.file}#${entry.prisma}`)?.length ?? 0;
    if (found < entry.count) {
      errors.push(
        `stale baseline: ${entry.file} ${entry.prisma} allows ${entry.count} copies but found ${found}; lower or remove the entry in scripts/parity/allowlist.ts`,
      );
    }
  }
  return errors;
};
