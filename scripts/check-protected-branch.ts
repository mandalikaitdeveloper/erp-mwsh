#!/usr/bin/env bun
// Block direct push to protected branches — enforce PR-only merges.
// Reads git's pre-push stdin (local_ref local_oid remote_ref remote_oid per
// line) so refspec pushes and detached-HEAD pushes are caught by destination,
// not just the current branch name. Emergency bypass: git push --no-verify

// Trunk-based: main only. Extend this set if dev/staging are introduced.
const PROTECTED_REFS = new Set(["refs/heads/main"]);

export function validatePush(input: string): string[] {
    const errors: string[] = [];
    for (const [index, row] of input.split(/\r?\n/).entries()) {
        if (!row.trim()) continue;
        const fields = row.trim().split(/\s+/);
        const [localRef, localOid, remoteRef, remoteOid] = fields;
        if (
            fields.length !== 4 ||
            !localRef ||
            !remoteRef ||
            !localOid ||
            !remoteOid ||
            !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(localOid) ||
            !/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/i.test(remoteOid) ||
            !remoteRef.startsWith("refs/")
        ) {
            errors.push(`Baris push tidak valid pada baris ${index + 1}.`);
            continue;
        }
        if (PROTECTED_REFS.has(remoteRef)) {
            errors.push(
                `✗ protect-branch: direct push ke '${remoteRef}' dilarang. Workflow yang benar: feature/* atau bugfix/* atau hotfix/*  →  PR ke main. Emergency bypass: git push --no-verify`,
            );
        }
    }
    return errors;
}

if (import.meta.main) {
    try {
        const errors = validatePush(await Bun.stdin.text());
        for (const error of errors) console.error(error);
        process.exitCode = errors.length ? 1 : 0;
    } catch {
        console.error("Tidak bisa membaca push updates; push ditolak.");
        process.exitCode = 1;
    }
}
