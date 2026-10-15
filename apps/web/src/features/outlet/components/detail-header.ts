import type { OutletTypeDTO } from "@erp/shared/enums";

export type OutletHeaderSource =
    | {
        state: "master";
        name: string;
        code: string;
        type: OutletTypeDTO;
        isTrashed: boolean;
      }
    | {
        state: "stock";
        name: string;
        code: string;
        type: OutletTypeDTO;
        isTrashed: false;
      }
    | {
        state: "skeleton";
        isTrashed: false;
      };

export interface ResolveOutletHeaderInput {
    canInfo: boolean;
    outlet?: {
        name: string;
        code: string;
        type: OutletTypeDTO;
        deleted_at: Date | null;
    } | null;
    isStockLoading: boolean;
    stockOutlet?: {
        name: string;
        code: string;
        type: OutletTypeDTO;
    } | null;
}

export function resolveOutletHeaderSource(input: ResolveOutletHeaderInput): OutletHeaderSource {
    if (input.canInfo && input.outlet) {
        return {
            state: "master",
            name: input.outlet.name,
            code: input.outlet.code,
            type: input.outlet.type,
            isTrashed: !!input.outlet.deleted_at,
        };
    }

    if (!input.canInfo) {
        if (input.isStockLoading || !input.stockOutlet) {
            return {
                state: "skeleton",
                isTrashed: false,
            };
        }

        return {
            state: "stock",
            name: input.stockOutlet.name,
            code: input.stockOutlet.code,
            type: input.stockOutlet.type,
            isTrashed: false,
        };
    }

    return {
        state: "skeleton",
        isTrashed: false,
    };
}
