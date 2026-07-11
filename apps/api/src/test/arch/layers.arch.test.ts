import { test } from "bun:test";
import { projectFiles } from "archunit";
import { expectNoViolations } from "./_helpers.js";

// L1 — schema is the lowest layer: it must not import service/controller/route.
test("L1: *.schema.ts must not depend on service/controller/route", async () => {
    for (const target of ["*.service.ts", "*.controller.ts", "*.route.ts"]) {
        await expectNoViolations(
            projectFiles()
                .withName("*.schema.ts")
                .shouldNot()
                .dependOnFiles()
                .withName(target),
        );
    }
});

// L2 — service sits below controller/route.
test("L2: *.service.ts must not depend on controller/route", async () => {
    for (const target of ["*.controller.ts", "*.route.ts"]) {
        await expectNoViolations(
            projectFiles()
                .withName("*.service.ts")
                .shouldNot()
                .dependOnFiles()
                .withName(target),
        );
    }
});

// L3 — controller sits below route.
test("L3: *.controller.ts must not depend on route", async () => {
    await expectNoViolations(
        projectFiles()
            .withName("*.controller.ts")
            .shouldNot()
            .dependOnFiles()
            .withName("*.route.ts"),
    );
});

// D1 — only service (and workers) touch the DB. Controller/route/schema must
// not import the local prisma module src/config/prisma.ts.
test("D1: controller/route/schema must not import config/prisma.ts", async () => {
    for (const layer of ["*.controller.ts", "*.route.ts", "*.schema.ts"]) {
        await expectNoViolations(
            projectFiles()
                .withName(layer)
                .shouldNot()
                .dependOnFiles()
                .inPath("**/config/prisma.ts"),
        );
    }
});
