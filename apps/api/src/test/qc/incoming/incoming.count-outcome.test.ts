import { afterAll, afterEach, beforeEach, describe, expect, setSystemTime, spyOn, test } from "bun:test";
import { PERMISSIONS } from "@erp/shared/rbac/permissions";
import app from "../../../app.js";
import prisma from "../../../config/prisma.js";
import * as s3Lib from "../../../lib/s3.js";
import { loadSupplierCoverage } from "../../../modules/application/purchase/internal/purchase.coverage.shared.js";
import * as attachmentService from "../../../modules/application/qc/attachment/attachment.service.js";
import * as incomingService from "../../../modules/application/qc/incoming/incoming.service.js";
import * as penyerahanService from "../../../modules/application/qc/penyerahan/penyerahan.service.js";
import { holdLock, waitForLockWaiters } from "../../fixtures/race.js";
import { attachReceiveDocuments } from "../qc.fixture.js";
import { boxEntry, countBody } from "./incoming.count-body.fixture.js";
import { decide, finalRequestOf, finish, issuePaths, requestOf, THREE } from "./incoming.decision-lot.fixture.js";
import { balanceOf, cleanupQcIncoming, createInput, jakartaDate, jakartaPeriod, LOCAL_PURCHASE_KEYS, seedQcContext, staffActor, SYSTEM_ACTOR } from "./incoming.fixture.js";
import { auth, BASE, send, token } from "./incoming.routes.fixture.js";

// The outcome of the quantity check (final-decision BR4-BR7, AC3-AC6, AB3, AB5) and the signed BA of its HOLD. The lot of AC2:
// 1.000 pcs in 40 box @ 25, and one opened box with 23.

const put = spyOn(s3Lib, "putObject").mockImplementation(async () => {});
const del = spyOn(s3Lib, "deleteObject").mockImplementation(async () => {});
const presign = spyOn(s3Lib, "presignUrl").mockImplementation((key: string) => `https://s3.test/${key}`);
afterAll(() => {
    put.mockRestore();
    del.mockRestore();
    presign.mockRestore();
});
beforeEach(cleanupQcIncoming);
afterEach(cleanupQcIncoming);

type Outcome = "RECHECK" | "HOLD" | "RELEASED" | undefined;
type Lot = Awaited<ReturnType<typeof seedReceived>>;

const seedReceived = async () => {
    const ctx = await seedQcContext({ ordered: [1000] });
    const { incoming } = await incomingService.create(createInput(ctx, { items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, sj_qty: 1000 }] }), SYSTEM_ACTOR);
    await attachReceiveDocuments(incoming.slug);
    await incomingService.receive(incoming.slug, {
        expected_version: 1, expected_po_version: 1, idempotency_key: crypto.randomUUID(), received_on: jakartaDate(),
        // final-decision BR43: the final decision and the rejection of the lot need the batch, so these cases keep their own refusal.
        items: [{ po_item_slug: ctx.po.po_item_slugs[0]!, received_qty: 1000, supplier_batch: "B-1" }],
    }, SYSTEM_ACTOR);
    // A finding needs a lot that is not weighed, and the coverage follows the count (lot-inspection BR16, BR22).
    await prisma.qCIncomingItem.updateMany({ where: { incoming: { slug: incoming.slug } }, data: { uom_snapshot: "PCS" } });
    await prisma.qCIncoming.update({ where: { slug: incoming.slug }, data: { coverage_rule: "DIRECT" } });
    const { id, slug: lotSlug } = await prisma.qCLot.findFirstOrThrow({ where: { incoming: { slug: incoming.slug } } });
    return { ctx, slug: incoming.slug, lotId: id, lot_slugs: [lotSlug] };
};
const read = async (lot: Lot) => {
    const view = await incomingService.detail(lot.slug, SYSTEM_ACTOR);
    return { view, row: view.items![0]!.lots[0]! };
};
/** AC2 with an outcome. `content` 25 is the count without a difference. */
const requestFor = async (lot: Lot, outcome: Outcome, content = 23) => {
    const { view, row } = await read(lot);
    const { outcome: _released, ...entry } = boxEntry(row, {
        box_lines: [{ box_content_qty: 25, box_count: 40, has_remainder_box: false }], opened_box_count: 8,
        ...(content !== 25 && { findings: [{ line_position: 1, box_count: 1, content_qty: content }] }),
    });
    return countBody(view, [{ ...entry, ...(outcome && { outcome }) }]);
};
const save = (lot: Lot, request: Awaited<ReturnType<typeof requestFor>>) => incomingService.recordCounts(lot.slug, request, SYSTEM_ACTOR);
const count = async (lot: Lot, outcome: Outcome, content?: number) => save(lot, await requestFor(lot, outcome, content));
/** The Release of a held lot with the quantity of its HOLD. */
const release = async (lot: Lot, release_reason = "Diterima apa adanya") => {
    const request = await requestFor(lot, "RELEASED");
    return save(lot, { ...request, count_items: [{ ...request.count_items[0]!, release_reason }] });
};
const correctNewest = async (lot: Lot) => {
    const { view, row } = await read(lot);
    return incomingService.correct(lot.slug, {
        expected_version: view.version, expected_po_version: view.po.version, idempotency_key: crypto.randomUUID(), correction_kind: "COUNT",
        source_event_slug: row.counts.filter((item) => !item.reversed).at(-1)!.slug, reason: "Salah hitung",
    }, SYSTEM_ACTOR);
};
const stateOf = async (lot: Lot) => {
    const [coverage] = await loadSupplierCoverage(prisma, [lot.ctx.po.po_id]);
    const row = await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lotId } });
    return {
        hold: await balanceOf(lot.ctx.po.rm_ids[0]!, lot.ctx.qcWarehouse.id, "HOLD", jakartaPeriod()),
        accepted: Number(row.accepted_qty), counted: row.counted_at !== null, open: Number(coverage!.open_qty),
    };
};
const WAITING = { hold: 1000, accepted: 1000, counted: false, open: 0 };
const RELEASED = { hold: 998, accepted: 998, counted: true, open: 2 };

const ba = () => new File(["%PDF-1.7\n1 0 obj\n<<>>\nendobj\n"], "ba.pdf", { type: "application/pdf" });
const heldSlug = async (lot: Lot) => (await read(lot)).row.counts.at(-1)!.slug;
const upload = async (lot: Lot, slug: string, actor = SYSTEM_ACTOR, over = {}) => attachmentService.upload("COUNT", slug, {
    document_type: "BERITA_ACARA", title: "BA Kuantitas", expected_version: (await read(lot)).row.version, idempotency_key: crypto.randomUUID(), ...over,
}, ba(), actor);
const remove = async (lot: Lot, slug: string, file: string) =>
    attachmentService.remove("COUNT", slug, file, { expected_version: (await read(lot)).row.version, idempotency_key: crypto.randomUUID(), reason: "Salah file" }, SYSTEM_ACTOR);

describe("the outcome (BR4, AC3)", () => {
    test("a difference without an outcome is refused, and a count without a difference needs none and cannot be held", async () => {
        const lot = await seedReceived();
        expect(await issuePaths(count(lot, undefined))).toEqual([["count_items", 0, "outcome"]]);
        for (const outcome of ["RECHECK", "HOLD"] as const) expect(await issuePaths(count(lot, outcome, 25))).toEqual([["count_items", 0, "outcome"]]);
        expect(await stateOf(lot)).toEqual(WAITING);
        const { incoming } = await count(lot, undefined, 25);
        expect(incoming.items![0]!.lots[0]!.counts).toMatchObject([{ outcome: "RELEASED", ba_number: null, ba_files: [] }]);
    });

    test("AC5: a Release of 998 lowers HOLD by 2, and PO Open rises by 2", async () => {
        const lot = await seedReceived();
        await count(lot, "RELEASED");
        expect(await stateOf(lot)).toEqual(RELEASED);
    });
});

describe("Cek ulang (BR5, AC4)", () => {
    test("three move nothing and tell nobody, the fourth is refused, and a Release still counts the lot", async () => {
        const lot = await seedReceived();
        const before = [await prisma.stockMovement.count(), await prisma.notification.count()];
        for (let round = 0; round < 3; round += 1) await count(lot, "RECHECK");
        expect(await stateOf(lot)).toEqual(WAITING);
        expect([await prisma.stockMovement.count(), await prisma.notification.count()]).toEqual(before);
        expect((await read(lot)).view.status).toBe("QUANTITY_CHECK");
        await expect(count(lot, "RECHECK")).rejects.toMatchObject({ statusCode: 409, code: "QC_RECHECK_LIMIT" });
        await count(lot, "RELEASED");
        expect(await stateOf(lot)).toEqual(RELEASED);
        expect((await read(lot)).row.counts.map((item) => item.outcome)).toEqual(["RECHECK", "RECHECK", "RECHECK", "RELEASED"]);
    });

    test("AB5: two at the same time with one left store one", async () => {
        const lot = await seedReceived();
        for (let round = 0; round < 2; round += 1) await count(lot, "RECHECK");
        const requests = [await requestFor(lot, "RECHECK"), await requestFor(lot, "RECHECK")];
        const lock = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM qc_incomings WHERE slug = ${lot.slug} FOR UPDATE`; });
        const settled = Promise.allSettled(requests.map((request) => save(lot, request)));
        await waitForLockWaiters(2);
        await lock.release();
        const results = await settled;
        expect(results.map((result) => result.status).sort()).toEqual(["fulfilled", "rejected"]);
        expect(results.find((result) => result.status === "rejected")).toMatchObject({ reason: { statusCode: 409, code: "STALE_VERSION" } });
        expect(await prisma.qCCount.count({ where: { lot_id: lot.lotId } })).toBe(3);
    });

    test("a resend replays the first result; the same key with another outcome is a conflict", async () => {
        const lot = await seedReceived();
        const request = await requestFor(lot, "RECHECK");
        await save(lot, request);
        expect((await save(lot, request)).replayed).toBe(true);
        await expect(save(lot, { ...request, count_items: [{ ...request.count_items[0], outcome: "HOLD" }] })).rejects.toMatchObject({ statusCode: 409, code: "IDEMPOTENCY_CONFLICT" });
        expect(await prisma.qCCount.count({ where: { lot_id: lot.lotId } })).toBe(1);
    });
});

describe("Hold (BR7, AC6)", () => {
    test("AC74: the BA number carries the date of its count when midnight (WIB) passes while the count waits on a lock", async () => {
        const lot = await seedReceived();
        const today = jakartaDate();
        const request = await requestFor(lot, "HOLD");
        const lock = await holdLock(async (tx) => { await tx.$queryRaw`SELECT id FROM qc_incomings WHERE slug = ${lot.slug} FOR UPDATE`; });
        try {
            setSystemTime(new Date(`${today}T16:59:50.000Z`)); // 23:59:50 WIB

            const saved = save(lot, request);
            await waitForLockWaiters(1);
            setSystemTime(new Date(`${today}T17:00:30.000Z`)); // 00:00:30 WIB of the next day
            await lock.release();
            await saved;
        } finally {
            setSystemTime();
        }

        const [held] = await prisma.qCCount.findMany({ where: { lot_id: lot.lotId }, select: { ba_number: true, occurred_on: true } });
        expect(held!.occurred_on.toISOString().slice(0, 10)).toBe(today);
        expect(held!.ba_number).toStartWith(`BA-QC-KTS-${today.slice(2)}-`);
    });

    test("AC6, AC43: it keeps 1.000 and gets a BA number; a Release of the same quantity needs a reason and no signed BA", async () => {
        const lot = await seedReceived();
        await count(lot, "HOLD");
        expect(await stateOf(lot)).toEqual(WAITING);
        const slug = await heldSlug(lot);
        expect((await read(lot)).row.counts).toMatchObject([{ outcome: "HOLD", ba_number: expect.stringMatching(/^BA-QC-KTS-\d{2}-\d{2}-\d{2}-\d{3,}$/), ba_files: [] }]);

        expect(await issuePaths(count(lot, "RELEASED"))).toEqual([["count_items", 0, "release_reason"]]);
        await upload(lot, slug);
        expect((await read(lot)).row.counts[0]!.ba_files).toMatchObject([{ title: "BA Kuantitas", document_type: "BERITA_ACARA" }]);
        await release(lot);
        expect(await stateOf(lot)).toEqual(RELEASED);
        expect((await read(lot)).row.counts.map((item) => item.reason)).toEqual([null, "Diterima apa adanya"]);
    });

    test("BR36: the Release with the quantity of the HOLD needs qc:incoming:release; Penyerahan lists the lot until then", async () => {
        const lot = await seedReceived();
        await count(lot, "HOLD");
        const { ba_number } = (await read(lot)).row.counts[0]!;
        const waiting = () => penyerahanService.listLots({ page: 1, take: 25, status: "WAITING" }, SYSTEM_ACTOR);
        expect((await waiting()).items).toMatchObject([{ slug: lot.lot_slugs[0]!, status: "WAITING", available_qty: 0, holds: [{ owner: "COUNT", ba_number, held_qty: 1000, ba_file_count: 0 }] }]);

        const request = await requestFor(lot, "RELEASED");
        const body: typeof request = { ...request, count_items: [{ ...request.count_items[0]!, release_reason: "Diterima apa adanya" }] };
        const staff = [PERMISSIONS.qc.incomingCount, ...LOCAL_PURCHASE_KEYS];
        await expect(incomingService.recordCounts(lot.slug, body, staffActor(staff))).rejects.toMatchObject({ statusCode: 403 });
        expect((await read(lot)).row.counted_at).toBeNull();
        await incomingService.recordCounts(lot.slug, body, staffActor([...staff, PERMISSIONS.qc.incomingRelease]));
        expect((await read(lot)).row.counted_at).not.toBeNull();
        // The quality check is still open, so nobody can decide the release yet.
        expect((await waiting()).total).toBe(0);
    });

    test("AC44: a new count of a held lot can end in a Cek ulang, in another Hold, or in a Release without a reason when its quantity differs", async () => {
        const lot = await seedReceived();
        for (const outcome of ["HOLD", "RECHECK", "HOLD"] as const) await count(lot, outcome);
        const { counts } = (await read(lot)).row;
        expect(counts.map((item) => item.outcome)).toEqual(["HOLD", "RECHECK", "HOLD"]);
        expect(counts[2]!.ba_number).not.toBe(counts[0]!.ba_number);
        expect(await stateOf(lot)).toEqual(WAITING);
        await count(lot, undefined, 25);
        expect((await read(lot)).row.counts.at(-1)).toMatchObject({ outcome: "RELEASED", actual_qty: 1000, reason: null });
    });
});

describe("the two checks run in any order (BR28, AC38)", () => {
    const steps = async (lot: Lot) => (await read(lot)).row.decisions.map((item) => item.result);

    test("AC38: the quality check is stored before the count and during its HOLD, and it moves no stock", async () => {
        const lot = await seedReceived();
        const movements = await prisma.stockMovement.count();
        await decide(lot, await requestOf(lot, { result: "RECHECK", total_reject_qty: 3, defects: THREE, deviation_reason: "Sampel salah ambil" }));
        await count(lot, "HOLD");
        await decide(lot, await requestOf(lot, { result: "RELEASED", total_reject_qty: 0 }));
        expect(await steps(lot)).toEqual(["RECHECK", "RELEASED"]);
        expect(await stateOf(lot)).toEqual(WAITING);
        expect(await prisma.stockMovement.count()).toBe(movements);
    });

    test("AC38: the count after the quality Release sets the quantity, and the final decision waits for it", async () => {
        const lot = await seedReceived();
        await decide(lot, await requestOf(lot, { result: "RELEASED", total_reject_qty: 0 }));
        await expect(finish(lot, await finalRequestOf(lot))).rejects.toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID", message: expect.stringContaining("belum selesai dihitung") });
        await count(lot, "RELEASED");
        expect(await stateOf(lot)).toEqual(RELEASED);
        expect(await steps(lot)).toEqual(["RELEASED"]);
    });

    test("AB3: the rejection of the whole lot waits for the count, because it moves stock", async () => {
        const lot = await seedReceived();
        await decide(lot, await requestOf(lot, { result: "HOLD", total_reject_qty: 3, defects: THREE, deviation_reason: "Perlu sortir" }));
        await expect(decide(lot, await requestOf(lot, { result: "REJECT_LOT" }))).rejects.toMatchObject({ statusCode: 400, code: "QC_STATE_INVALID", message: expect.stringContaining("Selesaikan cek kuantitas") });
        expect(await stateOf(lot)).toEqual(WAITING);
    });

    test("a quality Release does not stop Koreksi Hitung", async () => {
        const lot = await seedReceived();
        await decide(lot, await requestOf(lot, { result: "RELEASED", total_reject_qty: 0 }));
        await count(lot, "RELEASED");
        await correctNewest(lot);
        expect(await stateOf(lot)).toEqual(WAITING);
    });
});

describe("corrections (BR6)", () => {
    test("a corrected Release gives 1.000 back and opens the HOLD again; the corrected HOLD moves nothing", async () => {
        const lot = await seedReceived();
        await count(lot, "HOLD");
        const slug = await heldSlug(lot);
        await upload(lot, slug);
        await release(lot);
        await correctNewest(lot);
        expect(await stateOf(lot)).toEqual(WAITING);
        expect(await issuePaths(count(lot, "RELEASED"))).toEqual([["count_items", 0, "release_reason"]]);

        const movements = await prisma.stockMovement.count();
        await correctNewest(lot);
        expect(await stateOf(lot)).toEqual(WAITING);
        expect(await prisma.stockMovement.count()).toBe(movements);
        await expect(upload(lot, slug)).rejects.toMatchObject({ statusCode: 409 });
        await count(lot, "RECHECK");
        expect((await read(lot)).row.counts.map((item) => [item.outcome, item.reversed])).toEqual([["HOLD", true], ["RELEASED", true], ["RECHECK", false]]);
    });
});

describe("the signed BA of a quantity HOLD", () => {
    test("only a HOLD owns one, and it can be deleted only while the HOLD is open", async () => {
        const lot = await seedReceived();
        await count(lot, "RECHECK");
        await expect(upload(lot, await heldSlug(lot))).rejects.toMatchObject({ statusCode: 404 });
        await count(lot, "HOLD");
        const slug = await heldSlug(lot);
        await expect(upload(lot, slug, SYSTEM_ACTOR, { document_type: "OTHER" })).rejects.toMatchObject({ statusCode: 400, code: "VALIDATION_ERROR" });
        const first = await upload(lot, slug);
        await remove(lot, slug, first.attachment.slug);
        const second = await upload(lot, slug);
        await release(lot);
        await expect(remove(lot, slug, second.attachment.slug)).rejects.toMatchObject({ statusCode: 409, code: "QC_ATTACHMENT_LOCKED" });
    });

    test("the HOLD of a corrected receive takes no new file and keeps its file", async () => {
        const lot = await seedReceived();
        await count(lot, "HOLD");
        const slug = await heldSlug(lot);
        const file = await upload(lot, slug);
        const { view } = await read(lot);
        await incomingService.correct(lot.slug, {
            expected_version: view.version, expected_po_version: view.po.version, idempotency_key: crypto.randomUUID(), correction_kind: "RECEIVE",
            source_event_slug: lot.lot_slugs[0]!, reason: "Salah terima",
        }, SYSTEM_ACTOR);
        const { version } = await prisma.qCLot.findUniqueOrThrow({ where: { id: lot.lotId } });
        await expect(attachmentService.upload("COUNT", slug, {
            document_type: "BERITA_ACARA", title: "BA", expected_version: version, idempotency_key: crypto.randomUUID(),
        }, ba(), SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "QC_ATTACHMENT_LOCKED" });
        // The signed BA stays as the record.
        await expect(attachmentService.remove("COUNT", slug, file.attachment.slug, {
            expected_version: version, idempotency_key: crypto.randomUUID(), reason: "Salah file",
        }, SYSTEM_ACTOR)).rejects.toMatchObject({ statusCode: 409, code: "QC_ATTACHMENT_LOCKED" });
    });

    test("the route: 401, 403 without qc:incoming:count or the category, then 201 and a download link", async () => {
        const lot = await seedReceived();
        await count(lot, "HOLD");
        const slug = await heldSlug(lot);
        const { version } = (await read(lot)).row;
        const path = `/api/app/qc/attachment/COUNT/${slug}`;
        const post = (t: string) => {
            const body = new FormData();
            for (const [key, value] of Object.entries({ document_type: "BERITA_ACARA", title: "BA", expected_version: String(version), idempotency_key: crypto.randomUUID() })) body.append(key, value);
            body.append("file", ba());
            return app.request(path, { method: "POST", headers: t ? auth(t) : {}, body });
        };
        const P = PERMISSIONS.qc;
        expect((await post("")).status).toBe(401);
        expect((await post(await token([P.incomingRead, P.incomingDecide, ...LOCAL_PURCHASE_KEYS]))).status).toBe(403);
        expect((await post(await token([P.incomingRead, P.incomingCount]))).status).toBe(403);
        // A write needs the keys of a count: the category read key alone is not enough.
        expect((await post(await token([P.incomingRead, P.incomingCount, PERMISSIONS.purchase.localRead]))).status).toBe(403);
        const saved = await post(await token([P.incomingRead, P.incomingCount, ...LOCAL_PURCHASE_KEYS]));
        expect(saved.status).toBe(201);
        const file = ((await saved.json()) as { data: { slug: string } }).data;
        const reader = await token([P.incomingRead, ...LOCAL_PURCHASE_KEYS]);
        expect((await app.request(`${path}/${file.slug}/download`, { headers: auth(reader) })).status).toBe(200);
    });
});

test("AB4: an account without the PO category key cannot save an outcome", async () => {
    const lot = await seedReceived();
    const request = await requestFor(lot, "HOLD");
    await expect(incomingService.recordCounts(lot.slug, request, staffActor([PERMISSIONS.qc.incomingCount]))).rejects.toMatchObject({ statusCode: 403 });
    expect((await send(await token([PERMISSIONS.qc.incomingRead, PERMISSIONS.qc.incomingCount]), "POST", `${BASE}/${lot.slug}/counts`, request)).status).toBe(403);
    expect(await prisma.qCCount.count({ where: { lot_id: lot.lotId } })).toBe(0);
});
