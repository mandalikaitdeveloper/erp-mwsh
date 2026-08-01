# Runtime Rules (TanStack Query + TanStack Start)

## queryOptions Factory + Loader Prefetch

The queryKey + queryFn live in a `queryOptions` factory (`[feature].queries.ts`), consumed by BOTH the route loader and the hook. queryClient lives in router context; hydration via `@tanstack/react-router-ssr-query`.

```typescript
// products.queries.ts
export const productQueries = {
  list: (params) => queryOptions({ queryKey: ['products', params], queryFn: () => ProductService.list(params) }),
  detail: (id) => queryOptions({ queryKey: ['products', id], queryFn: () => ProductService.detail(id) }),
};

// route: loader prefetch → SSR + instant nav
loader: ({ context }) => context.queryClient.ensureQueryData(productQueries.list(params)),

// hook: consume the same factory, never re-declare inline
const list = useQuery(productQueries.list(params));
```

## Conditional Queries

When a query depends on an input that might be undefined (e.g., an ID from the URL), spread the factory and add the `enabled` flag.

```typescript
import { useQuery } from '@tanstack/react-query'

function useProductDetail(productId: number | undefined) {
  return useQuery({
    ...productQueries.detail(Number(productId)),
    enabled: !!productId, // Only run if productId is truthy
  });
}
```

## Cache Invalidation

Mutations should almost always invalidate related query keys in their `onSuccess` handler. This keeps the UI in sync after an update.

queryKey convention: `["products", params]` (list) / `["products", id]` (detail); sub-module uses a dot prefix (`["product.stock", params]`). After a mutation, invalidate ALL variants of the domain key with `type: "all"`.

```typescript
// features/products/use.product.ts
export const useFormProduct = () => {
    const queryClient = useQueryClient();
    const setNotif = useSetAtom(notificationAtom);

    return useMutation<ResponseProductDTO, ApiClientError, RequestProductDTO>({
        mutationFn: (data) => productService.update(data),
        onSuccess: () => {
            // Invalidate every variant of the products domain key
            queryClient.invalidateQueries({ queryKey: ["products"], type: "all" });
            setNotif({ title: "Ubah Produk", message: "Berhasil memperbarui data" });
        },
        // form error 400 → handleApiFormError(error, form.setError) DI KOMPONEN
    });
};
```

## `mutate` vs `mutateAsync`

Prefer `mutate` by default for event handlers. Use `mutateAsync` only when you need to chain multiple mutations or handle them in a specific order via Promises.

### Rules:
- **`mutate`**: Best for simple actions. Handle success/error via callbacks.
- **`mutateAsync`**: Use with `try/catch`. Good for `await`ing multiple operations.

```typescript
// ✅ Preferred: mutate
const onSubmit = (data) => {
  updateMutation.mutate(data, {
    onSuccess: () => closeModal(),
  });
};

// ✅ Chained: mutateAsync
const onComplexAction = async (data) => {
  try {
    const parent = await createParent.mutateAsync(data.parent);
    await createChild.mutateAsync({ ...data.child, parentId: parent.id });
    toast.success("Both created");
  } catch (error) {
    toast.error("Failed to sequence operations");
  }
};
```

## Best Practices
- **queryOptions Factory**: Always define queryKey + queryFn once in `[feature].queries.ts` and consume it from both the loader and the hook — never inline.
- **Optimistic Updates**: Use `onMutate` to update the cache before the server responds if the UI needs to feel instantaneous.
- **Error Handling**: mutation error type = `ApiClientError` (`@/lib/api`). Form-field error (400) → `handleApiFormError(error, form.setError)` di komponen; global error toast → `errorAtom`; success → `notificationAtom`. Do not use toast libraries directly in hooks. (`FetchError`/`ResponseError` = axios legacy.)
