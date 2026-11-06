import { describe, expect, test } from "vitest";
import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import {
    candidateRowSourceLabel,
    candidateSourceLabel,
    isProdevBucket,
    prodevRmSlugs,
} from "@/features/purchase/po/candidates/candidates.source";

type Source = NonNullable<ResponsePurchaseRmCandidateBucketDTO["work_order_source"]>;

const PROJECTION_ID = "0b9e4a52-1f0c-4a6e-8b7e-2f5d3c1a9e10";
const general: Source = { kind: "GENERAL" };
const prodev: Source = { kind: "PRODEV", projection_id: PROJECTION_ID, name: "Grup Aurora", fg_names: ["AURORA 100", "AURORA 2"], finished: false };
const finished: Source = { ...prodev, finished: true };

const bucket = (rm_slug: string, work_order_source?: Source) => ({ rm_slug, work_order_source });

describe("candidateSourceLabel", () => {
    test("names a General bucket", () => {
        expect(candidateSourceLabel(general)).toBe("General");
    });

    test("names the Projection and the FG of an open Prodev bucket", () => {
        expect(candidateSourceLabel(prodev)).toBe("Prodev · Grup Aurora · AURORA 100, AURORA 2");
    });

    test("marks a finished Projection and leaves out its FG (BR16)", () => {
        expect(candidateSourceLabel(finished)).toBe("Prodev (selesai) · Grup Aurora");
    });

    test("gives nothing when the server sent no source", () => {
        expect(candidateSourceLabel(undefined)).toBeNull();
    });
});

describe("prodevRmSlugs", () => {
    test("lists the RM that have a Prodev bucket, finished or not", () => {
        const rows = [bucket("rm-a", general), bucket("rm-a", prodev), bucket("rm-b", general), bucket("rm-c", finished), bucket("rm-d")];

        expect([...prodevRmSlugs(rows)].sort()).toEqual(["rm-a", "rm-c"]);
    });

    test("is empty without a Prodev bucket", () => {
        expect(prodevRmSlugs([bucket("rm-a", general), bucket("rm-b")]).size).toBe(0);
    });
});

describe("candidateRowSourceLabel", () => {
    const rows = [bucket("rm-a", general), bucket("rm-a", prodev), bucket("rm-b", general), bucket("rm-c")];
    const withProdev = prodevRmSlugs(rows);

    test("labels both buckets of an RM that has a Prodev bucket", () => {
        expect(candidateRowSourceLabel(rows[0]!, withProdev)).toBe("General");
        expect(candidateRowSourceLabel(rows[1]!, withProdev)).toBe("Prodev · Grup Aurora · AURORA 100, AURORA 2");
    });

    test("shows nothing for an RM without a Prodev bucket (BR11)", () => {
        expect(candidateRowSourceLabel(rows[2]!, withProdev)).toBeNull();
        expect(candidateRowSourceLabel(rows[3]!, withProdev)).toBeNull();
    });

    test("reads a row without a source as General when its RM has a Prodev bucket", () => {
        expect(candidateRowSourceLabel(bucket("rm-a"), withProdev)).toBe("General");
    });
});

describe("isProdevBucket", () => {
    test("is true only for a Prodev source; a General, an absent source, or a finished General one is not", () => {
        expect(isProdevBucket(bucket("rm-a", prodev))).toBe(true);
        expect(isProdevBucket(bucket("rm-a", finished))).toBe(true);
        expect(isProdevBucket(bucket("rm-a", general))).toBe(false);
        expect(isProdevBucket(bucket("rm-a"))).toBe(false);
    });
});
