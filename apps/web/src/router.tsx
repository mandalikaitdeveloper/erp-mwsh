import { createRouter as createTanStackRouter, Link } from '@tanstack/react-router'
import { setupRouterSsrQueryIntegration } from '@tanstack/react-router-ssr-query'
import { MakeQueryClient } from './lib/query'
import { routeTree } from './routeTree.gen'
import { jotaiStore } from './lib/store'
import { registerAuthBridge } from './features/auth/auth.bridge'
import { registerAuthCrossTab } from './features/auth/auth.cross-tab'
import { watchTrackingScope } from './features/purchase/tracking/tracking-scope'
import { watchIncomingScope } from './features/qc/incoming/incoming-scope'
import { watchSamplingStandardScope } from './features/qc/sampling-standard/sampling-standard-scope'
import type { QueryQCSamplingStandardDTO } from '@erp/shared/qc/sampling-standard/sampling-standard.schema'
import { DefaultRouteError } from './components/route-error'
import { RoutePending } from './components/route-pending'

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

  const router = createTanStackRouter({
    routeTree,
    context: { queryClient, store: jotaiStore },
    scrollRestoration: true,
    defaultPreload: 'intent',
    defaultPreloadStaleTime: 0,
    defaultNotFoundComponent: NotFound,
    defaultErrorComponent: DefaultRouteError,
    // #141: show a pending view after 300 ms and keep it at least 300 ms, so a slow loader never looks ignored.
    defaultPendingComponent: RoutePending,
    defaultPendingMs: 300,
    defaultPendingMinMs: 300,
  })

  setupRouterSsrQueryIntegration({ router, queryClient })

  // Browser only: the tracking cache of an identity leaves with it, also when the identity changes outside a tracking
  // screen. The server has no per-user store (one process, many requests), so nothing is watched there.
  if (typeof window !== 'undefined') watchTrackingScope(queryClient, jotaiStore)
  if (typeof window !== 'undefined') watchIncomingScope(queryClient, jotaiStore)
  if (typeof window !== 'undefined') watchSamplingStandardScope(queryClient, jotaiStore)
  // Browser only: a logout or a login of another account in another tab ends this tab's session (#387).
  registerAuthCrossTab(jotaiStore, queryClient)

  return router
}

declare module '@tanstack/react-router' {
  interface HistoryState {
    samplingStandardCreatedSlug?: string
    /** The list search of "Standar Sampling" when a version link was opened from it (QA Q11). */
    samplingStandardListSearch?: QueryQCSamplingStandardDTO
  }
  interface Register {
    router: ReturnType<typeof getRouter>
  }
}
