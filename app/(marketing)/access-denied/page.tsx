import Link from "next/link";
import { ShieldX } from "lucide-react";
import Card from "@/components/ui/card";

export default function AccessDeniedPage() {
  return (
    <main className="mx-auto flex min-h-svh max-w-xl items-center px-5 py-12">
      <Card className="w-full p-7 sm:p-9">
        <ShieldX aria-hidden="true" className="text-bite-tomato" size={30} />
        <h1 className="mt-5 text-2xl font-bold tracking-tight text-bite-ink">
          Admin access only
        </h1>
        <p className="mt-2 text-sm leading-6 text-bite-muted">
          Your account does not have access to the Bite N Byte admin workspace.
        </p>
        <Link
          className="mt-6 inline-flex min-h-11 items-center rounded-xl bg-bite-tomato px-4 text-sm font-semibold text-white hover:bg-bite-tomato-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bite-tomato focus-visible:ring-offset-2"
          href="/explore"
        >
          Back to Explore
        </Link>
      </Card>
    </main>
  );
}
