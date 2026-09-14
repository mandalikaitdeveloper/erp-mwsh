import { describe, expect, test } from "bun:test";
import { validatePush } from "../check-protected-branch";

const SHA1 = "a".repeat(40);
const SHA1_B = "b".repeat(40);
const SHA256 = "c".repeat(64);
const ZERO_SHA1 = "0".repeat(40);

function pushLine(localRef: string, localOid: string, remoteRef: string, remoteOid: string) {
    return `${localRef} ${localOid} ${remoteRef} ${remoteOid}`;
}

describe("validatePush", () => {
    test("allows push to a feature branch", () => {
        const input = pushLine("refs/heads/feature/x", SHA1, "refs/heads/feature/x", SHA1_B);
        expect(validatePush(input)).toEqual([]);
    });

    test("blocks direct push to main", () => {
        const input = pushLine("refs/heads/bugfix/y", SHA1, "refs/heads/main", SHA1_B);
        expect(validatePush(input)).toHaveLength(1);
        expect(validatePush(input)[0]).toContain("refs/heads/main");
    });

    test("blocks refspec push to main from a differently-named local branch", () => {
        const input = pushLine("refs/heads/some-other-branch", SHA1, "refs/heads/main", SHA1_B);
        expect(validatePush(input)).toHaveLength(1);
    });

    test("blocks push to main from detached HEAD", () => {
        const input = pushLine("HEAD", SHA1, "refs/heads/main", SHA1_B);
        expect(validatePush(input)).toHaveLength(1);
    });

    test("allows deletion of a non-protected ref", () => {
        const input = pushLine("(delete)", ZERO_SHA1, "refs/heads/feature/x", SHA1);
        expect(validatePush(input)).toEqual([]);
    });

    test("blocks deletion of main", () => {
        const input = pushLine("(delete)", ZERO_SHA1, "refs/heads/main", SHA1);
        expect(validatePush(input)).toHaveLength(1);
    });

    test("accepts SHA-256 object ids", () => {
        const input = pushLine("refs/heads/feature/x", SHA256, "refs/heads/feature/x", SHA256);
        expect(validatePush(input)).toEqual([]);
    });

    test("handles multiple push updates, only flagging protected ones", () => {
        const input = [
            pushLine("refs/heads/feature/x", SHA1, "refs/heads/feature/x", SHA1_B),
            pushLine("refs/heads/bugfix/y", SHA1, "refs/heads/main", SHA1_B),
        ].join("\n");
        expect(validatePush(input)).toHaveLength(1);
    });

    test("does not allow dev or staging to bypass protection (not protected in trunk-only model)", () => {
        const input = pushLine("refs/heads/feature/x", SHA1, "refs/heads/dev", SHA1_B);
        expect(validatePush(input)).toEqual([]);
    });

    test("flags a malformed line instead of silently allowing it", () => {
        expect(validatePush("not a valid push line")).toHaveLength(1);
    });

    test("rejects a remote ref that does not start with refs/", () => {
        const input = pushLine("refs/heads/feature/x", SHA1, "main", SHA1_B);
        expect(validatePush(input)).toHaveLength(1);
    });

    test("ignores blank lines", () => {
        const input = `\n${pushLine("refs/heads/feature/x", SHA1, "refs/heads/feature/x", SHA1_B)}\n\n`;
        expect(validatePush(input)).toEqual([]);
    });

    test("empty input yields no errors", () => {
        expect(validatePush("")).toEqual([]);
    });
});
