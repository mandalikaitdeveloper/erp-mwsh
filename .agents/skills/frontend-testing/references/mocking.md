# Mocking Guide for Frontend Tests

## ⚠️ Important: What NOT to Mock

### DO NOT Mock Base UI Components
Never mock standard UI components from `@/components/ui/` (Shadcn UI) such as:
- `Button`, `Input`, `Select`, `Dialog`, `Badge`

**Why?**
- These components are the building blocks of the UI. Mocking them misses visual integration issues.
- They are simple enough that rendering them doesn't add significant overhead.

## What TO Mock

Only mock these categories to keep tests fast and deterministic:
1. **API Services**: Modules that perform network calls via apiFetch (e.g., `@/features/forecasts/forecast.service`).
2. **Third-party libraries with side effects**: `@tanstack/react-router` (when you only need navigation/params), heavy widgets.
3. **Complex External SDKs**: Maps, charts, or heavy third-party widgets.

## Mock Placement

| Location | Purpose |
|----------|---------|
| Vitest setup file (configured in `vite.config.ts` `test.setupFiles`) | Global mocks shared across the suite. |
| Test file | Test-specific mocks using `vi.mock()`. |

## Essential Mocks

### 1. TanStack Router — two approaches

The app uses **TanStack Router** (file-based, via TanStack Start). For components/hooks that only call router hooks (`useNavigate`, `useParams`, `useSearch`, `Link`, `useRouterState`), **mocking the module is the lighter approach**:

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest'

// Capture the navigate fn so you can assert on it
const navigate = vi.fn()

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-router')>()
  return {
    ...actual, // keep real createRouter, Link impl if needed, etc.
    useNavigate: () => navigate,
    useParams: () => ({ id: 'prod-1' }),
    useSearch: () => ({ page: 1, q: 'abc' }),
    useRouterState: () => ({ location: { pathname: '/forecasts', search: {} } }),
    // Lightweight Link stub that renders a plain anchor
    Link: ({ to, children, ...props }: any) => (
      <a href={typeof to === 'string' ? to : '#'} {...props}>{children}</a>
    ),
  }
})

describe('ForecastToolbar', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('should navigate to detail on row click', async () => {
    render(<ForecastToolbar />)
    fireEvent.click(screen.getByRole('button', { name: /new forecast/i }))
    expect(navigate).toHaveBeenCalledWith({ to: '/forecasts/new' })
  })
})
```

> Use `importOriginal` and spread `...actual` so non-mocked exports (e.g. `createRouter`, `createMemoryHistory`) keep working. Note the factory must return JSX, so the test file extension must be `.tsx`.

For **integration-style** tests that exercise real routing (loaders, route matching, params from the URL), wire up a real router with an in-memory history instead of mocking — see "Router Integration Setup" below.

### 2. API Services (apiFetch based)
Feature services live at `@/features/[module]/[module].service`. Mock the service module to control response data — never mock `fetch`/apiFetch directly. Tests for `queryOptions` factories (`[module].queries.ts`) also mock the service layer beneath them.

```typescript
import * as forecastService from '@/features/forecasts/forecast.service'

vi.mock('@/features/forecasts/forecast.service')

const mockedService = vi.mocked(forecastService)

describe('Forecast Component', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('should display data from service', async () => {
    mockedService.getForecastList.mockResolvedValue([{ id: 1, name: 'Product A' }])

    renderWithQuery(<ForecastList />) // wraps in QueryClientProvider, see below

    await waitFor(() => {
      expect(screen.getByText('Product A')).toBeInTheDocument()
    })
  })
})
```

### 3. TanStack Query (react-query) Wrapper

Any component or hook using `useQuery`/`useMutation` (including `use.[module].ts` hooks) must render inside a `QueryClientProvider`. Build a **fresh test `QueryClient` per test with retries disabled** so failures surface immediately and don't bleed across tests.

```typescript
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render } from '@testing-library/react'
import { renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'

function createTestQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, gcTime: 0 },
      mutations: { retry: false },
    },
  })
}

// For components
export function renderWithQuery(ui: ReactNode) {
  const client = createTestQueryClient()
  return render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>
  )
}

// For hooks (use.[module].ts)
export function createQueryWrapper() {
  const client = createTestQueryClient()
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
}

// Usage in a hook test:
// const { result } = renderHook(() => useForecasts(), { wrapper: createQueryWrapper() })
// await waitFor(() => expect(result.current.isSuccess).toBe(true))
```

### 4. Router Integration Setup (when routing must be real)

When you need real route matching/params/loaders, mount a memory router instead of mocking `@tanstack/react-router`. Combine with the QueryClient wrapper when the route also uses react-query.

```typescript
import {
  createRouter,
  createRootRoute,
  createRoute,
  createMemoryHistory,
  RouterProvider,
  Outlet,
} from '@tanstack/react-router'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'

async function renderWithRouter(Component: React.ComponentType, path = '/') {
  const rootRoute = createRootRoute({ component: Outlet })
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path,
    component: Component,
  })
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute]),
    history: createMemoryHistory({ initialEntries: [path] }),
  })
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })

  render(
    <QueryClientProvider client={client}>
      <RouterProvider router={router as any} />
    </QueryClientProvider>
  )
  // Router renders asynchronously — wait for first paint
  await screen.findByRole('main').catch(() => {})
}
```

> **Rule of thumb:** prefer **mocking** `@tanstack/react-router` for unit tests of a single component/hook (lighter, faster). Reserve the **memory-router integration setup** for tests that must verify navigation results, URL params parsing, or route loaders.

### 5. Jotai (Atomic State)
Jotai values can often be tested without mocking by wrapping the component in a `Provider`.
```typescript
import { Provider } from 'jotai'
import { myAtom } from './atoms'

render(
  <Provider initialValues={[[myAtom, 'test-value']]}>
    <MyComponent />
  </Provider>
)
```

## Mock Best Practices

### ✅ DO
1. **Use factory functions** for mock data (e.g., `createMockProduct()`).
2. **Reset mocks** in `beforeEach` via `vi.clearAllMocks()`.
3. **Mock high-level services**, not low-level apiFetch calls, to keep tests resilient to API changes.

### ❌ DON'T
1. **Don't mock base UI components**.
2. **Don't use `any`** in your mocks; use `Partial<T>` if you only need a subset of properties.
3. **Don't forget to await** async operations after triggering an action that calls a mocked service.
