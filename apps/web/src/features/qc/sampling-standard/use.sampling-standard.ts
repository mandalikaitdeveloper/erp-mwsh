import { useCallback } from "react";
import { skipToken, useInfiniteQuery, useQuery, useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useStore } from "jotai";
import type {
    QCSamplingAqlDTO,
    QueryQCSamplingStandardDeleteDTO,
    QueryQCSamplingStandardDTO,
    RequestQCSamplingStandardCreateDTO,
    RequestQCSamplingStandardPublishDTO,
    RequestQCSamplingStandardSaveDTO,
    ResponseQCSamplingIsoMatrixDTO,
    ResponseQCSamplingStandardDTO,
} from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { apiErrorCode } from "@/lib/api";
import { qcSessionAtom, useQCSession, type QCSession } from "../use.qc-session";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import { qcIncomingKeys } from "../incoming/incoming.queries";
import { samplingStandardKeys as keys, samplingStandardQueries } from "./sampling-standard.queries";
import * as service from "./sampling-standard.service";

type Create = Omit<RequestQCSamplingStandardCreateDTO, "idempotency_key">;
type Save = Omit<RequestQCSamplingStandardSaveDTO, "idempotency_key">;
// Publish, set default, archive, and restore share one body: the row version (D12).
type Transition = Omit<RequestQCSamplingStandardPublishDTO, "idempotency_key">;
type Delete = Omit<QueryQCSamplingStandardDeleteDTO, "idempotency_key">;
type TransitionKind = "publish" | "set-default" | "set-special-default" | "archive" | "restore";
type Command =
    | { kind: "create"; body: Create }
    | { kind: "save"; body: Save }
    | { kind: TransitionKind; body: Transition }
    | { kind: "delete"; query: Delete };

// docs/modules/qc/sampling-standard-simplify/flow.md → Post-replay codes. The server raises each code only after its
// replay check, so a resend that receives one proves that the key stored no effect.
const found = ["SAMPLING_STANDARD_NOT_FOUND", "STALE_VERSION"] as const;
const postReplayCodes: Record<Command["kind"], readonly string[]> = {
    create: ["SAMPLING_STANDARD_DRAFT_EXISTS", "SAMPLING_STANDARD_NAME_TAKEN"],
    save: [...found, "SAMPLING_STANDARD_PUBLISHED", "SAMPLING_STANDARD_NAME_TAKEN"],
    publish: [...found, "SAMPLING_STANDARD_PUBLISHED", "SAMPLING_STANDARD_INCOMPLETE"],
    delete: [...found, "SAMPLING_STANDARD_PUBLISHED"],
    "set-default": [...found, "SAMPLING_STANDARD_NOT_PUBLISHED"],
    // special-test ui.md → Lost answer of "Jadikan Default Uji Khusus": the same codes as set-default.
    "set-special-default": [...found, "SAMPLING_STANDARD_NOT_PUBLISHED"],
    archive: [...found, "SAMPLING_STANDARD_NOT_PUBLISHED", "SAMPLING_STANDARD_IS_DEFAULT", "SAMPLING_STANDARD_IS_SPECIAL_DEFAULT"],
    restore: [...found, "SAMPLING_STANDARD_NOT_ARCHIVED"],
};
// BR20: the event of the first send is from before this change, so the server cannot replay it. The first send may have
// had an effect: the outcome stays uncertain, and only a page reload shows the result.
const REPLAY_UNAVAILABLE = "IDEMPOTENCY_REPLAY_UNAVAILABLE";

export function useSamplingStandardList(search: QueryQCSamplingStandardDTO) {
    return useQuery(samplingStandardQueries.list(search));
}

export function useSamplingStandardDraftProbe(canManage: boolean) {
    const options = samplingStandardQueries.draftProbe();
    return useQuery({ ...options, queryFn: canManage ? options.queryFn : skipToken });
}

export function useSamplingStandardDetail(slug: string, fromCreate: boolean) {
    return useQuery({ ...samplingStandardQueries.detail(slug), refetchOnMount: fromCreate ? "always" : true });
}

/** Reads the ISO matrix of an AQL value on demand: the edit form refills its cells after the confirm (BR6). */
export function useSamplingStandardIsoMatrix(): (aql: QCSamplingAqlDTO) => Promise<ResponseQCSamplingIsoMatrixDTO> {
    const client = useQueryClient();
    return useCallback((aql: QCSamplingAqlDTO) => client.query(samplingStandardQueries.isoMatrix(aql)), [client]);
}

/** The PUBLISHED versions of the "Standar sampling" combobox. No request while the combobox is closed. */
export function useSamplingStandardPublishedSearch(search: string, enabled: boolean) {
    const options = samplingStandardQueries.published(search);
    return useInfiniteQuery({ ...options, queryFn: enabled ? options.queryFn : skipToken });
}

export function useSamplingStandardTableState() {
    const search = useSearch({ from: "/(application)/qc/sampling-standard/" });
    const navigate = useNavigate({ from: "/qc/sampling-standard/" });
    const patch = (next: Partial<QueryQCSamplingStandardDTO>) => {
        void navigate({ search: previous => ({ ...previous, ...next }) });
    };
    return {
        search,
        setStatus: (status: QueryQCSamplingStandardDTO["status"]) => patch({ status, page: 1 }),
        setPage: (page: number) => patch({ page }),
        setPageSize: (take: number) => patch({ take, page: 1 }),
    };
}

/** The list page owns create. The version page shares one slot between its writes. */
export function useSamplingStandardAttemptSlot() {
    return useCommandAttemptSlot<Command, QCSession, string>();
}

type Options = {
    slot: ReturnType<typeof useSamplingStandardAttemptSlot>;
    onRefreshResult?: (fresh: boolean) => void;
};
type VersionOptions = Options & { slug: string };

function execute(command: Command, idempotency_key: string, isCurrent: () => boolean, slug: string): Promise<ResponseQCSamplingStandardDTO> {
    switch (command.kind) {
        case "create": return service.create({ ...command.body, idempotency_key }, isCurrent);
        case "save": return service.save(slug, { ...command.body, idempotency_key }, isCurrent);
        case "publish": return service.publish(slug, { ...command.body, idempotency_key }, isCurrent);
        case "delete": return service.remove(slug, { ...command.query, idempotency_key }, isCurrent);
        case "set-default": return service.setDefault(slug, { ...command.body, idempotency_key }, isCurrent);
        case "set-special-default": return service.setSpecialDefault(slug, { ...command.body, idempotency_key }, isCurrent);
        case "archive": return service.archive(slug, { ...command.body, idempotency_key }, isCurrent);
        case "restore": return service.restore(slug, { ...command.body, idempotency_key }, isCurrent);
    }
}

function useStandardWrite(
    kind: Command["kind"],
    slug: string,
    options: Options,
    checkQueryKeys: readonly QueryKey[],
    refreshQueryKeys: readonly QueryKey[] | (() => readonly QueryKey[]) = checkQueryKeys,
) {
    const client = useQueryClient();
    const store = useStore();
    useQCSession();
    const outcome = useCommandOutcome<Command, ResponseQCSamplingStandardDTO, QCSession, string>({
        execute,
        readIdentity: () => store.get(qcSessionAtom),
        slot: options.slot,
        target: slug,
        ownsAttempt: (attempt) => attempt.target === slug && attempt.payload.kind === kind,
        postReplayCodes: (command) => postReplayCodes[command.kind],
        refreshQueryKeys,
        checkQueryKeys,
        onRefreshResult: options.onRefreshResult,
        onCommit: () => {
            void client.invalidateQueries({ queryKey: keys.all, type: "all", refetchType: "none" });
            // A publish (the first sets the default) and a default move change the default version, so the cached
            // "Rencana Sampling" of an Incoming detail is stale (BR11). A move of "Default Uji Khusus" changes the special
            // plan and its key (special-test BR5). The plans of a chosen version live under the detail key.
            if (kind === "publish" || kind === "set-default" || kind === "set-special-default") {
                void client.invalidateQueries({ queryKey: qcIncomingKeys.details(), type: "all", refetchType: "none" });
            }
        },
    });
    const replayUnavailable = outcome.attempt !== null && apiErrorCode(outcome.error) === REPLAY_UNAVAILABLE;
    return {
        ...outcome,
        status: outcome.postReplayRejection ? "failure" as const : outcome.status,
        // AC32: a resend cannot confirm this outcome. The page keeps it uncertain and offers a reload instead.
        replayUnavailable,
        canResend: outcome.canResend && !replayUnavailable,
        acknowledge: (key: string) => {
            if (!outcome.acknowledge(key)) return false;
            // A confirmed refusal ends this standard write. The next submit starts with a fresh key.
            return outcome.discard();
        },
    };
}

export function useActionSamplingStandardCreate(options: Options & { query: Partial<QueryQCSamplingStandardDTO> }) {
    const outcome = useStandardWrite("create", "", options, [keys.list(options.query), keys.draftProbe()]);
    return { ...outcome, submit: (body: Create) => outcome.submit({ kind: "create", body: { ...body } }) };
}

export function useFormSamplingStandardSave(options: VersionOptions) {
    const outcome = useStandardWrite("save", options.slug, options, [keys.detail(options.slug)]);
    return { ...outcome, submit: (body: Save) => outcome.submit({ kind: "save", body: structuredClone(body) }) };
}

function useStandardTransition(kind: TransitionKind, options: VersionOptions) {
    const outcome = useStandardWrite(kind, options.slug, options, [keys.detail(options.slug)]);
    return { ...outcome, submit: (body: Transition) => outcome.submit({ kind, body: { ...body } }) };
}

export function useActionSamplingStandardPublish(options: VersionOptions) {
    return useStandardTransition("publish", options);
}

export function useActionSamplingStandardSetDefault(options: VersionOptions) {
    return useStandardTransition("set-default", options);
}

/** "Jadikan Default Uji Khusus". A success reads the detail again, so the page shows the current mark (special-test ui.md). */
export function useActionSamplingStandardSetSpecialDefault(options: VersionOptions) {
    return useStandardTransition("set-special-default", options);
}

export function useActionSamplingStandardArchive(options: VersionOptions) {
    return useStandardTransition("archive", options);
}

export function useActionSamplingStandardRestore(options: VersionOptions) {
    return useStandardTransition("restore", options);
}

export function useActionSamplingStandardDelete(options: VersionOptions) {
    const client = useQueryClient();
    // While uncertain, check the version. After deletion, refresh the cached reads of the destination list.
    const destination = () => [keys.list(), keys.draftProbe()].filter((key) => client.getQueryState(key) !== undefined);
    const outcome = useStandardWrite("delete", options.slug, options, [keys.detail(options.slug)], destination);
    return { ...outcome, submit: (query: Delete) => outcome.submit({ kind: "delete", query: { ...query } }) };
}
