import { usePageTitle } from "@/components/providers/page-title";

const CREATE_TITLE = "Tambah Produk Finish Good";
const EDIT_TITLE = "Edit Produk Finish Good";

// Shell only. The steps (Identitas, Detail, Review) come in plan 1a T5.
export function FgBuilderPage({ id }: { id: string | undefined }) {
  const title = id ? EDIT_TITLE : CREATE_TITLE;
  usePageTitle(title);
  return (
    <section>
      <h1 className="text-xl font-semibold">{title}</h1>
    </section>
  );
}
