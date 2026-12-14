import { describe, expect, test } from "vitest";
import type { ResponsePurchaseRmCandidateBucketDTO } from "@erp/shared/purchase/po/candidates/candidates.schema";
import {
    candidateRowSourceLabel,
    candidateSourceLabel,
    isNonGeneralBucket,
    sourcedItemIds,
} from "@/features/purchase/po/candidates/candidates.source";

type Source = NonNullable<ResponsePurchaseRmCandidateBucketDTO["work_order_source"]>;

const PROJECTION_ID = "0b9e4a52-1f0c-4a6e-8b7e-2f5d3c1a9e10";
const general: Source = { kind: "GENERAL" };
const discontinue: Source = { kind: "DISCONTINUE" };
const prodev: Source = { kind: "PRODEV", projection_id: PROJECTION_ID, name: "Grup Aurora", fg_names: ["AURORA 100", "AURORA 2"], finished: false };
const finished: Source = { ...prodev, finished: true };

// A row names its item by `item.id` (BR18, N8); an item id here is any string, the helper never parses it.
const bucket = (itemId: string, work_order_source?: Source) => ({
    item: { id: itemId, sku: itemId.toUpperCase(), name: itemId, type: "RM" as const },
    work_order_source,
});

const withoutItem = (work_order_source?: Source) => ({ work_order_source });

describe("candidateSourceLabel", () => {
    test("names a General bucket", () => {
        expect(candidateSourceLabel(general)).toBe("General");
    });

    test("names a Discontinue bucket (BR11)", () => {
        expect(candidateSourceLabel(discontinue)).toBe("Discontinue");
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

describe("sourcedItemIds", () => {
    test("lists the RM that have a Prodev or a Discontinue bucket, finished or not", () => {
        const rows = [bucket("rm-a", general), bucket("rm-a", prodev), bucket("rm-b", general), bucket("rm-c", finished), bucket("rm-d"), bucket("rm-e", discontinue)];

        expect([...sourcedItemIds(rows)].sort()).toEqual(["rm-a", "rm-c", "rm-e"]);
    });

    test("skips a row that carries no item", () => {
        expect([...sourcedItemIds([withoutItem(prodev), bucket("rm-a", prodev)])]).toEqual(["rm-a"]);
    });

    test("is empty without a non-General bucket", () => {
        expect(sourcedItemIds([bucket("rm-a", general), bucket("rm-b")]).size).toBe(0);
    });
});

describe("candidateRowSourceLabel", () => {
    const rows = [bucket("rm-a", general), bucket("rm-a", prodev), bucket("rm-b", general), bucket("rm-c"), bucket("rm-d", discontinue), bucket("rm-e", general), bucket("rm-e", discontinue)];
    const withSource = sourcedItemIds(rows);

    test("labels both buckets of an RM that has a Prodev bucket", () => {
        expect(candidateRowSourceLabel(rows[0]!, withSource)).toBe("General");
        expect(candidateRowSourceLabel(rows[1]!, withSource)).toBe("Prodev · Grup Aurora · AURORA 100, AURORA 2");
    });

    test("shows nothing for an RM without a non-General bucket (BR11)", () => {
        expect(candidateRowSourceLabel(rows[2]!, withSource)).toBeNull();
        expect(candidateRowSourceLabel(rows[3]!, withSource)).toBeNull();
    });

    test("labels the bucket of an RM that has only a Discontinue Work Order", () => {
        expect(candidateRowSourceLabel(rows[4]!, withSource)).toBe("Discontinue");
    });

    test("labels both buckets of an RM that has a General and a Discontinue one", () => {
        expect(candidateRowSourceLabel(rows[5]!, withSource)).toBe("General");
        expect(candidateRowSourceLabel(rows[6]!, withSource)).toBe("Discontinue");
    });

    test("a General-only list still shows no label", () => {
        const generalOnly = [bucket("rm-a", general), bucket("rm-b", general), bucket("rm-c")];
        const none = sourcedItemIds(generalOnly);

        expect(generalOnly.map((row) => candidateRowSourceLabel(row, none))).toEqual([null, null, null]);
    });

    test("names a missing source of a labelled RM as General", () => {
        const mixed = [bucket("rm-a"), bucket("rm-a", discontinue)];

        expect(candidateRowSourceLabel(mixed[0]!, sourcedItemIds(mixed))).toBe("General");
    });
});

describe("isNonGeneralBucket", () => {
    test("is true for a Prodev, a finished Prodev, and a Discontinue bucket", () => {
        expect(isNonGeneralBucket(bucket("rm-a", prodev))).toBe(true);
        expect(isNonGeneralBucket(bucket("rm-a", finished))).toBe(true);
        expect(isNonGeneralBucket(bucket("rm-a", discontinue))).toBe(true);
    });

    test("is false for a General bucket and for a bucket without a source", () => {
        expect(isNonGeneralBucket(bucket("rm-a", general))).toBe(false);
        expect(isNonGeneralBucket(bucket("rm-a"))).toBe(false);
    });
});
