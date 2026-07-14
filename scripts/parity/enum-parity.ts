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

export const checkEnumParity = (
  shared: Record<string, readonly string[]>,
  prisma: Map<string, string[]>,
): EnumResult => {
  const prismaByNorm = new Map<string, { name: string; members: string[] }>();
  for (const [name, members] of prisma) prismaByNorm.set(normalizeName(name), { name, members });

  const mismatches: EnumMismatch[] = [];
  const skipped: EnumResult["skipped"] = [];
  const pairedNorms = new Set<string>();

  for (const [sharedName, arr] of Object.entries(shared)) {
    const p = prismaByNorm.get(normalizeName(sharedName));
    if (!p) {
      skipped.push({ name: sharedName, side: "shared" });
      continue;
    }
    pairedNorms.add(normalizeName(sharedName));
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
