# Rule Catalog - Service Data Access (Repository Pattern)

## Scope

- Covers: Implementing database access patterns within the **Service Layer** (`.service.ts`), managing complex query reuse, and maintaining clean separation from controllers.
- Does NOT cover: Prisma schema design (handled by `db-schema-rule.md`) or basic architecture layering (handled by `architecture-rule.md`).

## Rules

### Encapsulate all DB logic in Services

- Category: maintainability
- Severity: critical
- Description: In this project, the **Service Layer** doubles as the repository layer. All Prisma Client interactions (ORM or Raw SQL) must be encapsulated within service methods.
- Suggested fix: Do not introduce a separate repository folder or abstraction layer. Instead, focus on building robust, reusable service methods that handle all data persistence and retrieval.
- Example:
  - Good (Service handles everything — fungsi terekspor, bukan class):
    ```typescript
    // [feature].service.ts
    export const detail = async (id: number) =>
      prisma.product.findUnique({
        where: { id },
        include: { unit: true, size: true },
      });
    ```

### Reuse shared query logic via Helper Methods

- Category: maintainability
- Severity: suggestion
- Description: If multiple service functions need the same complex filter, join, or mapping logic, extract it into a private (non-exported) helper di file service.
- Suggested fix: Pakai helper/konstanta module-private (tidak diekspor) untuk shared `include` block atau transformasi kolom (mis. `Decimal`→`Number`).
- Example:
  - Good (Shared helper module-private, fungsi terekspor):

    ```typescript
    // helper module-private (tidak diekspor)
    const standardIncludes = { product_type: true, unit: true, size: true } as const;

    export const list = async () =>
      prisma.product.findMany({ include: standardIncludes });

    export const detail = async (id: number) =>
      prisma.product.findUnique({ where: { id }, include: standardIncludes });
    ```

### Handle Transactions in Services

- Category: reliability
- Severity: critical
- Description: Complex operations involving multiple table updates must use `prisma.$transaction` within the service method to ensure atomicity.
- Suggested fix: Wrap multi-step database changes in a transaction block. Avoid exposing transaction objects (`tx`) outside of the service layer unless required for service-to-service calls.
- Example:
  - Good (Atomic transaction):
    ```typescript
    export const clean = async () => {
      await prisma.$transaction(async (tx) => {
        await tx.forecast.deleteMany({ where: { ... } });
        await tx.product.deleteMany({ where: { ... } });
      });
    };
    ```

### Use Case-Specific DTOs for Service Returns

- Category: maintainability
- Severity: suggestion
- Description: Service methods should return data formatted according to the `Response[Feature]DTO` defined in the schema. Do not return raw Prisma entities if they contain sensitive data or require type transformation.
- Suggested fix: Map Prisma results to DTOs and handle type conversions (e.g., Decimal results to numbers) before returning them to the controller.
