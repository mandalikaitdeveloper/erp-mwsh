
Default to using Bun instead of Node.js.

- Use `bun <file>` instead of `node <file>` or `ts-node <file>`
- Use `bun test` instead of `jest` or `vitest`
- Use `bun build <file.html|file.ts|file.css>` instead of `webpack` or `esbuild`
- Use `bun install` instead of `npm install` or `yarn install` or `pnpm install`
- Use `bun run <script>` instead of `npm run <script>` or `yarn run <script>` or `pnpm run <script>`
- Use `bunx <package> <command>` instead of `npx <package> <command>`
- Bun automatically loads .env, so don't use dotenv.

## APIs

- `Bun.serve()` supports WebSockets, HTTPS, and routes. Don't use `express`.
- Postgres access goes through **Prisma 7** with `@prisma/adapter-pg` (`pg`). Do not swap this for `Bun.sql`.
- Redis / queues use **ioredis + BullMQ** in `apps/api`. Do not swap this for `Bun.redis`.
- `WebSocket` is built-in. Don't use `ws`.
- Prefer `Bun.file` over `node:fs`'s readFile/writeFile
- Bun.$`ls` instead of execa.

## Testing

Use `bun test` to run tests.

```ts#index.test.ts
import { test, expect } from "bun:test";

test("hello world", () => {
  expect(1).toBe(1);
});
```

## Frontend

The frontend (`apps/web`) uses **Vite 8 + TanStack Start + React 19**. Do not replace Vite with Bun HTML imports.

Server:

```ts#index.ts
import index from "./index.html"

Bun.serve({
  routes: {
    "/": index,
    "/api/users/:id": {
      GET: (req) => {
        return new Response(JSON.stringify({ id: req.params.id }));
      },
    },
  },
  // optional websocket support
  websocket: {
    open: (ws) => {
      ws.send("Hello, world!");
    },
    message: (ws, message) => {
      ws.send(message);
    },
    close: (ws) => {
      // handle close
    }
  },
  development: {
    hmr: true,
    console: true,
  }
})
```

HTML files can import .tsx, .jsx or .js files directly and Bun's bundler will transpile & bundle automatically. `<link>` tags can point to stylesheets and Bun's CSS bundler will bundle.

```html#index.html
<html>
  <body>
    <h1>Hello, world!</h1>
    <script type="module" src="./frontend.tsx"></script>
  </body>
</html>
```

With the following `frontend.tsx`:

```tsx#frontend.tsx
import React from "react";
import { createRoot } from "react-dom/client";

// import .css files directly and it works
import './index.css';

const root = createRoot(document.body);

export default function Frontend() {
  return <h1>Hello, world!</h1>;
}

root.render(<Frontend />);
```

Then, run index.ts

```sh
bun --hot ./index.ts
```

For more information, read the Bun API docs in `node_modules/bun-types/docs/**.mdx`.

## Git Workflow — Feature Branch First

Before ANY brainstorming, spec, plan, or coding session, you MUST invoke
the `start-feature` skill. It checks that a `feature/*`, `bugfix/*`, or
`hotfix/*` branch is active and creates one if not.

**No exceptions.** Design commits on `dev`/`main`/`staging` bypass the PR
workflow. Branch first, then brainstorm.

## Backend SOP — design-time enforcement (`apps/api/src/modules/**`)

When brainstorming, or writing a spec/plan, for backend work under
`apps/api/src/modules/**`, you MUST:

1. Load `docs/conventions/sop-design-rules.md` and apply it.
2. Apply the relevant `backend-*` skills (`backend-dev-flow`, `backend-schema-dto`,
   `backend-service`, `backend-controller-routes`, `backend-database`,
   `backend-type-safety`, `backend-testing`, and `backend-import-pipeline` /
   `backend-export-csv` when relevant).
3. Include a **SOP Compliance** section (table mapping each applicable rule → how
   the design satisfies it; `N/A` + reason otherwise) in the spec, and carry the
   gate rules into the plan's **Global Constraints**.
4. Do NOT finalize a backend spec or plan until that section is complete (every
   row filled).

Frontend (`apps/web/`) and non-`api/` work are exempt.
