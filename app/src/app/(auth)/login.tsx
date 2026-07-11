// app/src/app/((auth))/login.tsx
import { createFileRoute, redirect } from "@tanstack/react-router";
import { z } from "zod";
import { resolveAuthToken } from "@/features/auth/auth.guard";
import { LoginPage } from "@/features/auth/components";

// `next` di-set oleh guard (_application)/route.tsx; dikonsumsi LoginForm untuk redirect balik.
const LoginSearchSchema = z.object({
  // Tujuan redirect setelah login (open-redirect guard di LoginForm, lihat §10.9).
  next: z.string().optional(),
  // Alasan redirect paksa (mis. "inactive" dari requireActive 403) → banner di LoginPage.
  notice: z.enum(["inactive"]).optional(),
});

export const Route = createFileRoute("/(auth)/login")({
  ssr: false, // redirect-away-if-(auth)ed butuh cek token client-side (refresh dari cookie di browser)
  validateSearch: LoginSearchSchema,
  beforeLoad: async ({ context, search }) => {
    // Datang karena sesi non-aktif (account di-suspend mid-sesi): JANGAN bounce ke "/".
    // BE `refresh` TIDAK cek status → resolveAuthToken tetap dapat token → tanpa guard ini
    // terjadi loop redirect /login ↔ / (me 401 vs refresh 200). Tampilkan banner saja.
    if (search.notice === "inactive") return;
    // Sudah login (token in-memory ATAU cookie refresh valid di SSR) → ke Dashboard.
    const token = await resolveAuthToken(context.store);
    if (token) throw redirect({ to: "/" });
  },
  component: LoginPage,
});
