import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api", async (importOriginal) => {
    const actual = await importOriginal<typeof import("@/lib/api")>();
    return { ...actual, apiFetch: vi.fn() };
});

import { apiFetch, ApiClientError } from "@/lib/api";
import * as incomingDecisionService from "@/features/qc/incoming/incoming-decision.service";
import { KEY_1, wireIncoming } from "../qc.fixtures";

const apiFetchMock = vi.mocked(apiFetch);
// DS-W03: what happened and what to do. The user cannot fix a link, so the next step is the admin.
const UNSAFE_LINK = { status: 502, message: "Tautan foto tidak aman. Hubungi admin untuk memeriksa tautan foto." };
afterEach(() => {
    apiFetchMock.mockReset();
});

type Payload = Parameters<typeof incomingDecisionService.decide>[1];
const photos = [new File(["a"], "tutup.jpg", { type: "image/jpeg" }), new File(["b"], "cetakan.jpg", { type: "image/jpeg" })];
const decideBody: Payload = {
    expected_version: 3,
    idempotency_key: KEY_1,
    decision_items: [{
        lot_slug: "lot-1", expected_lot_version: 2, result: "RELEASED", total_reject_qty: 8, deviation_reason: "Disetujui", sampling_plan_key: "a".repeat(64),
        defects: [{ defect_qty: 8, reason: "Kemasan rusak", photos: [{ file_position: 1 }, { file_position: 2 }] }],
    }],
};
// sampling-standard-simplify BR12, BR13: a lot with a chosen version carries its slug and the reason.
const chosenDecideBody: Payload = {
    expected_version: 3,
    idempotency_key: KEY_1,
    decision_items: [{
        lot_slug: "lot-1", expected_lot_version: 2, result: "RELEASED", total_reject_qty: 0, sampling_plan_key: "b".repeat(64),
        sampling_standard_slug: "kritis-aql-1", sampling_reason: "Bahan kritis untuk produk ekspor",
    }],
};
const plan = {
    state: "APPLICABLE", level: "II", lot_min: 501, lot_max: 1200, lot_qty: 1000, is_provisional: false,
    cell_sample_size: 80, cell_ac: 2, sample_size: 80, ac: 2, re: 3, full_inspection: null, plan_key: "b".repeat(64),
    standard: { slug: "kritis-aql-1", version_number: 2, document_code: "", revision: "", name: "Kritis AQL 1,0", is_default: false },
};
const samplingPlans = {
    standard: { slug: "kritis-aql-1", version_number: 2, name: "Kritis AQL 1,0", is_default: false },
    lots: [
        { lot_slug: "lot-1", sampling_plan: plan },
        { lot_slug: "lot-2", sampling_plan: { state: "NOT_APPLICABLE", reason: "UNIT_NOT_PCS", unit: "Kg", plan_key: "d".repeat(64) } },
    ],
};

describe("incomingDecisionService reads", () => {
    it("T16 sampling-plans reads the plans of one chosen version with the guard (AC14)", async () => {
        apiFetchMock.mockResolvedValueOnce(samplingPlans);

        const isCurrent = () => true;
        const res = await incomingDecisionService.samplingPlans("inc/1", "kritis-aql-1", isCurrent);

        expect(apiFetchMock.mock.calls).toEqual([["/qc/incoming/inc%2F1/sampling-plans", { searchParams: { standard: "kritis-aql-1" }, isCurrent }]]);
        expect(res).toEqual(samplingPlans);
    });

    it("special-test BR5 sampling-plans with the purpose SPECIAL sends the purpose with the guard", async () => {
        const special = { ...samplingPlans, standard: { ...samplingPlans.standard, is_special_default: true } };
        apiFetchMock.mockResolvedValueOnce(special);

        const isCurrent = () => true;
        const res = await incomingDecisionService.samplingPlans("inc/1", "kritis-aql-1", isCurrent, "SPECIAL");

        expect(apiFetchMock.mock.calls).toEqual([
            ["/qc/incoming/inc%2F1/sampling-plans", { searchParams: { standard: "kritis-aql-1", purpose: "SPECIAL" }, isCurrent }],
        ]);
        expect(res).toEqual(special);
    });

    it("AB12 the link of a photo is read with the guard, and an unsafe address is refused", async () => {
        vi.stubGlobal("window", { location: { protocol: "https:" } });
        const isCurrent = () => true;
        apiFetchMock.mockResolvedValueOnce({ url: "https://files.example.com/a?sig=1", expires_at: "2026-12-16T03:00:00.000Z" });
        const link = await incomingDecisionService.defectPhotoLink("inc/1", "photo/1", isCurrent);
        expect(apiFetchMock.mock.calls).toEqual([["/qc/incoming/inc%2F1/defect-photos/photo%2F1", { isCurrent }]]);
        expect(link.url).toBe("https://files.example.com/a?sig=1");

        for (const url of ["javascript:alert(1)", "http://files.example.com/a"]) {
            apiFetchMock.mockResolvedValueOnce({ url, expires_at: "2026-12-16T03:00:00.000Z" });
            await expect(incomingDecisionService.defectPhotoLink("inc-1", "photo-1", isCurrent)).rejects.toMatchObject(UNSAFE_LINK);
        }
        vi.unstubAllGlobals();
    });

    it("decisionPhotoLinks reads every link of one decision in one call and refuses an unsafe link (final-decision BR52)", async () => {
        vi.stubGlobal("window", { location: { protocol: "https:" } });
        const isCurrent = () => true;
        const photo = { slug: "photo-1", url: "https://files.example.com/a?sig=1", expires_at: "2026-12-16T03:00:00.000Z" };
        apiFetchMock.mockResolvedValueOnce({ photos: [photo] });

        const links = await incomingDecisionService.decisionPhotoLinks("inc/1", "qcd/1", isCurrent);

        expect(apiFetchMock.mock.calls).toEqual([["/qc/incoming/inc%2F1/decisions/qcd%2F1/defect-photos", { isCurrent }]]);
        expect(links.photos.map(({ slug, url }) => [slug, url])).toEqual([["photo-1", "https://files.example.com/a?sig=1"]]);
        // "https:/files…" parses as https, but the print shows only an address that starts with "https://" (CODE branch r1 S2-02).
        for (const url of ["javascript:alert(1)", "http://files.example.com/a", "https:/files.example.com/a.jpg"]) {
            apiFetchMock.mockResolvedValueOnce({ photos: [photo, { ...photo, slug: "photo-2", url }] });
            await expect(incomingDecisionService.decisionPhotoLinks("inc-1", "qcd-1", isCurrent)).rejects.toMatchObject(UNSAFE_LINK);
        }
        apiFetchMock.mockResolvedValueOnce({ photos: [{ ...photo, slug: undefined }] });
        await expect(incomingDecisionService.decisionPhotoLinks("inc-1", "qcd-1", isCurrent)).rejects.toMatchObject({ status: 502 });
        vi.unstubAllGlobals();
    });

    it.each([1, 3])("FQ07: decisionPhotoLinks with %i valid photos gives every link with one call", async (count) => {
        vi.stubGlobal("window", { location: { protocol: "https:" } });
        const isCurrent = () => true;
        const photos = Array.from({ length: count }, (_value, index) => ({
            slug: `photo-${index + 1}`, url: `https://files.example.com/${index + 1}.jpg?sig=1`, expires_at: "2026-12-16T03:00:00.000Z",
        }));
        apiFetchMock.mockResolvedValueOnce({ photos });

        const links = await incomingDecisionService.decisionPhotoLinks("inc-1", "qcd-1", isCurrent);

        expect(apiFetchMock.mock.calls).toEqual([["/qc/incoming/inc-1/decisions/qcd-1/defect-photos", { isCurrent }]]);
        expect(links.photos.map(({ slug, url, expires_at }) => [slug, url, expires_at.toISOString()])).toEqual(photos.map(({ slug, url, expires_at }) => [slug, url, expires_at]));
        vi.unstubAllGlobals();
    });

    it("T16 sampling-plans refuses an answer outside the contract", async () => {
        apiFetchMock.mockResolvedValueOnce({ ...samplingPlans, lots: [{ lot_slug: "lot-1", sampling_plan: { ...plan, plan_key: undefined } }] });

        await expect(incomingDecisionService.samplingPlans("inc-1", "kritis-aql-1", () => true)).rejects.toMatchObject({ status: 502 });
    });
});

describe("incomingDecisionService mutations", () => {
    const isCurrent = () => true;
    const cases = [
        { name: "T24.1 decide", call: () => incomingDecisionService.decide("inc-1", decideBody, photos, isCurrent), body: decideBody, files: photos },
        { name: "T16 decide with a chosen version", call: () => incomingDecisionService.decide("inc-1", chosenDecideBody, [], isCurrent), body: chosenDecideBody, files: [] },
    ];

    it.each(cases)("$name sends the payload text and the photos in their order, and parses the response", async ({ call, body, files }) => {
        apiFetchMock.mockResolvedValueOnce(wireIncoming);

        const res = await call();

        expect(apiFetchMock.mock.calls).toEqual([["/qc/incoming/inc-1/decisions", { method: "POST", formData: expect.any(FormData), isCurrent, throwOnUnknownOutcome: true }]]);
        const formData = apiFetchMock.mock.calls[0]![1]!.formData!;
        expect([...new Set(formData.keys())]).toEqual(files.length > 0 ? ["payload", "photos"] : ["payload"]);
        expect(JSON.parse(String(formData.get("payload")))).toEqual(body);
        expect(formData.getAll("photos").map((file) => (file as File).name)).toEqual(files.map((file) => file.name));
        expect(res.created_at).toBeInstanceOf(Date);
    });

    it.each(cases)("$name throws ApiClientError(502) when the response fails the shared schema", async ({ call }) => {
        apiFetchMock.mockResolvedValueOnce({ ...wireIncoming, status: "UNKNOWN" });

        const error = await call().catch((e: unknown) => e);

        expect(error).toBeInstanceOf(ApiClientError);
        expect(error).toMatchObject({ status: 502 });
    });

    it("decideFinal sends the samples only, and parses the response (final-decision BR18)", async () => {
        const body = {
            expected_version: 4, idempotency_key: KEY_1, lot_slug: "lot-1", expected_lot_version: 3,
            samples: [{ purpose: "OTHER" as const, recipient_name: "Marketing", qty: 2, purpose_detail: "Foto" }],
        };
        apiFetchMock.mockResolvedValueOnce(wireIncoming);

        const res = await incomingDecisionService.decideFinal("inc/1", body, isCurrent);

        expect(apiFetchMock.mock.calls).toEqual([["/qc/incoming/inc%2F1/final-decisions", { method: "POST", json: body, isCurrent, throwOnUnknownOutcome: true }]]);
        expect(res.created_at).toBeInstanceOf(Date);
    });
});
