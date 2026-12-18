import Link from "next/link";
import {
  Activity,
  ClipboardList,
  FileSpreadsheet,
  Store,
  Tags,
  Utensils,
} from "lucide-react";
import Card from "@/components/ui/card";

const links = [
  {
    href: "/admin/restaurants",
    label: "Restaurants",
    description: "Manage restaurant profile, status, and cover image.",
    icon: Store,
  },
  {
    href: "/admin/menus",
    label: "Menu",
    description: "Manage products, categories, and menu images.",
    icon: Utensils,
  },
  {
    href: "/admin/categories",
    label: "Categories",
    description: "Manage catalog category names and status.",
    icon: Tags,
  },
  {
    href: "/admin/variants",
    label: "Variants",
    description: "Manage variant groups and options for products.",
    icon: ClipboardList,
  },
  {
    href: "/admin/catalog/import",
    label: "Catalog import",
    description: "Preview and import catalog data from CSV or XLSX.",
    icon: FileSpreadsheet,
  },
  {
    href: "/admin/catalog/operations",
    label: "Catalog operations",
    description: "Review sync status, price overrides, and availability.",
    icon: Activity,
  },
];

export default function AdminCatalogPage() {
  return (
    <section className="space-y-6">
      <h1 className="text-3xl font-extrabold tracking-tight text-bite-ink">
        Catalog
      </h1>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {links.map(({ href, label, description, icon: Icon }) => (
          <Link key={href} href={href}>
            <Card className="h-full transition hover:border-bite-tomato">
              <span className="flex size-10 items-center justify-center rounded-xl bg-bite-orange-soft text-bite-tomato">
                <Icon size={20} />
              </span>
              <h2 className="mt-4 font-bold text-bite-ink">{label}</h2>
              <p className="mt-2 text-sm leading-6 text-bite-muted">
                {description}
              </p>
            </Card>
          </Link>
        ))}
      </div>
    </section>
  );
}
