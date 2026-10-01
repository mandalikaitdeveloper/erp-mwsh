import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Form } from "@/components/ui/form/main";
import { handleApiFormError } from "@/lib/utils/error";
import { FGBuilderFormSchema, type FGBuilderFormValues } from "../builder.schema";
import { useFormFGBuilder, visibleSteps, type BuilderStep } from "../use.fg-builder";
import { StepProduct } from "./step-product";
import { StepRecipe } from "./step-recipe";
import { StepMaterials } from "./step-materials";
import { StepReview } from "./step-review";

const STEP_LABELS: Record<BuilderStep, string> = {
  product: "Produk",
  recipe: "Resep",
  materials: "Bahan Baku",
  review: "Review",
};

export function FGBuilderShell() {
  const [currentStepIndex, setCurrentStepIndex] = useState(0);

  const form = useForm<FGBuilderFormValues>({
    resolver: zodResolver(FGBuilderFormSchema),
    defaultValues: {
      has_recipe: false,
      create_paired_rm: false,
      recipe: { items: [] },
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
    has_recipe: watchHasRecipe ?? false,
    create_paired_rm: watchCreatePairedRM ?? false,
    items: watchItems.map(item => ({ mode: item.mode as "EXISTING" | "NEW" })),
  });

  // Ensure index is valid when steps change dynamically
  const safeStepIndex = Math.min(currentStepIndex, steps.length - 1);
  const currentStep = steps[safeStepIndex];

  const handleNext = async () => {
    let fieldsToValidate: string[] = [];
    if (currentStep === "product") {
      fieldsToValidate = [
        "fg.code", "fg.name", "fg.size", "fg.gender", "fg.category",
        "fg.unit", "fg.status", "fg.description", "fg.is_others",
        "fg.z_value", "fg.lead_time", "fg.distribution_percentage", "fg.safety_percentage"
      ];
    } else if (currentStep === "recipe") {
      fieldsToValidate = ["recipe.items", "paired_rm_quantity"];
    } else if (currentStep === "materials") {
      fieldsToValidate = ["paired_rm_suppliers"];
      watchItems.forEach((_, index) => {
        fieldsToValidate.push(`recipe.items.${index}.rm.suppliers`);
      });
    }

    const isValid = await form.trigger(fieldsToValidate as Parameters<typeof form.trigger>[0]);
    if (isValid && safeStepIndex < steps.length - 1) {
      setCurrentStepIndex(safeStepIndex + 1);
    }
  };

  const handleBack = () => {
    if (safeStepIndex > 0) {
      setCurrentStepIndex(safeStepIndex - 1);
    }
  };

  const onSubmit = async (data: FGBuilderFormValues) => {
    try {
      await create.mutateAsync(data);
    } catch (error) {
      handleApiFormError(error, form.setError);
      setTimeout(() => {
        const errs = form.formState.errors;
        if (errs.fg) setCurrentStepIndex(steps.indexOf("product"));
        else if (errs.recipe || errs.paired_rm_quantity) setCurrentStepIndex(steps.indexOf("recipe"));
        else if (errs.paired_rm_suppliers) setCurrentStepIndex(steps.indexOf("materials"));
      }, 0);
    }
  };

  return (
    <div className="flex flex-col gap-6 w-full max-w-4xl mx-auto py-6">
      <div className="flex flex-col gap-2">
        <h1 className="text-2xl font-bold tracking-tight">Buat Produk Lengkap</h1>
        <p className="text-sm text-muted-foreground">Buat Finished Good beserta Raw Material pasangan, resep, dan supplier dalam satu aksi.</p>
      </div>

      <div className="flex items-center gap-2 mb-6">
        {steps.map((step, index) => (
          <div key={step} className="flex items-center gap-2">
            <div
              className={`flex items-center justify-center w-8 h-8 rounded-full border-2 text-sm font-semibold
                ${index === safeStepIndex ? "border-primary bg-primary text-primary-foreground" : 
                  index < safeStepIndex ? "border-primary text-primary" : "border-muted text-muted-foreground"}`}
            >
              {index + 1}
            </div>
            <span className={`text-sm font-medium ${index === safeStepIndex ? "text-foreground" : "text-muted-foreground"}`}>
              {STEP_LABELS[step]}
            </span>
            {index < steps.length - 1 && <div className="w-8 h-[2px] bg-border" />}
          </div>
        ))}
      </div>

      <Form methods={form} onSubmit={form.handleSubmit(onSubmit)}>
        {currentStep === "product" && <StepProduct />}
        {currentStep === "recipe" && <StepRecipe />}
        {currentStep === "materials" && <StepMaterials />}
        {currentStep === "review" && <StepReview />}

        <div className="flex justify-between mt-8 pt-6 border-t border-border">
          <Button
            type="button"
            variant="outline"
            onClick={handleBack}
            disabled={safeStepIndex === 0 || create.isPending}
          >
            Kembali
          </Button>

          {safeStepIndex < steps.length - 1 ? (
            <Button type="button" onClick={handleNext}>Selanjutnya</Button>
          ) : (
            <Button type="submit" disabled={create.isPending}>
              {create.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Simpan Produk
            </Button>
          )}
        </div>
      </Form>
    </div>
  );
}
