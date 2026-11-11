import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useSetAtom } from "jotai";
import { errorAtom } from "@/shared/store";
import { ApiClientError } from "@/lib/api";
import { fgBuilderResolver, stepForError, toFGBuilderRequest } from "../builder.utils";
import { useForm, type FieldPath } from "react-hook-form";
import { ArrowLeft, Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { handleApiFormError } from "@/lib/utils/error";
import type { FGBuilderFormValues } from "../builder.schema";
import { useFormFGBuilder, visibleSteps, type BuilderStep } from "../use.fg-builder";
import { StepProduct } from "./step-product";
import { StepRecipe } from "./step-recipe";
import { StepMaterials } from "./step-materials";
import { usePermissions } from "@/features/auth/use.permissions";
import { PERMISSIONS } from "@/shared/permissions";
import { StepForecast } from "./step-forecast";
import { StepReview } from "./step-review";
import { withFGForecastAccess, withRMForecastAccess } from "../../../forecast-parameter-payload";

const STEP_LABELS: Record<BuilderStep, string> = {
  product: "Produk",
  recipe: "Resep",
  materials: "Bahan Baku",
  forecast: "Forecast",
  review: "Review",
};

const STEP_DESCRIPTIONS: Record<BuilderStep, string> = {
  product: "Identitas dan perencanaan",
  recipe: "Komposisi dan kuantitas",
  materials: "Supplier bahan baru",
  forecast: "Grup dan peran produk",
  review: "Periksa sebelum menyimpan",
};

export function FGBuilderShell() {
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const navigate = useNavigate();
  const { hasAll } = usePermissions();
  const canForecast = hasAll([PERMISSIONS.forecast.read, PERMISSIONS.forecast.settingsManage]);
  const setError = useSetAtom(errorAtom);

  const form = useForm<FGBuilderFormValues>({
    resolver: fgBuilderResolver,
    defaultValues: {
      has_recipe: false,
      create_paired_rm: false,
      recipe: null,
      fg: {
        code: "",
        name: "",
        gender: "UNISEX",
        status: "ACTIVE",
        category: "",
        unit: "",
        description: "",
        is_others: false,
        z_value: 1.65,
        lead_time: 30,
        distribution_percentage: 0,
        safety_percentage: 0,
      },
    },
  });

  const { create } = useFormFGBuilder();

  const watchHasRecipe = form.watch("has_recipe");
  const watchCreatePairedRM = form.watch("create_paired_rm");
  const watchItems = form.watch("recipe.items") || [];

  const steps = visibleSteps({
    can_forecast: canForecast,
    has_recipe: watchHasRecipe ?? false,
    create_paired_rm: watchCreatePairedRM ?? false,
    items: watchItems,
  });

  // Ensure index is valid when steps change dynamically
  const safeStepIndex = Math.min(currentStepIndex, steps.length - 1);
  const currentStep = steps[safeStepIndex];

  const handleNext = async () => {
    let fieldsToValidate: FieldPath<FGBuilderFormValues>[] = [];
    if (currentStep === "product") {
      fieldsToValidate = [
        "fg.code", "fg.name", "fg.size", "fg.gender", "fg.category",
        "fg.unit", "fg.status", "fg.description", "fg.is_others",
        "fg.z_value", "fg.lead_time", "fg.distribution_percentage", "fg.safety_percentage"
      ];
    } else if (currentStep === "forecast") {
      fieldsToValidate = ["fg.forecast_group"];
    } else if (currentStep === "recipe") {
      fieldsToValidate = ["recipe.items", "paired_rm_quantity"];
    } else if (currentStep === "materials") {
      fieldsToValidate = ["paired_rm_suppliers"];
      watchItems.forEach((item, index) => {
        if (item.mode === "NEW") fieldsToValidate.push(`recipe.items.${index}.rm.suppliers`);
      });
    }

    const isValid = await form.trigger(fieldsToValidate);
    if (isValid && safeStepIndex < steps.length - 1) {
      setCurrentStepIndex(safeStepIndex + 1);
    }
  };

  const handleBack = () => {
    if (safeStepIndex > 0) {
      setCurrentStepIndex(safeStepIndex - 1);
    }
  };

  const jumpToError = (path: string) => {
    const stepIndex = steps.indexOf(stepForError(path));
    setCurrentStepIndex(stepIndex >= 0 ? stepIndex : 0);
  };

  const onSubmit = async (values: FGBuilderFormValues) => {
    const converted = toFGBuilderRequest(values);
    if (!converted.ok) {
      converted.issues.forEach((issue) => form.setError(issue.path as FieldPath<FGBuilderFormValues>, { type: "required", message: issue.message }));
      jumpToError(converted.issues[0].path);
      return;
    }
    const data = converted.body;
    try {
      await create.mutateAsync({
        ...data,
        fg: withFGForecastAccess(data.fg, hasAll([PERMISSIONS.inventory.fgWrite, PERMISSIONS.inventory.fgForecastWrite])),
        recipe: data.recipe ? {
          ...data.recipe,
          items: data.recipe.items.map(item => item.mode === "NEW" ? {
            ...item,
            rm: withRMForecastAccess(item.rm, hasAll([PERMISSIONS.inventory.rmWrite, PERMISSIONS.inventory.rmForecastWrite])),
          } : item),
        } : data.recipe,
      });
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 409 && data.fg.forecast_group) {
        form.setError("fg.forecast_group.version", { message: error.message });
        jumpToError("fg.forecast_group.version");
        return;
      }
      let firstPath: string | undefined;
      const handled = handleApiFormError<FGBuilderFormValues>(error, (path, fieldError) => {
        firstPath ??= path;
        form.setError(path, fieldError);
      });
      if (firstPath) jumpToError(firstPath);
      if (!handled) setError({ message: error instanceof ApiClientError ? error.message : "Gagal menyimpan produk" });
      return;
    }
    await navigate({ to: "/inventory/fg" });
  };

  return (
    <div className="flex w-full min-w-0 flex-col gap-5 pb-24">
      <div className="flex flex-col items-start gap-2">
        <Button asChild variant="outline" size="sm">
          <Link to="/inventory/fg"><ArrowLeft className="size-4" />Kembali ke daftar</Link>
        </Button>
        <h1 className="text-2xl font-bold tracking-tight">Buat Produk Lengkap</h1>
        <p className="text-sm text-muted-foreground">Buat Finished Good beserta Raw Material pasangan, resep, dan supplier dalam satu aksi.</p>
      </div>

      <ol aria-label="Langkah pembuatan produk" className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {steps.map((step, index) => (
          <li key={step} aria-current={index === safeStepIndex ? "step" : undefined}
            className={`flex min-w-0 items-center gap-3 rounded-md border p-3 ${index === safeStepIndex ? "border-primary bg-primary/5" : "border-border bg-card"}`}>
            <div
              className={`flex size-8 shrink-0 items-center justify-center rounded-md border text-sm font-bold
                ${index === safeStepIndex ? "border-primary bg-primary text-primary-foreground" : 
                  index < safeStepIndex ? "border-success/25 bg-success/10 text-success" : "border-border bg-muted text-muted-foreground"}`}
            >
              {index < safeStepIndex ? <Check aria-label="Selesai" className="size-4" /> : index + 1}
            </div>
            <div className="min-w-0">
              <span className="text-sm font-bold text-foreground">{STEP_LABELS[step]}</span>
              <p className="text-xs text-muted-foreground">{STEP_DESCRIPTIONS[step]}</p>
            </div>
          </li>
        ))}
      </ol>

      <Form methods={form} className="flex w-full min-w-0 flex-col gap-5" onSubmit={form.handleSubmit(onSubmit, (errors) => {
        if (errors.fg?.forecast_group) jumpToError("fg.forecast_group");
        else if (errors.fg || errors.create_paired_rm) jumpToError("fg");
        else if (errors.paired_rm_suppliers) jumpToError("paired_rm_suppliers");
        else jumpToError("recipe");
      })}>
        {currentStep === "product" && <StepProduct />}
        {currentStep === "recipe" && <StepRecipe />}
        {currentStep === "materials" && <StepMaterials />}
        {currentStep === "forecast" && <StepForecast />}
        {currentStep === "review" && <StepReview />}

        <div role="group" aria-label="Navigasi form produk" className="fixed inset-x-0 bottom-0 z-20 grid min-w-0 grid-cols-2 gap-3 border-t border-border bg-background p-4 pb-[max(1rem,env(safe-area-inset-bottom))] sm:flex sm:justify-between md:px-6 lg:left-[var(--application-sidebar-width,0px)]">
          <Button
            type="button"
            variant="outline"
            onClick={handleBack}
            disabled={safeStepIndex === 0 || create.isPending}
            className="min-w-0 w-full sm:w-auto"
          >
            Kembali
          </Button>

          {safeStepIndex < steps.length - 1 ? (
            <Button type="button" className="min-w-0 w-full sm:w-auto" onClick={(event) => {
              // Next can become Submit during this click; cancel its native default first.
              event.preventDefault();
              void handleNext();
            }}>Selanjutnya</Button>
          ) : (
            <Button type="submit" disabled={create.isPending} className="min-w-0 w-full bg-success text-success-foreground hover:bg-success/90 sm:w-auto">
              {create.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Simpan Produk
            </Button>
          )}
        </div>
      </Form>
    </div>
  );
}
