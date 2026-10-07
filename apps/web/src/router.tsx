import { createRouter as createTanStackRouter, Link } from '@tanstack/react-router'
import { setupRouterSsrQueryIntegration } from '@tanstack/react-router-ssr-query'
import { MakeQueryClient } from './lib/query'
import { routeTree } from './routeTree.gen'
import { jotaiStore } from './lib/store'
import { bindHistorySession } from './features/forecast/history/history-session'
import { registerAuthBridge } from './features/auth/auth.bridge'
import { RouteError } from './components/route-error'

function NotFound() {
  return (
    <div className="flex min-h-[60vh] w-full flex-col items-center justify-center gap-3 text-center">
      <span className="font-mono text-5xl font-bold text-primary">404</span>
      <h1 className="text-xl font-bold tracking-tight text-foreground">Halaman tidak ditemukan</h1>
      <p className="max-w-sm text-sm text-muted-foreground">
        Halaman yang Anda cari tidak tersedia atau telah dipindahkan.
      </p>
      <Link
        to="/"
        className="mt-2 rounded-md bg-primary px-4 py-2 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90"
      >
        Kembali ke Dashboard
      </Link>
    </div>
  )
}

export function getRouter() {
  const queryClient = MakeQueryClient()
  registerAuthBridge()
  if (typeof window !== 'undefined') bindHistorySession(queryClient, jotaiStore)

  const router = createTanStackRouter({
    routeTree,
    context: { queryClient, store: jotaiStore },
    scrollRestoration: true,
    defaultPreload: 'intent',
    defaultPreloadStaleTime: 0,
    defaultNotFoundComponent: NotFound,
    defaultErrorComponent: ({ error, reset }) => <RouteError error={error} reset={reset} />,
  })

  setupRouterSsrQueryIntegration({ router, queryClient })

  return router
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
