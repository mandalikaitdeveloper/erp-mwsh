import { describe, expect, test } from "bun:test";
import { ArgsError, parseExportArgs } from "../../../../scripts/item-gate/args.js";
import { GateRefusal, assertAllowedApi, assertAllowedDatabase, assertSideBinding } from "../../../../scripts/item-gate/allow-list.js";
import { main } from "../../../../scripts/item-gate/index.js";

describe("AB6: clone allow list", () => {
    test("accepts the two clone databases", () => {
        expect(() => assertAllowedDatabase("postgresql://u:p@localhost:5432/flamboyan_s12_gate_a?schema=public")).not.toThrow();
        expect(() => assertAllowedDatabase("postgresql://u:p@localhost:5432/flamboyan_s12_gate_b")).not.toThrow();
    });

    test("refuses a production or development database name", () => {
        expect(() => assertAllowedDatabase("postgresql://u:p@localhost:5432/flamboyan")).toThrow(GateRefusal);
        expect(() => assertAllowedDatabase("postgresql://u:p@localhost:5432/flamboyan_s12_gate")).toThrow(GateRefusal);
    });

    test("a refusal never prints the password or the full URL", () => {
        try {
            assertAllowedDatabase("postgresql://admin:s3cret-pass@db.prod.example:5432/erp_prod");
            throw new Error("must refuse");
        } catch (error) {
            const message = (error as Error).message;
            expect(message).toContain("erp_prod");
            expect(message).not.toContain("s3cret-pass");
            expect(message).not.toContain("admin");
        }
    });

    test("refuses a malformed database URL", () => {
        expect(() => assertAllowedDatabase("not a url")).toThrow(GateRefusal);
    });

    test("accepts localhost and 127.0.0.1 API hosts on the clone ports 3101 and 3102", () => {
        expect(() => assertAllowedApi("http://localhost:3101")).not.toThrow();
        expect(() => assertAllowedApi("http://127.0.0.1:3102/api/app")).not.toThrow();
    });

    test("S21: refuses any API port outside 3101 and 3102 before the first request", () => {
        expect(() => assertAllowedApi("http://localhost:3000")).toThrow(GateRefusal);
        expect(() => assertAllowedApi("http://127.0.0.1:3100")).toThrow(GateRefusal);
        expect(() => assertAllowedApi("http://localhost:3103")).toThrow(GateRefusal);
        expect(() => assertAllowedApi("http://localhost")).toThrow(GateRefusal);
        expect(() => assertAllowedApi("https://localhost")).toThrow(GateRefusal);
    });

    test("S21: the port refusal names the allowed ports", () => {
        try {
            assertAllowedApi("http://localhost:3000");
            throw new Error("must refuse");
        } catch (error) {
            expect((error as Error).message).toContain("3101");
            expect((error as Error).message).toContain("3102");
        }
    });

    test("S21: the host of --db must be localhost or 127.0.0.1", () => {
        expect(() => assertAllowedDatabase("postgresql://u:p@127.0.0.1:5432/flamboyan_s12_gate_a")).not.toThrow();
        expect(() => assertAllowedDatabase("postgresql://u:p@other-host:5432/flamboyan_s12_gate_a")).toThrow(GateRefusal);
        expect(() => assertAllowedDatabase("postgresql://u:p@localhost.evil.example/flamboyan_s12_gate_b")).toThrow(GateRefusal);
        expect(() => assertAllowedDatabase("postgresql:///flamboyan_s12_gate_a")).toThrow(GateRefusal);
    });

    test("S21: the host refusal prints the host, never the password", () => {
        try {
            assertAllowedDatabase("postgresql://admin:s3cret-pass@other-host:5432/flamboyan_s12_gate_a");
            throw new Error("must refuse");
        } catch (error) {
            const message = (error as Error).message;
            expect(message).toContain("other-host");
            expect(message).not.toContain("s3cret-pass");
        }
    });

    test("refuses any other API host, including look-alikes", () => {
        expect(() => assertAllowedApi("https://erp.example.com")).toThrow(GateRefusal);
        expect(() => assertAllowedApi("http://localhost.evil.example")).toThrow(GateRefusal);
        expect(() => assertAllowedApi("http://127.0.0.1.evil.example")).toThrow(GateRefusal);
        expect(() => assertAllowedApi("nonsense")).toThrow(GateRefusal);
    });

    test("an injected allow list replaces the default", () => {
        expect(() => assertAllowedDatabase("postgresql://u:p@localhost/flamboyan_s12_gate_test", ["flamboyan_s12_gate_test"])).not.toThrow();
        expect(() => assertAllowedApi("http://gate.local:4000", ["gate.local"], [4000])).not.toThrow();
        expect(() => assertAllowedDatabase("postgresql://u:p@db.local/flamboyan_s12_gate_a", undefined, ["db.local"])).not.toThrow();
    });
});

describe("parseExportArgs", () => {
    const base = ["export", "--side", "A", "--db", "postgresql://u:p@localhost/x", "--api", "http://localhost:3000", "--token", "/tmp/t", "--out", "/tmp/o.json"];

    test("reads every flag", () => {
        expect(parseExportArgs(base)).toEqual({
            side: "A", databaseUrl: "postgresql://u:p@localhost/x", apiBaseUrl: "http://localhost:3000", tokenPath: "/tmp/t", outPath: "/tmp/o.json",
        });
    });

    test("refuses a missing flag, a bad side, and an unknown flag", () => {
        expect(() => parseExportArgs(["export", "--side", "A"])).toThrow(ArgsError);
        expect(() => parseExportArgs(base.map((value) => (value === "A" ? "C" : value)))).toThrow(ArgsError);
        expect(() => parseExportArgs([...base, "--x", "1"])).toThrow(ArgsError);
    });

    test("an args error never holds the database URL", () => {
        try {
            parseExportArgs(["export", "--side", "A", "--db", "postgresql://u:topsecret@localhost/x"]);
            throw new Error("must refuse");
        } catch (error) {
            expect((error as Error).message).not.toContain("topsecret");
        }
    });
});

describe("export command path (S21)", () => {
    test("refuses a non-clone API port with exit 1 before any request", async () => {
        const calls: string[] = [];
        const fetchFake = async (input: string | URL): Promise<Response> => {
            calls.push(String(input));
            return new Response("{}");
        };
        const code = await main(
            ["export", "--side", "A", "--db", "postgresql://u:p@localhost/flamboyan_s12_gate_a", "--api", "http://localhost:3000", "--token", "/tmp/none", "--out", "/tmp/none.json"],
            { fetch: fetchFake },
        );
        expect(code).toBe(1);
        expect(calls).toEqual([]);
    });
});

describe("S21: side binding of the clone", () => {
    const dbA = "postgresql://u:p@localhost/flamboyan_s12_gate_a";
    const dbB = "postgresql://u:p@localhost/flamboyan_s12_gate_b";

    test("accepts side A with database a and port 3101, side B with database b and port 3102", () => {
        expect(() => assertSideBinding("A", dbA, "http://localhost:3101")).not.toThrow();
        expect(() => assertSideBinding("B", dbB, "http://127.0.0.1:3102")).not.toThrow();
    });

    test("refuses every other combination of side, database, and port", () => {
        expect(() => assertSideBinding("A", dbA, "http://localhost:3102")).toThrow(GateRefusal);
        expect(() => assertSideBinding("A", dbB, "http://localhost:3101")).toThrow(GateRefusal);
        expect(() => assertSideBinding("B", dbB, "http://localhost:3101")).toThrow(GateRefusal);
        expect(() => assertSideBinding("B", dbA, "http://localhost:3102")).toThrow(GateRefusal);
    });

    test("the refusal names the side, never the password", () => {
        try {
            assertSideBinding("A", "postgresql://admin:s3cret-pass@localhost/flamboyan_s12_gate_a", "http://localhost:3102");
            throw new Error("must refuse");
        } catch (error) {
            const message = (error as Error).message;
            expect(message).toContain("A");
            expect(message).toContain("3101");
            expect(message).not.toContain("s3cret-pass");
        }
    });

    test("export refuses side A with the side B port before any request or token read", async () => {
        const calls: string[] = [];
        const fetchFake = async (input: string | URL): Promise<Response> => {
            calls.push(String(input));
            return new Response("{}");
        };
        const code = await main(
            ["export", "--side", "A", "--db", dbA, "--api", "http://localhost:3102", "--token", "/tmp/none", "--out", "/tmp/none.json"],
            { fetch: fetchFake },
        );
        expect(code).toBe(1);
        expect(calls).toEqual([]);
    });
});
