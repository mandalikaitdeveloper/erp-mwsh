import * as shared from "@erp/shared/lib/unit-ratio";
import { BadRequestError } from "./errors.js";

// Exact fraction arithmetic for unit conversion ratios (BR5, D07). The math lives in the shared helper, so the
// API and the web preview read one implementation (recipe BR39, AC98). This file keeps the API edge: a bad
// decimal or a zero divisor is a 400 with the code INVALID_UNIT_RATIO, as before.

export type Ratio = shared.Ratio;

const toBadRequest = <Args extends unknown[], Result>(fn: (...args: Args) => Result) =>
    (...args: Args): Result => {
        try {
            return fn(...args);
        } catch (error) {
            if (error instanceof shared.UnitRatioError) throw new BadRequestError(error.message, error.code);
            throw error;
        }
    };

export const parseRatio = toBadRequest(shared.parseRatio);
export const multiplyRatio = toBadRequest(shared.multiplyRatio);
export const divideRatio = toBadRequest(shared.divideRatio);
export const compareRatio = shared.compareRatio;
export const formatRatio = shared.formatRatio;
