import Card from "@/components/ui/card";

export default function AdminPlaceholder({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <section className="mx-auto max-w-5xl space-y-6">
      <div>
        <p className="text-sm font-semibold text-bite-tomato">Admin · Sprint 1</p>
        <h1 className="mt-1 text-3xl font-extrabold tracking-[-0.04em] text-bite-ink">
          {title}
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-6 text-bite-muted">
          {description}
        </p>
      </div>
      <Card className="border-dashed p-6 sm:p-8">
        <p className="text-sm font-semibold text-bite-ink">Not available yet</p>
        <p className="mt-2 max-w-xl text-sm leading-6 text-bite-muted">
          This page provides admin navigation and access. API and workflows
          Management for this section is not included in Sprint 1.
        </p>
      </Card>
    </section>
  );
}
