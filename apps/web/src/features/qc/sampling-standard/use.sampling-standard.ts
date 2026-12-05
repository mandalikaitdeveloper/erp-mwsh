import { useQueryClient, type QueryKey } from "@tanstack/react-query";
import { useStore } from "jotai";
import type {
    QueryQCSamplingStandardDeleteDTO,
    QueryQCSamplingStandardDTO,
    RequestQCSamplingStandardPublishDTO,
    RequestQCSamplingStandardSaveDTO,
    ResponseQCSamplingStandardDTO,
} from "@erp/shared/qc/sampling-standard/sampling-standard.schema";
import { authScopeFromStore, useAuthScope } from "@/features/auth/auth-scope";
import { useCommandAttemptSlot } from "@/hooks/use-command-attempt-slot";
import { useCommandOutcome } from "@/hooks/use-command-outcome";
import { samplingStandardKeys as keys } from "./sampling-standard.queries";
import * as service from "./sampling-standard.service";

type Save = Omit<RequestQCSamplingStandardSaveDTO, "idempotency_key">;
type Publish = Omit<RequestQCSamplingStandardPublishDTO, "idempotency_key">;
type Delete = Omit<QueryQCSamplingStandardDeleteDTO, "idempotency_key">;
type Command =
    | { kind: "create" }
    | { kind: "save"; body: Save }
    | { kind: "publish"; body: Publish }
    | { kind: "delete"; query: Delete };

const postReplayCodes = [
    "SAMPLING_STANDARD_NOT_FOUND",
    "STALE_VERSION",
    "SAMPLING_STANDARD_DRAFT_EXISTS",
    "SAMPLING_STANDARD_PUBLISHED",
    "SAMPLING_STANDARD_INCOMPLETE",
    "SAMPLING_STANDARD_EFFECTIVE_DATE_PAST",
] as const;

/** The list page owns create. The version page shares one slot between save, publish and delete. */
export function useSamplingStandardAttemptSlot() {
    return useCommandAttemptSlot<Command, string, string>();
}

type Options = {
    slot: ReturnType<typeof useSamplingStandardAttemptSlot>;
    onRefreshResult?: (fresh: boolean) => void;
};
type VersionOptions = Options & { slug: string };

function execute(command: Command, idempotency_key: string, isCurrent: () => boolean, slug: string): Promise<ResponseQCSamplingStandardDTO> {
    switch (command.kind) {
        case "create": return service.create({ idempotency_key }, isCurrent);
        case "save": return service.save(slug, { ...command.body, idempotency_key }, isCurrent);
        case "publish": return service.publish(slug, { ...command.body, idempotency_key }, isCurrent);
        case "delete": return service.remove(slug, { ...command.query, idempotency_key }, isCurrent);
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
    useAuthScope(); // Re-render on a session change, including while an offline send is waiting.
    const outcome = useCommandOutcome<Command, ResponseQCSamplingStandardDTO, string, string>({
        execute,
        readIdentity: () => authScopeFromStore(store),
        slot: options.slot,
        target: slug,
        ownsAttempt: (attempt) => attempt.target === slug && attempt.payload.kind === kind,
        postReplayCodes,
        refreshQueryKeys,
        checkQueryKeys,
        onRefreshResult: options.onRefreshResult,
        onCommit: () => {
            void client.invalidateQueries({ queryKey: keys.all, type: "all", refetchType: "none" });
        },
    });
    return {
        ...outcome,
        status: outcome.postReplayRejection ? "failure" as const : outcome.status,
        acknowledge: (key: string) => {
            if (!outcome.acknowledge(key)) return false;
            // A confirmed refusal ends this standard write. The next submit starts with a fresh key.
            return outcome.discard();
        },
    };
}

export function useActionSamplingStandardCreate(options: Options & { query: Partial<QueryQCSamplingStandardDTO> }) {
    const outcome = useStandardWrite("create", "", options, [keys.list(options.query), keys.draftProbe()]);
    return { ...outcome, submit: () => outcome.submit({ kind: "create" }) };
}

export function useFormSamplingStandardSave(options: VersionOptions) {
    const outcome = useStandardWrite("save", options.slug, options, [keys.detail(options.slug)]);
    return { ...outcome, submit: (body: Save) => outcome.submit({ kind: "save", body: structuredClone(body) }) };
}

export function useActionSamplingStandardPublish(options: VersionOptions) {
    const outcome = useStandardWrite("publish", options.slug, options, [keys.detail(options.slug)]);
    return { ...outcome, submit: (body: Publish) => outcome.submit({ kind: "publish", body: { ...body } }) };
}

export function useActionSamplingStandardDelete(options: VersionOptions) {
    const client = useQueryClient();
    // While uncertain, check the version. After deletion, refresh the cached reads of the destination list.
    const destination = () => [keys.list(), keys.draftProbe()].filter((key) => client.getQueryState(key) !== undefined);
    const outcome = useStandardWrite("delete", options.slug, options, [keys.detail(options.slug)], destination);
    return { ...outcome, submit: (query: Delete) => outcome.submit({ kind: "delete", query: { ...query } }) };
}
