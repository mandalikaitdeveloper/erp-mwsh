import { createFileRoute, Outlet, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { Sidebar } from "@/components/layout/sidebar";
import { Topbar } from "@/components/layout/topbar";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { authQueries } from "@/features/auth/auth.queries";
import { resolveAuthToken } from "@/features/auth/auth.guard";
import { clearSessionAtom, currentUserAtom } from "@/features/auth/auth.store";
import * as authService from "@/features/auth/auth.service";
import { ApiClientError } from "@/lib/api";

/**
 * Account jadi non-ACTIVE/terhapus saat sesi berjalan → BE `/api/auth/me`
 * (auth.service.me) lempar 401 "Invalid credentials", `/api/app/*` (requireActive)
 * lempar 403 "Account is not active". Keduanya = sesi tak lagi valid.
 */
function isInactiveSessionError(err: unknown): boolean {
  return (
    err instanceof ApiClientError &&
    ((err.status === 401 && err.message === "Invalid credentials") ||
      (err.status === 403 && err.message === "Account is not active"))
  );
}

export const Route = createFileRoute("/(application)")({
  // Shell terproteksi: gate + bootstrap token (refresh dari cookie) jalan di CLIENT saat hydration.
  // SSR di-skip karena cookie REFRESH-TOKEN (path /api/auth) tak ikut di request halaman → refresh server pasti gagal.
  ssr: false,
  beforeLoad: async ({ context, location }) => {
    // Token dari store, atau bootstrap sekali dari cookie refresh (SSR/reload).
    let token: string | null;
    try {
      token = await resolveAuthToken(context.store);
    } catch (err) {
      // Refresh di-rate-limit (429), bukan sesi invalid — jangan bilang "not
      // authenticated", tampilkan notice yang jelas biar tidak terasa logout misterius.
      if (err instanceof ApiClientError && err.status === 429) {
        throw redirect({ to: "/login", search: { notice: "rate_limited" } });
      }
      throw err;
    }
    if (!token) {
      // location.href = pathname + search string (relatif); location.search adalah objek ter-parse.
      throw redirect({ to: "/login", search: { next: location.href } });
    }

    // Prefetch /me supaya komponen yang panggil useAuth langsung dapat data.
    // Bila gagal (mis. account dinonaktifkan mid-sesi) → clear sesi + ke /login.
    try {
      const me = await context.queryClient.ensureQueryData(authQueries.me(token));
      // Hydrate the auth store from /me on bootstrap. Without this, currentUserAtom
      // is only ever set at login, so on a reload/direct-URL entry it stays null —
      // collapsing permissionsAtom/isSuperAdminAtom and hiding every permission-gated
      // surface (sidebar items, <Can>, route guards) from authorized users.
      context.store.set(currentUserAtom, me.account);
    } catch (err) {
      context.store.set(clearSessionAtom);
      if (isInactiveSessionError(err)) {
        // Revoke the refresh cookie server-side — BE `refresh` doesn't check status,
        // so without this the still-valid cookie re-auths and bounces back here.
        void authService.logout().catch(() => {});
        throw redirect({ to: "/login", search: { notice: "inactive" } });
      }
      throw redirect({ to: "/login", search: { next: location.href } });
    }
  },
  component: AppLayout,
});

function AppLayout() {
    const [mobileOpen, setMobileOpen] = useState(false);

    return (
        <div className="flex h-screen w-full overflow-hidden bg-background">
            {/* Desktop sidebar — fixed column */}
            <aside className="hidden w-64 shrink-0 lg:block">
                <Sidebar />
            </aside>

            {/* Mobile sidebar — slide-over drawer */}
            <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
                <SheetContent
                    side="left"
                    aria-describedby={undefined}
                    className="w-72 border-0 bg-sidebar p-0"
                >
                    <SheetTitle className="sr-only">Navigasi</SheetTitle>
                    <Sidebar onNavigate={() => setMobileOpen(false)} />
                </SheetContent>
            </Sheet>

            <div className="flex min-w-0 flex-1 flex-col">
                <Topbar onMenuClick={() => setMobileOpen(true)} />
                {/* Full-width main — no max-width container; pages own their layout */}
                <main className="flex-1 overflow-auto p-4 md:p-6">
                    <Outlet />
                </main>
            </div>
        </div>
    );
}
