import { test, expect } from "bun:test";

test("check-parity on the real repo: enum clean, exit 0 without --strict", async () => {
  const proc = Bun.spawnSync(["bun", "scripts/check-parity.ts"], { cwd: `${import.meta.dir}/../..` });
  const out = proc.stdout.toString();
  expect(out).toContain("enum-parity: 0 error");
  expect(out).toMatch(/module-parity: \d+ warn/);
  expect(proc.exitCode).toBe(0);
});

test("check-parity --strict fails while orphans exist", () => {
  const proc = Bun.spawnSync(["bun", "scripts/check-parity.ts", "--strict"], { cwd: `${import.meta.dir}/../..` });
  expect(proc.exitCode).toBe(1);
});
