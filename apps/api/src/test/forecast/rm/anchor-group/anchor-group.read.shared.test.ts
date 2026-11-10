import { describe, expect, test } from "bun:test";
import {
    evaluateGroupItems,
    missingRoleReasons,
    type AnchorGroupCheckItem,
    type RecipeLine,
} from "../../../../modules/application/forecast/rm/anchor-group/anchor-group.read.shared.js";

const member = (index: number): AnchorGroupCheckItem => ({
    rm_id: `rm-${index}`, rm_name: `RM ${index}`, role: "MEMBER", is_others: false, rm_deleted: false,
    paired_fg_id: `fg-${index}`, paired_fg_deleted: false,
});
const anchor: AnchorGroupCheckItem = {
    rm_id: "anchor", rm_name: "Anchor", role: "ANCHOR", is_others: false, rm_deleted: false, paired_fg_id: null, paired_fg_deleted: false,
};

describe("evaluateGroupItems", () => {
    test("C8: the validity check indexes recipe lines once (200 members, 200,000 lines)", () => {
        const members = Array.from({ length: 200 }, (_, index) => member(index));
        const lines: RecipeLine[] = members.flatMap((item) => [
            { fg_id: item.paired_fg_id!, rm_id: item.rm_id },
            { fg_id: item.paired_fg_id!, rm_id: "anchor" },
        ]);
        // Lines of other FG and RM that the groups of a full deployment would add to the same batch.
        for (let index = 0; index < 200_000; index += 1) lines.push({ fg_id: `other-fg-${index}`, rm_id: `other-rm-${index}` });

        // Count the reads of each line field: a linear pass reads a line a constant number of times,
        // a scan per member would read it once per member. No wall-clock limit (T06).
        let reads = 0;
        const counted: RecipeLine[] = lines.map((line) => ({
            get fg_id() { reads += 1; return line.fg_id; },
            get rm_id() { reads += 1; return line.rm_id; },
        }));

        const reasons = evaluateGroupItems([anchor, ...members], counted);

        expect(reasons).toEqual([]);
        expect(reads).toBeLessThanOrEqual(counted.length * 4);
    });

    test("keeps BR5b and BR6 reasons", () => {
        const first = member(1);
        const second = member(2);
        const lines: RecipeLine[] = [
            { fg_id: "fg-1", rm_id: "rm-1" },
            { fg_id: "fg-1", rm_id: "stranger" },
            { fg_id: "fg-2", rm_id: "rm-1" },
        ];

        const reasons = evaluateGroupItems([anchor, first, second], lines);

        expect(reasons).toEqual([
            "Resep FG pasangan RM RM 1 memuat RM selain RM anggota dan anchor grup",
            "RM RM 1 dipakai di resep FG lain",
            "Resep FG pasangan tidak memuat RM RM 2",
            "Resep FG pasangan RM RM 2 memuat RM selain RM anggota dan anchor grup",
        ]);
    });
});

describe("missingRoleReasons (BR18)", () => {
    test("a complete group has no reason", () => {
        expect(missingRoleReasons([anchor, member(1)])).toEqual([]);
    });

    test("a group without an anchor item has one reason", () => {
        expect(missingRoleReasons([member(1)])).toEqual(["Grup belum punya RM anchor"]);
    });

    test("a group without a member item has one reason", () => {
        expect(missingRoleReasons([anchor])).toEqual(["Grup belum punya anggota"]);
    });

    test("a group without any item has both reasons", () => {
        expect(missingRoleReasons([])).toEqual(["Grup belum punya RM anchor", "Grup belum punya anggota"]);
    });
});
