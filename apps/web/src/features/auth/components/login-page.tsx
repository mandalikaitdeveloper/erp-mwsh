import { Link, useSearch } from "@tanstack/react-router";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { LoginForm } from "./login-form";

export function LoginPage() {
  const { next, notice } = useSearch({ from: "/(auth)/login" });

  return (
    <div className="flex min-h-screen w-full items-center justify-center px-4 py-12 relative overflow-hidden">
      {/* Background Decorative Element */}
      <div className="absolute top-0 left-0 w-full h-1 bg-linear-to-r from-primary/0 via-primary/50 to-primary/0" />
      
      <div className="w-full max-w-[420px] space-y-8 relative z-10">
        <div className="flex flex-col items-center space-y-2 text-center">
          <Link to="/" className="group flex flex-col items-center gap-1 transition-transform hover:scale-[1.02]">
            <span className="font-mono text-[10px] font-black uppercase tracking-[0.4em] text-primary/60">
              Premium ERP System
            </span>
            <h1 className="text-4xl font-black tracking-tighter bg-linear-to-r from-primary to-primary/60 bg-clip-text text-transparent">
              MANDALIKA
            </h1>
          </Link>
          <div className="h-0.5 w-12 bg-primary/20 rounded-full mt-2" />
        </div>

        {notice === "inactive" && (
          <div className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-center text-[13px] font-medium text-amber-800">
            Akun Anda belum aktif atau telah dinonaktifkan. Silakan hubungi
            administrator untuk mengaktifkan akun Anda.
          </div>
        )}

        <Card className="rounded-md border border-border/60 bg-card/80 backdrop-blur-sm shadow-none">
          <CardHeader className="space-y-1 pt-8 pb-6 text-center">
            <CardTitle className="text-2xl font-bold tracking-tight text-foreground">
              Selamat Datang
            </CardTitle>
            <CardDescription className="text-xs font-medium text-muted-foreground/80">
              Silakan masuk untuk mengelola operasional bisnis Anda
            </CardDescription>
          </CardHeader>
          <CardContent className="pb-8">
            <LoginForm next={next} />
          </CardContent>
        </Card>

        <div className="flex flex-col items-center space-y-4">
          <div className="text-center text-[13px] text-muted-foreground">
            Belum memiliki akun?{" "}
            <Link
              to="/register"
              className="font-bold text-primary underline-offset-4 hover:underline transition-colors"
            >
              Daftar Sekarang
            </Link>
          </div>
          
          <p className="text-[10px] text-muted-foreground/40 font-medium uppercase tracking-widest">
            © 2026 Mandalika Gold ERP &middot; v1.0.0
          </p>
        </div>
      </div>
    </div>
  );
}
