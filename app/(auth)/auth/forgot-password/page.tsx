import Link from "next/link";
import { KeyRound } from "lucide-react";
import Alert from "@/components/ui/alert";
import Card from "@/components/ui/card";

export default function ForgotPasswordPage() {
  return (
    <Card className="p-6 sm:p-8">
      <div className="flex size-11 items-center justify-center rounded-xl bg-bite-orange-soft text-bite-tomato">
        <KeyRound aria-hidden="true" size={20} />
      </div>
      <h1 className="mt-5 text-2xl font-bold tracking-tight text-foreground">
        Pemulihan password
      </h1>
      <p className="mt-2 text-sm leading-6 text-bite-muted">
        Pengiriman tautan reset belum tersedia karena backend belum memiliki
        endpoint pemulihan password. Tidak ada email yang dikirim dari halaman ini.
      </p>
      <Alert className="mt-5" variant="info">
        Kamu tetap dapat mencoba masuk kembali atau membuat akun baru.
      </Alert>
      <div className="mt-6 grid gap-3 sm:grid-cols-2">
        <Link
          className="inline-flex min-h-11 items-center justify-center rounded-xl bg-bite-tomato px-4 text-sm font-semibold text-white hover:bg-bite-tomato-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bite-tomato focus-visible:ring-offset-2"
          href="/auth/login"
        >
          Kembali masuk
        </Link>
        <Link
          className="inline-flex min-h-11 items-center justify-center rounded-xl border border-bite-border px-4 text-sm font-semibold text-bite-ink hover:bg-bite-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-bite-ink focus-visible:ring-offset-2"
          href="/auth/register"
        >
          Buat akun
        </Link>
      </div>
    </Card>
  );
}
