import { Stepper } from "@/components/ui/stepper";

const steps = ["1. Unggah", "2. Pratinjau", "3. Jalankan", "4. Hasil"]
  .map((label) => ({ id: label, label }));

export function ImportSteps({ current = 1 }: { current?: number }) {
  return <Stepper steps={steps} current={current - 1} aria-label="Langkah import" />;
}
