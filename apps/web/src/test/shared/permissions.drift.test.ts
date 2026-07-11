import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { getAllPermissionKeys } from "@/shared/permissions";

/**
 * Permission-key drift guard.
 *
 * BE (api-erp-mandalika) owns the permission catalog. The FE copy in
 * `src/shared/permissions.ts` exists only so gating code (`<Can>`, the sidebar,
 * route guards) can reference typed constants instead of magic strings. That
 * copy is a hand-maintained mirror, so it can silently drift when BE renames or
 * removes a key — a gate would then deny authorized users with no warning.
 *
 * This test reconciles the FE mirror against the BE *source of truth*:
 * `api-erp-mandalika/src/lib/permissions.ts` (the same `_PERMISSIONS` map that
 * stamps tokens and backs `GET /rbac/permissions`). We read the source rather
 * than the live endpoint on purpose — that endpoint is gated by
 * authenticate + requireActive + requirePerm("system:position:manage"), so an
 * HTTP check would need a running, seeded backend and a login handshake, making
 * the suite fail whenever mandalika is down. Reading the file is deterministic
 * and needs nothing running.
 *
 * The invariant is FE ⊆ BE: every key the FE gates on must be a real BE key.
 * The reverse (a new BE key the FE hasn't adopted yet) is not a bug — the FE may
 * intentionally not gate on it — so that case is a non-failing console warning.
 *
 * When the BE repo isn't checked out beside this one (e.g. FE-only CI), there's
 * nothing to reconcile against, so the test skips with a visible warning instead
 * of failing. Point it elsewhere via the MANDALIKA_REPO env var.
 */

const BE_PERMISSIONS_PATH = resolve(
    process.cwd(),
    process.env.MANDALIKA_REPO ?? "../api-erp-mandalika",
    "src/lib/permissions.ts",
);

/**
 * Keys the FE still references but the BE catalog no longer defines, pending a
 * follow-up that migrates the consuming FE surface. The mandalika inventory
 * rework (d94278e) dropped the generic inventory:* group; the "Inventory"
 * sidebar group still gates on inventory:view, and the remaining four keys are
 * retained pending the migration of the transaction / monitoring / period FE
 * surfaces that will need them. (Warehouse and Outlet have since moved to their
 * own warehouse:* / outlet:* groups.) (The FG Issuance and
 * Size/Category master modules — which also used dropped keys — have already been
 * removed, so their keys are no longer quarantined.)
 * Quarantined here so the guard stays green for the active FG contract. Each
 * entry is asserted to be genuinely absent from the BE so the list self-cleans:
 * if the BE re-adds a key, this test fails and forces a cleanup.
 */
const PENDING_BE_REMOVAL = new Set<string>([
    "inventory:view",
    "inventory:create",
    "inventory:update",
    "inventory:delete",
    "inventory:force_delete",
]);

/** Pull every `key: '...'` literal out of the BE `_PERMISSIONS` source. */
function extractBeKeys(source: string): Set<string> {
    const keys = new Set<string>();
    const re = /key:\s*['"]([^'"]+)['"]/g;
    let match: RegExpExecArray | null;
    while ((match = re.exec(source)) !== null) keys.add(match[1]);
    return keys;
}

describe("permission-key drift guard (FE mirror vs BE catalog)", () => {
    it("every FE permission key exists in the mandalika BE catalog", () => {
        if (!existsSync(BE_PERMISSIONS_PATH)) {
            console.warn(
                `[perm-drift] SKIPPED — BE source not found at ${BE_PERMISSIONS_PATH}. ` +
                    `Set MANDALIKA_REPO to the api-erp-mandalika checkout to enable this check.`,
            );
            return;
        }

        const beKeys = extractBeKeys(readFileSync(BE_PERMISSIONS_PATH, "utf8"));
        expect(
            beKeys.size,
            "parsed zero keys from BE permissions.ts — the source format may have changed; update extractBeKeys()",
        ).toBeGreaterThan(0);

        const feKeys = getAllPermissionKeys();

        // Correctness invariant: a FE-gated key that BE doesn't define is drift,
        // unless it's explicitly quarantined as pending-removal (Phase 2 debt).
        const missingFromBe = feKeys.filter(
            (key) => !beKeys.has(key) && !PENDING_BE_REMOVAL.has(key),
        );
        expect(
            missingFromBe,
            `FE permission keys absent from the BE catalog (stale mirror — update src/shared/permissions.ts): ${missingFromBe.join(", ")}`,
        ).toEqual([]);

        // Self-cleaning guard: a quarantined key the BE has since re-added (or the
        // FE has already removed) must be pruned from PENDING_BE_REMOVAL.
        const staleQuarantine = [...PENDING_BE_REMOVAL].filter(
            (key) => beKeys.has(key) || !(feKeys as string[]).includes(key),
        );
        expect(
            staleQuarantine,
            `PENDING_BE_REMOVAL contains keys that are no longer drift (BE re-added them, or the FE dropped them) — prune these from the quarantine: ${staleQuarantine.join(", ")}`,
        ).toEqual([]);

        // Informational: BE keys the FE hasn't mirrored. Not a failure — the FE
        // may not gate on them yet — but worth surfacing so they aren't missed.
        const notMirrored = [...beKeys].filter((key) => !(feKeys as string[]).includes(key));
        if (notMirrored.length > 0) {
            console.warn(
                `[perm-drift] BE defines keys the FE mirror omits (add to src/shared/permissions.ts if the FE should gate on them): ${notMirrored.join(", ")}`,
            );
        }
    });
});
