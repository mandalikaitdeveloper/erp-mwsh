import { useCallback, useEffect, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useStore } from "jotai";
import type { RequestPurchaseOrderDeleteDTO, ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import { ApiClientError } from "@/lib/api";
import { classifyMutationOutcome } from "@/lib/mutation-outcome";
import { authScopeFromStore, useAuthScope } from "@/features/auth/auth-scope";
import { purchasePoKeys } from "./po.queries";
import { PoDeleteIdentityChangedError, useActionPurchaseOrder, useFormPurchaseOrder } from "./use.po";

export type PoDeleteDraftPhase = "idle" | "sending" | "uncertain" | "gone";
/** The first request of the delete: its body and the identity that confirmed it. A resend sends exactly this. */
export type PoDeleteDraftAttempt = { identity: string; body: RequestPurchaseOrderDeleteDTO };

export type PoDeleteDraftResult =
    | { kind: "deleted" }
    | { kind: "gone" }
    | { kind: "uncertain" }
    /** The version is stale: the detail reloads, and a new confirmation waits for it. */
    | { kind: "conflict" }
    /** The server refused the body (a confirmed failure). The screen maps it to its fields. */
    | { kind: "rejected"; error: unknown }
    /** The identity changed: nothing went out in this run. */
    | { kind: "identity" }
    | { kind: "blocked" };

export type PoDeleteDraftCheck = { state: "EXISTS"; po: ResponsePurchaseOrderDTO } | { state: "GONE" } | { state: "FAILED" };

export const SESSION_CHANGED_MESSAGE = "Sesi berubah. Muat ulang halaman.";
const CHECK_FAILED_MESSAGE = "Data draf belum bisa diperiksa. Coba lagi.";
// A resend answered with one of these proves the first request: 404 the draft is gone, 409 the version is stale, 400 and 422 the body
// is refused. Any other answer (401, 403, 429, 5xx) is about the resend alone, so the result of the first request stays unknown.
const PROVING_STATUSES: readonly number[] = [400, 409, 422];

/**
 * The Hapus Draf flow of one PO, held by the detail page from the first send (P2-R1-F1 to F5, DS-M07, FS12). The page owns it,
 * so a refetch that answers 404 after a lost answer cannot take the status or the check path away with the dialog.
 * - A lost answer keeps the first body for "Kirim Ulang" until an answer proves the result (`classifyMutationOutcome`).
 * - "Periksa Data" stores the fresh detail in the cache, and a 409 reloads it: a new confirmation reads the newest version.
 * - The attempt carries the identity that confirmed it. The send and each resend check it right before the request goes out.
 * - A deleted or gone draft leaves no cached detail behind once the page unmounts.
 */
export function useActionPoDeleteDraft(slug: string) {
    const store = useStore();
    const scope = useAuthScope();
    const queryClient = useQueryClient();
    const { remove, probeDraft } = useFormPurchaseOrder();
    const { refreshAfterConflict } = useActionPurchaseOrder();
    const [phase, setPhaseState] = useState<PoDeleteDraftPhase>("idle");
    const [attempt, setAttemptState] = useState<PoDeleteDraftAttempt | null>(null);
    const [message, setMessage] = useState<string | null>(null);
    const [checking, setChecking] = useState(false);
    const [reloading, setReloading] = useState(false);
    // The lock lives in a ref, so a call captured in an earlier render sees the same state as a new one.
    const live = useRef<{ phase: PoDeleteDraftPhase; attempt: PoDeleteDraftAttempt | null; busy: boolean; reloading: boolean }>({ phase: "idle", attempt: null, busy: false, reloading: false });
    const ended = useRef(false);

    const commit = useCallback((next: { phase?: PoDeleteDraftPhase; attempt?: PoDeleteDraftAttempt | null }) => {
        if (next.phase !== undefined) { live.current.phase = next.phase; setPhaseState(next.phase); }
        if (next.attempt !== undefined) { live.current.attempt = next.attempt; setAttemptState(next.attempt); }
    }, []);

    useEffect(() => () => {
        // The draft is gone: its detail would answer 404 for the next reader. It leaves the cache with the page.
        if (ended.current) queryClient.removeQueries({ queryKey: purchasePoKeys.detail(slug), exact: true });
    }, [queryClient, slug]);

    const reload = useCallback(() => {
        live.current.reloading = true;
        setReloading(true);
        void refreshAfterConflict(slug).catch(() => undefined).finally(() => {
            live.current.reloading = false;
            setReloading(false);
        });
    }, [refreshAfterConflict, slug]);

    const run = useCallback(async (current: PoDeleteDraftAttempt, resend: boolean): Promise<PoDeleteDraftResult> => {
        live.current.busy = true;
        setMessage(null);
        commit({ phase: "sending" });
        try {
            await remove.mutateAsync({ slug, ...current.body, identity: current.identity });
            ended.current = true;
            commit({ phase: "idle", attempt: null });
            return { kind: "deleted" };
        } catch (error) {
            if (error instanceof PoDeleteIdentityChangedError) {
                // Nothing went out in this run. A first send is over; the result of an earlier send stays unknown.
                setMessage(SESSION_CHANGED_MESSAGE);
                commit(resend ? { phase: "uncertain" } : { phase: "idle", attempt: null });
                return { kind: "identity" };
            }
            const status = error instanceof ApiClientError ? error.status : null;
            // Only a resend reads 404 as the proof that the first request committed (T63). A 404 on the first send is a refusal.
            if (status === 404 && resend) {
                ended.current = true;
                commit({ phase: "gone" });
                return { kind: "gone" };
            }
            if (status === 409) {
                commit({ phase: "idle", attempt: null });
                reload();
                return { kind: "conflict" };
            }
            const proven = resend ? status !== null && PROVING_STATUSES.includes(status) : classifyMutationOutcome(error) === "failure";
            if (proven) {
                commit({ phase: "idle", attempt: null });
                return { kind: "rejected", error };
            }
            // Unknown: the body stays. An answer that is about this request only shows its text.
            if (error instanceof ApiClientError && classifyMutationOutcome(error) === "failure") setMessage(error.message);
            commit({ phase: "uncertain" });
            return { kind: "uncertain" };
        } finally {
            live.current.busy = false;
        }
    }, [commit, reload, remove, slug]);

    const start = useCallback((body: RequestPurchaseOrderDeleteDTO): Promise<PoDeleteDraftResult> => {
        if (live.current.busy || live.current.phase !== "idle" || live.current.reloading) return Promise.resolve({ kind: "blocked" });
        // The lock is set before the first await: a second click finds the flow busy.
        live.current.busy = true;
        const next: PoDeleteDraftAttempt = { identity: authScopeFromStore(store), body };
        commit({ attempt: next });
        return run(next, false);
    }, [commit, run, store]);

    const resend = useCallback((): Promise<PoDeleteDraftResult> => {
        const held = live.current.attempt;
        if (held === null || live.current.busy || live.current.phase !== "uncertain") return Promise.resolve({ kind: "blocked" });
        if (held.identity !== authScopeFromStore(store)) {
            setMessage(SESSION_CHANGED_MESSAGE);
            return Promise.resolve({ kind: "identity" });
        }
        live.current.busy = true;
        return run(held, true);
    }, [run, store]);

    /** DS-M07 "Periksa Data": does the server still hold the draft? A hit ends the uncertain state and refreshes the detail. */
    const check = useCallback(async (): Promise<PoDeleteDraftCheck> => {
        setChecking(true);
        setMessage(null);
        try {
            const result = await probeDraft(slug);
            if (result.state === "GONE") {
                ended.current = true;
                commit({ phase: "gone" });
            } else {
                // The lost request did not commit. The user may delete again, from the fresh version.
                commit({ phase: "idle", attempt: null });
            }
            return result;
        } catch {
            setMessage(CHECK_FAILED_MESSAGE);
            return { state: "FAILED" };
        } finally {
            setChecking(false);
        }
    }, [commit, probeDraft, slug]);

    /** The user accepts to leave the unknown result (after the close confirmation). The first body is dropped. */
    const dismiss = useCallback(() => {
        if (live.current.busy) return;
        setMessage(null);
        commit({ phase: "idle", attempt: null });
    }, [commit]);

    const identityChanged = attempt !== null && attempt.identity !== scope;
    return {
        phase,
        attempt,
        /** The text under the form: the last answer that is about one request only, or the session notice. */
        message: identityChanged && phase === "uncertain" ? SESSION_CHANGED_MESSAGE : message,
        checking,
        reloading,
        isSending: phase === "sending",
        identityChanged,
        canResend: phase === "uncertain" && attempt !== null && !identityChanged,
        start,
        resend,
        check,
        dismiss,
    };
}

export type PoDeleteDraftFlow = ReturnType<typeof useActionPoDeleteDraft>;
