"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { apiFetch, clearToken, getToken } from "@/lib/api";

const NAV = [
  { label: "Dashboard", href: "/dashboard", soon: true },
  { label: "Repositories", href: "/repositories", soon: true },
  { label: "Reviews", href: "/reviews", soon: false },
];

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [email, setEmail] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }
    setReady(true);
    apiFetch<{ email: string }>("/api/me")
      .then((data) => setEmail(data.email))
      .catch(() => {});
  }, [router]);

  function logout() {
    clearToken();
    router.replace("/login");
  }

  if (!ready) return null;

  return (
    <div className="flex min-h-screen">
      <aside className="hidden w-60 shrink-0 flex-col border-r border-white/10 bg-[#0a0f1c] md:flex">
        <div className="flex items-center gap-2.5 px-5 py-5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-indigo-500 to-violet-600">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 3l8 3v6c0 4.5-3.2 8.2-8 9-4.8-.8-8-4.5-8-9V6l8-3z" />
              <path d="M9 12l2 2 4-4" />
            </svg>
          </div>
          <span className="font-semibold text-white">CodeGuard AI</span>
        </div>

        <nav className="flex-1 space-y-1 px-3">
          {NAV.map((item) => {
            if (item.soon) {
              return (
                <div
                  key={item.href}
                  className="flex cursor-not-allowed items-center justify-between rounded-lg px-3 py-2 text-sm text-slate-600"
                >
                  {item.label}
                  <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] uppercase tracking-wide">
                    Soon
                  </span>
                </div>
              );
            }
            const active = pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`block rounded-lg px-3 py-2 text-sm transition ${
                  active
                    ? "bg-indigo-500/15 font-medium text-indigo-200 ring-1 ring-inset ring-indigo-400/30"
                    : "text-slate-400 hover:bg-white/5 hover:text-slate-200"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between gap-4 border-b border-white/10 px-6">
          <p className="text-xs text-slate-500">
            AI findings are suggestions. Verify them before acting.
          </p>
          <div className="flex items-center gap-3">
            {email && (
              <div className="flex items-center gap-2">
                <div className="flex h-7 w-7 items-center justify-center rounded-full bg-indigo-500/30 text-xs font-semibold uppercase text-indigo-100">
                  {email[0]}
                </div>
                <span className="hidden text-sm text-slate-300 sm:inline">{email}</span>
              </div>
            )}
            <button
              onClick={logout}
              className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-300 transition hover:bg-white/5"
            >
              Log out
            </button>
          </div>
        </header>

        <div className="flex-1 p-6">{children}</div>
      </div>
    </div>
  );
}