import { useCallback, useRef, useState } from "react";
import {
    commandSlotReducer,
    type CommandAttemptSlot,
    type CommandSlotAction,
    type CommandSlotAttempt,
    type CommandSlotState,
} from "@/hooks/use-command-attempt-slot";
import type { RecommendationCommand, RecommendationCommandAttempt, RecommendationCommandSlot, RecommendationCommandTarget } from "./use.recommendation";

/**
 * One attempt slot for each unit key, with no limit on the number of units. The unit panel outlives a change of period, and each
 * unit with a request in flight keeps its own slot, so a request of another unit never holds an action of this unit (FS12,
 * S1-R3-F2). Every transition is the compare-and-set of `commandSlotReducer`, on the state of its own unit.
 */
type Slot = RecommendationCommandSlot;
type State = CommandSlotState<RecommendationCommand, string, RecommendationCommandTarget>;
type Action = CommandSlotAction<RecommendationCommand, string, RecommendationCommandTarget>;

const EMPTY_STATE: State = { attempt: null, committedKey: null };

export interface RecommendationSlotFamily {
    /** The slot of a unit key. Its functions are the same for the same key, so a dialog can hold them across renders. */
    slotFor: (unitKey: string) => Slot;
    /** The units that hold a request now, with their slots. */
    held: () => Array<{ unitKey: string; attempt: RecommendationCommandAttempt; slot: Slot }>;
}

export function useRecommendationSlotFamily(): RecommendationSlotFamily {
    const states = useRef(new Map<string, State>());
    const functions = useRef(new Map<string, Omit<Slot, "attempt" | "committedKey">>());
    const [, setVersion] = useState(0);

    const dispatch = useCallback((unitKey: string, action: Action): boolean => {
        const current = states.current.get(unitKey) ?? EMPTY_STATE;
        const next = commandSlotReducer(current, action);
        if (next === current) return false;
        states.current.set(unitKey, next);
        setVersion((version) => version + 1);
        return true;
    }, []);

    const functionsFor = useCallback((unitKey: string): Omit<Slot, "attempt" | "committedKey"> => {
        const cached = functions.current.get(unitKey);
        if (cached) return cached;
        const get = () => states.current.get(unitKey)?.attempt ?? null;
        const made: Omit<Slot, "attempt" | "committedKey"> = {
            get,
            claim: (attempt: Omit<CommandSlotAttempt<RecommendationCommand, string, RecommendationCommandTarget>, "phase" | "replay" | "result">) =>
                dispatch(unitKey, { type: "claim", attempt: { ...attempt, phase: "sending", replay: false, result: null } }) || get()?.key === attempt.key,
            markSending: (key) => dispatch(unitKey, { type: "sending", key }),
            markLeft: (key) => dispatch(unitKey, { type: "left", key }),
            markUncertain: (key, error) => dispatch(unitKey, { type: "uncertain", key, error }),
            recordResendRejection: (key, error) => dispatch(unitKey, { type: "rejection", key, error }),
            recordFirstSendFailure: (key, error) => dispatch(unitKey, { type: "failure", key, error }),
            block: (key, reason, error) => dispatch(unitKey, { type: "block", key, reason, error }),
            release: (key, committed = false) => dispatch(unitKey, { type: "release", key, committed }),
        };
        functions.current.set(unitKey, made);
        return made;
    }, [dispatch]);

    const slotFor = (unitKey: string): Slot => {
        const state = states.current.get(unitKey) ?? EMPTY_STATE;
        const slot: CommandAttemptSlot<RecommendationCommand, string, RecommendationCommandTarget> = {
            attempt: state.attempt, committedKey: state.committedKey, ...functionsFor(unitKey),
        };
        return slot;
    };
    const held = () => [...states.current]
        .flatMap(([unitKey, state]) => (state.attempt === null ? [] : [{ unitKey, attempt: state.attempt, slot: slotFor(unitKey) }]));
    return { slotFor, held };
}
