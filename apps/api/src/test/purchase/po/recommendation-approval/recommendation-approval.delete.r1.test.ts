import { afterAll, beforeEach, describe, expect, test } from "bun:test";
import prisma from "../../../../config/prisma.js";
import type { SignOffUnit } from "../../../../modules/application/forecast/internal/sign-off/sign-off-content.shared.js";
import { deleteDraftWithUnits } from "../../../../modules/application/purchase/po/deleted-draft/deleted-draft.service.js";
import type { RequestUser } from "../../../../types/index.js";
import { useApprovalRelease } from "../../../fixtures/recommendation-release.js";
import { discontinueUnit } from "../../../forecast/sign-off/recommendation-flow.fixtures.js";
import { postJson, tokenFor } from "../../../forecast/sign-off/sign-off.route-helpers.js";
import { createSigner, type SignerFixture } from "../../../forecast/sign-off/sign-off.fixtures.js";
import { createCandidateItem, createOpenProjection, createProdevWo, createSupplier } from "../../../fixtures/legacy-move.fixture.js";
import { LAUNCH } from "../../../prodev/prodev.seed.js";
import { APPROVE_URL, cleanupDeleteFlow, deleteDraftRequest, makeRecommendationDraft } from "./recommendation-approval.delete.fixtures.js";
import { holdUnit, only, signedEntry, sleep } from "./recommendation-approval.fixtures.js";

// CODE review r1 of be-approve (T42), the draft delete: A3-R1-F4 (the category permission before any lock), A3-R1-F5 (a reason of
// control characters only), A3-R1-F6 (the Projection name in the log). Units are Discontinue units of 2097, far from the other files.
const YEAR = 2097;

let manager: SignerFixture;
let purchaser: SignerFixture;
let approveToken: string;
let deleteToken: string;

beforeEach(async () => {
    await cleanupDeleteFlow();
    manager = await createSigner("rd-manager");
    purchaser = await createSigner("rd-purchaser");
    approveToken = await tokenFor(manager, ["forecast:rm:approve"]);
    deleteToken = await tokenFor(purchaser, ["purchase:po:local:delete"]);
});
afterAll(cleanupDeleteFlow);
useApprovalRelease();

describe("A3-R1-F4: the category permission comes before any unit lock", () => {
    test("Given a token with the delete permission of the IMPORT category only and a held unit lock of the LOCAL draft, then the delete answers 403 at once and does not wait for the unit lock", async () => {
        const { po } = await makeRecommendationDraft({ year: YEAR, months: [1], approveToken });
        const foreign = await createSigner("rd-foreign");
        const foreignToken = await tokenFor(foreign, ["purchase:po:import:delete"]);
        const holder = await holdUnit(discontinueUnit(1, YEAR), async () => undefined);
        let answer: number | "waiting" = "waiting";
        const deleting = deleteDraftRequest(po.slug, { expected_version: po.version, reason: "Salah supplier" }, foreignToken);
        try {
            answer = await Promise.race([deleting.then((res) => res.status), sleep(1500).then((): "waiting" => "waiting")]);
        } finally {
            holder.release();
            await holder.done.catch(() => undefined);
            await deleting.catch(() => undefined);
        }

        expect(answer).toBe(403);
        expect(await prisma.purchaseOrder.count({ where: { id: po.id } })).toBe(1);
    });
});

describe("A3-R1-F5: the reason is cleaned and then checked", () => {
    test("Given a reason of one bell character, then 400 and the draft stays; a reason with a bell inside is stored and logged without it", async () => {
        const { po } = await makeRecommendationDraft({ year: YEAR, months: [1], approveToken });

        const refused = await deleteDraftRequest(po.slug, { expected_version: po.version, reason: "\u0007" }, deleteToken);

        expect(refused.status).toBe(400);
        expect(await prisma.purchaseOrder.count({ where: { id: po.id } })).toBe(1);
        expect(await prisma.purchaseOrderDeletionAudit.count({ where: { purchase_order_id: po.id } })).toBe(0);

        const accepted = await deleteDraftRequest(po.slug, { expected_version: po.version, reason: "Salah\u0007 supplier" }, deleteToken);

        expect(accepted.status).toBe(200);
        const audit = await prisma.purchaseOrderDeletionAudit.findFirstOrThrow({ where: { purchase_order_id: po.id } });
        expect(audit.reason).toBe("Salah supplier");
        const event = await prisma.recommendationUnitEvent.findFirstOrThrow({ where: { po_slug: po.slug, event_type: "DRAFT_PO_DELETED" } });
        expect(event.note).toBe("Salah supplier");
        const log = await prisma.loggingActivity.findFirstOrThrow({ where: { email: purchaser.email } });
        expect(log.description).toContain("Salah supplier");
    });
});

describe("A3-R1-F6: the unit label in the delete log has no control character", () => {
    test("Given a Prodev Projection whose group name holds a line break, then the delete log row holds the label without it", async () => {
        const supplier = await createSupplier("pd", "LOCAL");
        const item = await createCandidateItem("RDP1", supplier.id);
        const projection = await createOpenProjection("rdp", item);
        const { forecast_group_id } = await prisma.prodevProjection.findUniqueOrThrow({ where: { id: projection.projectionId }, select: { forecast_group_id: true } });
        await prisma.forecastGroup.update({ where: { id: forecast_group_id }, data: { name: "Grup\nBaris\u0085Lagi\u2028Akhir" } });
        await createProdevWo({ itemId: item.id, projectionId: projection.projectionId, quantity: 12, status: "DRAFT", month: LAUNCH.month, year: LAUNCH.year });
        const unit: SignOffUnit = { scope: "PRODEV", projectionId: projection.projectionId, month: LAUNCH.month, year: LAUNCH.year };
        const { entry } = await signedEntry(unit);
        const approved = await postJson(APPROVE_URL, { idempotency_key: crypto.randomUUID(), units: [entry] }, approveToken);
        expect(approved.status).toBe(200);
        const po = only(await prisma.purchaseOrder.findMany({ where: { supplier_id: supplier.id } }));

        const res = await deleteDraftRequest(po.slug, { expected_version: po.version, reason: "Salah supplier" }, deleteToken);

        expect(res.status).toBe(200);
        const logs = await prisma.loggingActivity.findMany({ where: { email: purchaser.email } });
        expect(logs).toHaveLength(1);
        // A3-R2-F1: the line break, U+0085, and U+2028 of the name are all gone.
        expect(logs[0]!.description).toContain("GrupBarisLagiAkhir");
        expect(logs[0]!.description).not.toMatch(/[\p{Cc}\u2028\u2029]/u);
    });
});

describe("A3-R2-F1: the service refuses a reason of Unicode control characters", () => {
    test("Given a reason of U+0085 sent straight to the service (no schema), then 400 and the draft stays; U+2028 and U+0085 inside a text are removed from the stored reason", async () => {
        const { po } = await makeRecommendationDraft({ year: YEAR, months: [1], approveToken });
        const actor: RequestUser = { id: "system", role: "staff", perms: [], email: purchaser.email, is_system: true };

        await expect(deleteDraftWithUnits(po.slug, { expected_version: po.version, reason: "\u0085" }, actor, actor.email)).rejects.toMatchObject({ statusCode: 400 });
        expect(await prisma.purchaseOrder.count({ where: { id: po.id } })).toBe(1);

        const done = await deleteDraftWithUnits(po.slug, { expected_version: po.version, reason: "Salah\u0085 supplier\u2028 lagi" }, actor, actor.email);

        expect(done.reason).toBe("Salah supplier lagi");
        expect((await prisma.purchaseOrderDeletionAudit.findFirstOrThrow({ where: { purchase_order_id: po.id } })).reason).toBe("Salah supplier lagi");
    });

    test("Given a reason of U+0085 through the route, then 400 from the shared schema and the draft stays", async () => {
        const { po } = await makeRecommendationDraft({ year: YEAR, months: [1], approveToken });

        const res = await deleteDraftRequest(po.slug, { expected_version: po.version, reason: "\u0085" }, deleteToken);

        expect(res.status).toBe(400);
        expect(await prisma.purchaseOrder.count({ where: { id: po.id } })).toBe(1);
    });
});
