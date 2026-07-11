import { createFileRoute, redirect } from "@tanstack/react-router";
import { resolveAuthToken } from "@/features/auth/auth.guard";
import { RegisterPage } from "@/features/auth/components";

export const Route = createFileRoute("/(auth)/register")({
  ssr: false, // redirect-away-if-(auth)ed butuh cek token client-side (refresh dari cookie di browser)
  beforeLoad: async ({ context }) => {
    // Sudah login (token in-memory ATAU cookie refresh valid di SSR) → ke Dashboard.
    const token = await resolveAuthToken(context.store);
    if (token) throw redirect({ to: "/" });
  },
  component: RegisterPage,
});
