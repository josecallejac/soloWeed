import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { authenticateUser, LOGIN_GENERIC_ERROR } from "@/lib/login";
import { resolveClientIp } from "@/lib/login-client-ip";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Ingreso interno",
  robots: { index: false, follow: false },
};

type LoginPageProps = {
  searchParams?: Promise<{ error?: string }>;
};

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const user = await getCurrentUser();
  const params = (await searchParams) ?? {};

  if (user?.role === "ADMIN") {
    redirect("/interno/reportes");
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f6f6f3] px-5 py-10 text-[#09090b] dark:bg-[#050507] dark:text-[#fafafa]" id="main-content">
      <section className="w-full max-w-md rounded-2xl border border-black/10 bg-[#09090d] p-7 text-white shadow-xl dark:border-white/10 dark:bg-[#0c0c10] sm:p-8">
        <div className="flex items-center justify-between gap-3">
          <Link className="inline-flex items-center gap-2 font-mono text-xs font-bold uppercase tracking-[0.2em] text-[#86B874] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#74A662]" href="/">
            <span aria-hidden="true" className="size-2 rounded-full bg-[#74A662]" />
            SoloWeed
          </Link>
          <span className="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1 font-mono text-[11px] font-semibold text-white/60">
            Admin
          </span>
        </div>
        <h1 className="mt-5 font-display text-3xl font-extrabold tracking-[-0.035em] text-white sm:text-4xl">Ingreso interno</h1>
        <p className="mt-2.5 text-sm leading-6 text-white/65">Acceso solo para usuarios ADMIN.</p>

        {params.error ? (
          <p className="mt-5 rounded-xl border border-red-500/30 bg-red-500/15 px-4 py-3 text-sm font-semibold text-red-100" role="alert">
            {LOGIN_GENERIC_ERROR}
          </p>
        ) : null}

        <form action={login} className="mt-6 grid gap-4">
          <label className="grid gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-white/75">
            Email
            <input
              autoComplete="username"
              className="rounded-xl border border-white/15 bg-[#14141a] px-4 py-3 text-sm font-medium text-white outline-none transition-colors placeholder:text-white/35 focus:border-[#74A662]"
              name="email"
              required
              type="email"
            />
          </label>
          <label className="grid gap-2 text-xs font-semibold uppercase tracking-[0.12em] text-white/75">
            Contraseña
            <input
              autoComplete="current-password"
              className="rounded-xl border border-white/15 bg-[#14141a] px-4 py-3 text-sm font-medium text-white outline-none transition-colors placeholder:text-white/35 focus:border-[#74A662]"
              name="password"
              required
              type="password"
            />
          </label>
          <button
            className="mt-2 rounded-xl bg-[#74A662] px-5 py-3 text-sm font-bold text-[#050507] transition-colors hover:bg-[#86B874] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#74A662]"
            type="submit"
          >
            Entrar
          </button>
        </form>
      </section>
    </main>
  );
}

async function login(formData: FormData) {
  "use server";

  const headerStore = await headers();
  const clientIp = resolveClientIp(headerStore);

  const result = await authenticateUser({
    clientIp,
    emailRaw: formData.get("email"),
    passwordRaw: formData.get("password"),
  });

  if (!result.success) {
    redirect("/interno/login?error=1");
  }

  redirect("/interno/reportes");
}
