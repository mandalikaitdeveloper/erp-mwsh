import { describe, expect, it, vi } from "vitest";

vi.mock("@/features/forecast/rm/buffer.service", () => ({
    list: vi.fn(),
    active: vi.fn(),
}));

import * as service from "@/features/forecast/rm/buffer.service";
import { BUFFER_KEY, bufferQueries } from "@/features/forecast/rm/buffer.queries";

describe("bufferQueries", () => {
    it("has a stable root key", () => {
        expect(BUFFER_KEY).toBe("forecast.rm.buffer");
    });

    it("list builds the key and invokes service.list", async () => {
        const params = { page: 2, take: 20, search: "leb" };
        const query = bufferQueries.list(params);

        expect(query.queryKey).toEqual([BUFFER_KEY, "list", params]);
        expect(query.staleTime).toBe(30_000);
        await query.queryFn?.({} as never);
        expect(service.list).toHaveBeenCalledWith(params);
    });

    it("choices loads every buffer with take 100 (the BR6 cap)", async () => {
        const query = bufferQueries.choices();

        expect(query.queryKey).toEqual([BUFFER_KEY, "list", { take: 100 }]);
        await query.queryFn?.({} as never);
        expect(service.list).toHaveBeenCalledWith({ take: 100 });
    });

    it("active builds the key and invokes service.active", async () => {
        const query = bufferQueries.active();

        expect(query.queryKey).toEqual([BUFFER_KEY, "active"]);
        await query.queryFn?.({} as never);
        expect(service.active).toHaveBeenCalledTimes(1);
    });
});
