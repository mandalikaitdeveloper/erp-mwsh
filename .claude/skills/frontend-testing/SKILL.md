---
name: frontend-testing
description: Use when writing or fixing frontend tests in ERP Mandalika using Vitest + React Testing Library — components, hooks, or utilities. Stack: TanStack Start (TanStack Router + TanStack Query + Vite + Bun), jsdom environment.
---

# Frontend Testing

Test stack: **Vitest + React Testing Library + jsdom**. Feature code in `src/features/[module]/`. Alias `@/*` → `./src/*`.

## Commands

```bash
bun run test                          # all tests (vitest run)
bunx vitest run path/to/file.test.tsx # single file
```

## File Placement

- `[filename].test.tsx` / `[filename].test.ts`
- Place in sibling `__tests__/` directory next to the file under test
- Shared test utils (custom render with providers) live alongside consumers — no global `tests/` folder

## Test Template

```typescript
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { MyComponent } from '@/features/[module]/components/my-component'

const navigate = vi.fn()
vi.mock('@tanstack/react-router', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@tanstack/react-router')>()
    return { ...actual, useNavigate: () => navigate, useParams: () => ({ id: 'test-id' }), useSearch: () => ({}) }
})

// Components using TanStack Query must render inside QueryClientProvider (retry: false)

describe('MyComponent', () => {
    beforeEach(() => vi.clearAllMocks())

    it('renders correctly', () => {
        render(<MyComponent title="Test" />)
        expect(screen.getByText('Test')).toBeInTheDocument()
    })

    it('handles user interaction', async () => {
        const onClick = vi.fn()
        render(<MyComponent onClick={onClick} />)
        fireEvent.click(screen.getByRole('button'))
        expect(onClick).toHaveBeenCalledTimes(1)
    })
})
```

## Best Practices

- **Test behavior, not implementation** — query by role/label/text, not internal state.
- **Semantic queries first:** `getByRole`, `getByLabelText`, `getByPlaceholderText`.
- **Mock only external systems:** TanStack Router, API services. Don't mock sub-components unless they're extremely slow or complex.
- **Cover edge cases:** loading, error, empty states.
- Use regex for flexible text matching: `getByText(/loading/i)`.

## Cross-References

- `frontend-dev-flow` — orchestrator, commit checklist includes tests
- `frontend-query-hooks` — hooks under test need `QueryClientProvider` wrapper
