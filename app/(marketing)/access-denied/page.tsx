import Link from "next/link";
import { ShieldX } from "lucide-react";
import Card from "@/components/ui/card";

export default function AccessDeniedPage() {
  return (
    <main className="mx-auto flex min-h-svh max-w-xl items-center px-5 py-12">
      <Card className="w-full p-7 sm:p-9">
        <ShieldX aria-hidden="true" className="text-bite-tomato" size={30} />
        <h1 className="mt-5 text-2xl font-bold tracking-tight text-bite-ink">
          Halaman ini khusus admin
        </h1>
        <p className="mt-2 text-sm leading-6 text-bite-muted">
          Akunmu tidak memiliki akses ke ruang pengelolaan Bite N Byte.
        </p>
        <Link
          className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-bite-tomato px-4 text-sm font-semibold text-white hover:bg-bite-tomato-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bite-tomato focus-visible:ring-offset-2"
          href="/explore"
        >
          Kembali ke Explore
        </Link>
      </Card>
    </main>
  );
}
