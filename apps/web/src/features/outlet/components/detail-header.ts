import type { OutletTypeDTO } from "@erp/shared/enums";

export type OutletHeaderSource =
    | {
        state: "master";
        slug: string;
        name: string;
        code: string;
        type: OutletTypeDTO;
        isTrashed: boolean;
      }
    | {
        state: "skeleton";
        isTrashed: false;
      };

export interface ResolveOutletHeaderInput {
    outlet?: {
        slug: string;
        name: string;
        code: string;
        type: OutletTypeDTO;
        deleted_at: Date | null;
    } | null;
}

// The page needs `outlet:read` (BR11), so the header always comes from the outlet master data.
export function resolveOutletHeaderSource(input: ResolveOutletHeaderInput): OutletHeaderSource {
    if (!input.outlet) return { state: "skeleton", isTrashed: false };
    return {
        state: "master",
        slug: input.outlet.slug,
        name: input.outlet.name,
        code: input.outlet.code,
        type: input.outlet.type,
        isTrashed: !!input.outlet.deleted_at,
    };
}
