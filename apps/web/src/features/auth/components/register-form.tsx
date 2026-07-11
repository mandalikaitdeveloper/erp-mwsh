import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { AlertCircle, Loader2, UserPlus } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { InputForm } from "@/components/ui/form/input";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { RequestRegisterSchema, type RequestRegisterDTO } from "../auth.schema";
import { useFormAuth } from "../use.auth";
import { handleApiFormError } from "@/lib/utils/error";

export function RegisterForm() {
  const [showPassword, setShowPassword] = useState(false);
  const { register } = useFormAuth();

  const form = useForm<RequestRegisterDTO>({
    resolver: zodResolver(RequestRegisterSchema),
    defaultValues: {
      email: "",
      password: "",
      first_name: "",
      last_name: "",
    },
  });

  const onSubmit = async (data: RequestRegisterDTO) => {
    try {
      await register.mutateAsync(data);
    } catch (error) {
      handleApiFormError(error, form.setError);
    }
  };

  const globalError = register.error && register.error.status !== 400 ? register.error.message : null;

  return (
    <Form methods={form} onSubmit={form.handleSubmit(onSubmit)}>
      <div className="space-y-5 text-left">
        {globalError && (
          <Alert variant="destructive" className="mb-6">
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Gagal Mendaftar</AlertTitle>
            <AlertDescription>{globalError}</AlertDescription>
          </Alert>
        )}

        <div className="grid grid-cols-2 gap-4">
          <InputForm
            control={form.control}
            name="first_name"
            label="First Name"
            placeholder="John"
            error={form.formState.errors.first_name}
            className="bg-background/50"
          />
          <InputForm
            control={form.control}
            name="last_name"
            label="Last Name"
            placeholder="Doe"
            error={form.formState.errors.last_name}
            className="bg-background/50"
          />
        </div>
        <InputForm
          control={form.control}
          name="email"
          label="Email Address"
          placeholder="user@mandalika.com"
          type="email"
          error={form.formState.errors.email}
          autoComplete="email"
          className="bg-background/50"
        />
        <InputForm
          control={form.control}
          name="password"
          label="Create Password"
          placeholder="••••••••"
          type={showPassword ? "text" : "password"}
          error={form.formState.errors.password}
          autoComplete="new-password"
          showVisibilityToggle
          isVisible={showPassword}
          onToggleVisibility={() => setShowPassword(!showPassword)}
          className="bg-background/50"
        />
      </div>

      <div className="mt-6 p-4 bg-primary/5 rounded-md border border-primary/10">
        <p className="text-[11px] text-muted-foreground leading-relaxed text-center">
          Dengan mendaftar, Anda menyetujui <span className="text-primary font-bold">Syarat & Ketentuan</span> serta <span className="text-primary font-bold">Kebijakan Privasi</span> Mandalika ERP.
        </p>
      </div>

      <Button
        type="submit"
        className="mt-8 w-full font-bold bg-primary hover:bg-primary/90 text-sidebar h-11 transition-all active:scale-[0.98]"
        disabled={register.isPending}
      >
        {register.isPending ? (
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
        ) : (
          <UserPlus className="mr-2 h-4 w-4" />
        )}
        Daftar Akun Baru
      </Button>
    </Form>
  );
}
