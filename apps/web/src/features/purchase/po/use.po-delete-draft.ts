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
/** The first request of the delete: the PO it was for, its body, and the identity that confirmed it. A resend sends exactly this. */
export type PoDeleteDraftAttempt = { slug: string; identity: string; body: RequestPurchaseOrderDeleteDTO };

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
// A resend that the server answers with a body and one of these statuses proves the body was refused, so the first request did not
// commit either. A 404 with a body proves the draft is gone, a 409 with a body that the version is stale. Any other answer (401, 403,
// 429, 5xx) is about the resend alone, and an answer without a body proves nothing: the result of the first request stays unknown.
const REFUSING_STATUSES: readonly number[] = [400, 422];

/**
 * The Hapus Draf flow of one PO, held by the detail page from the first send (P2-R1-F1 to F5, DS-M07, FS12). The page owns it,
 * so a refetch that answers 404 after a lost answer cannot take the status or the check path away with the dialog.
 * - A lost answer keeps the first body for "Kirim Ulang" until an answer proves the result (`classifyMutationOutcome` first:
 *   an answer without a body never ends the unknown state, P2-R2-F2).
 * - "Periksa Data" stores the fresh detail in the cache, and a 409 reloads it: a new confirmation reads the newest version.
 * - The attempt carries the PO slug and the identity that confirmed it. The send, the resend, the check, and the eviction use
 *   that slug only. The detail of another PO sees an idle flow (P1-R2-F3, P2-R2-F1).
 * - A deleted or gone draft leaves no cached detail behind once the page unmounts or moves to another PO.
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
    const [reloadingSlug, setReloadingSlug] = useState<string | null>(null);
    // The lock lives in a ref, so a call captured in an earlier render sees the same state as a new one.
    const live = useRef<{ phase: PoDeleteDraftPhase; attempt: PoDeleteDraftAttempt | null; busy: boolean; reloadingSlug: string | null }>({ phase: "idle", attempt: null, busy: false, reloadingSlug: null });
    const currentSlug = useRef(slug);
    currentSlug.current = slug;
    const endedSlug = useRef<string | null>(null);

    const commit = useCallback((next: { phase?: PoDeleteDraftPhase; attempt?: PoDeleteDraftAttempt | null }) => {
        if (next.phase !== undefined) { live.current.phase = next.phase; setPhaseState(next.phase); }
        if (next.attempt !== undefined) { live.current.attempt = next.attempt; setAttemptState(next.attempt); }
    }, []);

    useEffect(() => {
        setMessage(null);
        return () => {
            // The draft is gone: its detail would answer 404 for the next reader. It leaves the cache with the page or when the page moves on.
            if (endedSlug.current !== null) queryClient.removeQueries({ queryKey: purchasePoKeys.detail(endedSlug.current), exact: true });
            endedSlug.current = null;
        };
    }, [queryClient, slug]);

    const reload = useCallback((target: string) => {
        live.current.reloadingSlug = target;
        setReloadingSlug(target);
        void refreshAfterConflict(target).catch(() => undefined).finally(() => {
            if (live.current.reloadingSlug === target) live.current.reloadingSlug = null;
            setReloadingSlug((held) => (held === target ? null : held));
        });
    }, [refreshAfterConflict]);

    const run = useCallback(async (current: PoDeleteDraftAttempt, resend: boolean): Promise<PoDeleteDraftResult> => {
        live.current.busy = true;
        setMessage(null);
        commit({ phase: "sending" });
        try {
            await remove.mutateAsync({ slug: current.slug, ...current.body, identity: current.identity });
            endedSlug.current = current.slug;
            commit({ phase: "idle", attempt: null });
            return { kind: "deleted" };
        } catch (error) {
            if (error instanceof PoDeleteIdentityChangedError) {
                // Nothing went out in this run. A first send is over; the result of an earlier send stays unknown.
                setMessage(SESSION_CHANGED_MESSAGE);
                commit(resend ? { phase: "uncertain" } : { phase: "idle", attempt: null });
                return { kind: "identity" };
            }
            // Classify first: an answer without a body (or a lost one) proves nothing, whatever its status says.
            const withBody = classifyMutationOutcome(error) === "failure";
            const status = withBody && error instanceof ApiClientError ? error.status : null;
            if (!withBody) {
                commit({ phase: "uncertain" });
                return { kind: "uncertain" };
            }
            // Only a resend reads 404 as the proof that the first request committed (T63). A 404 on the first send is a refusal.
            if (status === 404 && resend) {
                endedSlug.current = current.slug;
                commit({ phase: "gone" });
                return { kind: "gone" };
            }
            if (status === 409) {
                commit({ phase: "idle", attempt: null });
                reload(current.slug);
                return { kind: "conflict" };
            }
            if (!resend || (status !== null && REFUSING_STATUSES.includes(status))) {
                commit({ phase: "idle", attempt: null });
                return { kind: "rejected", error };
            }
            // A resend answered with something about this request only: the body stays, and the text shows.
            if (error instanceof ApiClientError) setMessage(error.message);
            commit({ phase: "uncertain" });
            return { kind: "uncertain" };
        } finally {
            live.current.busy = false;
        }
    }, [commit, reload, remove]);

    const start = useCallback((body: RequestPurchaseOrderDeleteDTO): Promise<PoDeleteDraftResult> => {
        const target = currentSlug.current;
        if (live.current.busy || live.current.phase === "sending" || live.current.reloadingSlug === target) return Promise.resolve({ kind: "blocked" });
        const held = live.current.attempt;
        // A held attempt of another PO is dropped: the buyer moved on, and it must never be sent from here.
        if (held !== null && held.slug === target && live.current.phase !== "idle") return Promise.resolve({ kind: "blocked" });
        // The lock is set before the first await: a second click finds the flow busy.
        live.current.busy = true;
        const next: PoDeleteDraftAttempt = { slug: target, identity: authScopeFromStore(store), body };
        commit({ attempt: next, phase: "idle" });
        return run(next, false);
    }, [commit, run, store]);

    const resend = useCallback((): Promise<PoDeleteDraftResult> => {
        const held = live.current.attempt;
        if (held === null || held.slug !== currentSlug.current || live.current.busy || live.current.phase !== "uncertain") return Promise.resolve({ kind: "blocked" });
        if (held.identity !== authScopeFromStore(store)) {
            setMessage(SESSION_CHANGED_MESSAGE);
            return Promise.resolve({ kind: "identity" });
        }
        live.current.busy = true;
        return run(held, true);
    }, [run, store]);

    /** DS-M07 "Periksa Data": does the server still hold the draft? A hit ends the uncertain state and refreshes the detail. */
    const check = useCallback(async (): Promise<PoDeleteDraftCheck> => {
        const target = currentSlug.current;
        const held = live.current.attempt;
        const mine = held !== null && held.slug === target;
        setChecking(true);
        setMessage(null);
        try {
            const result = await probeDraft(target);
            if (result.state === "GONE") {
                endedSlug.current = target;
                if (mine) commit({ phase: "gone" });
            } else if (mine) {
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
    }, [commit, probeDraft]);

    /** The user accepts to leave the unknown result (after the close confirmation). The first body is dropped. */
    const dismiss = useCallback(() => {
        const held = live.current.attempt;
        if (live.current.busy || held === null || held.slug !== currentSlug.current) return;
        setMessage(null);
        commit({ phase: "idle", attempt: null });
    }, [commit]);

    // The detail of another PO sees an idle flow: the attempt belongs to the PO that was confirmed.
    const mine = attempt !== null && attempt.slug === slug ? attempt : null;
    const shownPhase: PoDeleteDraftPhase = mine !== null ? phase : "idle";
    const identityChanged = mine !== null && mine.identity !== scope;
    const reloading = reloadingSlug === slug;
    return {
        phase: shownPhase,
        attempt: mine,
        /** The text under the form: the last answer that is about one request only, or the session notice. */
        message: identityChanged && shownPhase === "uncertain" ? SESSION_CHANGED_MESSAGE : message,
        checking,
        reloading,
        isSending: shownPhase === "sending",
        identityChanged,
        canResend: shownPhase === "uncertain" && mine !== null && !identityChanged,
        start,
        resend,
        check,
        dismiss,
    };
}

export type PoDeleteDraftFlow = ReturnType<typeof useActionPoDeleteDraft>;
