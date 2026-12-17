import Card from "@/components/ui/card";
import Link from "next/link";
export default function InvoicesPage() { return <section className="mx-auto max-w-4xl space-y-5"><h1 className="text-3xl font-extrabold">Invoices</h1><Card><h2 className="font-bold">Invoice management is unavailable</h2><p className="mt-2 text-sm text-bite-muted">An Admin invoice list endpoint is not available. Invoice details are only accessible to the owning UMKM account.</p><Link href="/admin/submissions" className="mt-4 inline-flex text-sm font-bold text-bite-tomato">Go to submissions →</Link></Card></section>; }
