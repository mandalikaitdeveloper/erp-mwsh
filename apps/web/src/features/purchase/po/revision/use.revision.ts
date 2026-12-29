import { useCallback } from "react";
import { skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { useStore } from "jotai";
import type { ResponsePurchaseOrderDTO } from "@erp/shared/purchase/po/po.schema";
import type { RequestPurchaseOrderRevisionReturnDTO, RequestPurchaseOrderRevisionWithdrawDTO } from "@erp/shared/purchase/po/revision/revision.schema";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import type { CommandAttemptSlot, CommandSlotAttempt } from "@/hooks/use-command-attempt-slot";
import { authScopeFromStore, useAuthScope } from "@/features/auth/auth-scope";
import { forecastRmKeys } from "@/features/forecast/rm/rm.queries";
import { invalidateRecommendationReads } from "@/features/forecast/recommendation/recommendation.queries";
import { candidatesKeys } from "../candidates/candidates.queries";
import { purchasePoKeys } from "../po.queries";
import { revisionKeys } from "./revision.queries";
import { revisionQueries } from "./revision.queries";
import * as revisionService from "./revision.service";

/** READ: the revisions of the PO for the section "Revisi PO". It waits for a PO that has one (`enabled`, ui.md → PO detail). */
export function useRevisions(slug: string, enabled: boolean) {
    const options = revisionQueries.list(slug);
    return useQuery({ ...options, queryFn: enabled ? options.queryFn : skipToken });
}

/** READ: one revision with its compare rows. It waits for the panel or the decision dialog to need it (`enabled`); each open reads fresh (BR21). */
export function useRevision(slug: string, revisionSlug: string | null, enabled: boolean) {
    const options = revisionQueries.read(slug, revisionSlug ?? "");
    return useQuery({ ...options, queryFn: enabled && revisionSlug !== null ? options.queryFn : skipToken });
}

// The key of every command comes from the hook, one per attempt (S11, FS10). `useCommandKey` numbers each file object, so the
// same files keep the key through a resend and another pick after a refusal gets a new key (U16).
type ReasonBody = Pick<RequestPurchaseOrderRevisionReturnDTO, "reason">;
export type PurchaseOrderRevisionCommand =
    // BR21: AMEND and SPLIT hold `document`, a SPLIT also holds `document_b` (PO B); a cancel of the open quantity holds none.
    | { kind: "approve"; revision_slug: string; body: { document?: File; document_b?: File } }
    | { kind: "return"; revision_slug: string; body: ReasonBody }
    // BR29: the requester or another holder of the request key withdraws it with a reason.
    | { kind: "withdraw"; revision_slug: string; body: Pick<RequestPurchaseOrderRevisionWithdrawDTO, "reason"> };
export type PurchaseOrderRevisionCommandKind = PurchaseOrderRevisionCommand["kind"];
export type PurchaseOrderRevisionCommandTarget = { slug: string; kind: PurchaseOrderRevisionCommandKind };
export type PurchaseOrderRevisionCommandAttempt = CommandSlotAttempt<PurchaseOrderRevisionCommand, string, PurchaseOrderRevisionCommandTarget>;
export type PurchaseOrderRevisionCommandSlot = CommandAttemptSlot<PurchaseOrderRevisionCommand, string, PurchaseOrderRevisionCommandTarget>;

/**
 * The revision commands carry no `expected_version`: a replay of the key returns the first answer, also after the revision
 * was decided (api.md → Idempotency). So no code is raised only after a replay.
 */
export const REVISION_COMMAND_POST_REPLAY_CODES: Record<PurchaseOrderRevisionCommandKind, readonly string[]> = {
    approve: [],
    return: [],
    withdraw: [],
};

const revisionCommandIdentity = (scope: string, slug: string): string => JSON.stringify([scope, slug]);

interface RevisionCommandOptions {
    slug: string;
    slot: PurchaseOrderRevisionCommandSlot;
    onRefreshResult?: (fresh: boolean) => void;
}

function useActionRevisionCommand(kind: PurchaseOrderRevisionCommandKind, options: RevisionCommandOptions) {
    const { slug, slot, onRefreshResult } = options;
    const store = useStore();
    useAuthScope();
    const queryClient = useQueryClient();
    const readIdentity = useCallback(() => revisionCommandIdentity(authScopeFromStore(store), slug), [store, slug]);
    const ownsAttempt = useCallback((attempt: PurchaseOrderRevisionCommandAttempt) => attempt.target.slug === slug && attempt.target.kind === kind, [slug, kind]);
    // A committed decision changes the PO, its revisions, the approval inbox, the history, and the Recommendation reads (BR21, BR22).
    const markReadsStale = useCallback(() => {
        for (const queryKey of [purchasePoKeys.all, candidatesKeys.all, forecastRmKeys.all]) {
            void queryClient.invalidateQueries({ queryKey, type: "all", refetchType: "none" });
        }
        for (const queryKey of [purchasePoKeys.detail(slug), revisionKeys.list(slug), [...purchasePoKeys.all, "approvals"], purchasePoKeys.history(slug)]) {
            void queryClient.invalidateQueries({ queryKey, refetchType: "active" });
        }
        void invalidateRecommendationReads(queryClient);
    }, [queryClient, slug]);
    const outcome = useCommandOutcome<PurchaseOrderRevisionCommand, ResponsePurchaseOrderDTO, string, PurchaseOrderRevisionCommandTarget>({
        execute: (command, key, isCurrent) => {
            switch (command.kind) {
                case "approve": return revisionService.approveRevision(slug, command.revision_slug, { ...command.body, idempotency_key: key }, isCurrent);
                case "return": return revisionService.returnRevision(slug, command.revision_slug, { ...command.body, idempotency_key: key }, isCurrent);
                case "withdraw": return revisionService.withdrawRevision(slug, command.revision_slug, { ...command.body, idempotency_key: key }, isCurrent);
            }
        },
        readIdentity,
        slot,
        target: { slug, kind },
        ownsAttempt,
        postReplayCodes: (command) => REVISION_COMMAND_POST_REPLAY_CODES[command.kind],
        refreshQueryKeys: [purchasePoKeys.detail(slug)],
        onCommit: markReadsStale,
        onRefreshResult,
    });
    return {
        ...outcome,
        // One slot holds one command: a hook never claims it for another kind.
        submit: (command: PurchaseOrderRevisionCommand) => command.kind === kind
            ? outcome.submit(command)
            : Promise.resolve({ sent: false as const, reason: "blocked" as const }),
    };
}

/** "Setujui Revisi" (BR21): the signed document goes with the key as multipart. The answer is the PO detail of PO A. */
export const useActionRevisionApprove = (options: RevisionCommandOptions) => useActionRevisionCommand("approve", options);

/** "Kembalikan Revisi" (BR21): the Approver PO returns a waiting revision with a reason. */
export const useActionRevisionReturn = (options: RevisionCommandOptions) => useActionRevisionCommand("return", options);

/** "Tarik Revisi" (BR29): the requester or a holder of the request key withdraws a waiting revision with a reason. */
export const useActionRevisionWithdraw = (options: RevisionCommandOptions) => useActionRevisionCommand("withdraw", options);
