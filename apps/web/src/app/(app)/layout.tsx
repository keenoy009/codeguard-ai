"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { apiFetch, clearToken, getToken } from "@/lib/api";
import { PROFILE_EVENT, Profile, displayName, initials } from "@/lib/user";

type IconName =
  | "dashboard"
  | "repositories"
  | "reviews"
  | "analytics"
  | "security"
  | "integrations"
  | "settings"
  | "search"
  | "left"
  | "right"
  | "logout";

const ICONS: Record<IconName, React.ReactNode> = {
  dashboard: (
    <>
      <rect x="3" y="3" width="7" height="7" />
      <rect x="14" y="3" width="7" height="7" />
      <rect x="14" y="14" width="7" height="7" />
      <rect x="3" y="14" width="7" height="7" />
    </>
  ),
  repositories: (
    <path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z" />
  ),
  reviews: (
    <>
      <polyline points="9 11 12 14 22 4" />
      <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
    </>
  ),
  analytics: (
    <>
      <line x1="18" y1="20" x2="18" y2="10" />
      <line x1="12" y1="20" x2="12" y2="4" />
      <line x1="6" y1="20" x2="6" y2="14" />
    </>
  ),
  security: <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />,
  integrations: (
    <>
      <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
      <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
    </>
  ),
  settings: (
    <>
      <line x1="4" y1="21" x2="4" y2="14" />
      <line x1="4" y1="10" x2="4" y2="3" />
      <line x1="12" y1="21" x2="12" y2="12" />
      <line x1="12" y1="8" x2="12" y2="3" />
      <line x1="20" y1="21" x2="20" y2="16" />
      <line x1="20" y1="12" x2="20" y2="3" />
      <line x1="1" y1="14" x2="7" y2="14" />
      <line x1="9" y1="8" x2="15" y2="8" />
      <line x1="17" y1="16" x2="23" y2="16" />
    </>
  ),
  search: (
    <>
      <circle cx="11" cy="11" r="8" />
      <line x1="21" y1="21" x2="16.65" y2="16.65" />
    </>
  ),
  left: <polyline points="15 18 9 12 15 6" />,
  right: <polyline points="9 18 15 12 9 6" />,
  logout: (
    <>
      <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
      <polyline points="16 17 21 12 16 7" />
      <line x1="21" y1="12" x2="9" y2="12" />
    </>
  ),
};

function Icon({ name, size = 18 }: { name: IconName; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {ICONS[name]}
    </svg>
  );
}

const NAV: { label: string; href: string; icon: IconName }[] = [
  { label: "Dashboard", href: "/dashboard", icon: "dashboard" },
  { label: "Repositories", href: "/repositories", icon: "repositories" },
  { label: "Reviews", href: "/reviews", icon: "reviews" },
  { label: "Analytics", href: "/analytics", icon: "analytics" },
  { label: "Security", href: "/security", icon: "security" },
  { label: "Integrations", href: "/integrations", icon: "integrations" },
  { label: "Settings", href: "/settings", icon: "settings" },
];

const COLLAPSE_KEY = "codeguard_sidebar_collapsed";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [ready, setReady] = useState(false);
  const [collapsed, setCollapsed] = useState(false);
  const [term, setTerm] = useState("");

  const loadProfile = useCallback(() => {
    apiFetch<Profile>("/api/me")
      .then(setProfile)
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!getToken()) {
      router.replace("/login");
      return;
    }
    setReady(true);
    loadProfile();
    window.addEventListener(PROFILE_EVENT, loadProfile);
    return () => window.removeEventListener(PROFILE_EVENT, loadProfile);
  }, [router, loadProfile]);

  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem(COLLAPSE_KEY) === "1");
    } catch {
      // Storage can be blocked by the browser; the sidebar just stays expanded
    }
    const q = new URLSearchParams(window.location.search).get("q");
    if (q) setTerm(q);
  }, []);

  function toggleCollapsed() {
    const next = !collapsed;
    setCollapsed(next);
    try {
      window.localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0");
    } catch {
      // Storage can be blocked by the browser; nothing else to do
    }
  }

  function submitSearch(e: FormEvent) {
    e.preventDefault();
    const q = term.trim();
    window.location.assign(q ? `/reviews?q=${encodeURIComponent(q)}` : "/reviews");
  }

  function logout() {
    clearToken();
    router.replace("/login");
  }

  if (!ready) return null;

  const fullName = profile ? displayName(profile.name, profile.email) : "";

  return (
    <div className="flex min-h-screen">
      <aside
        className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r border-white/10 bg-[#0a0f1c] transition-[width] duration-200 md:flex ${
          collapsed ? "w-[76px]" : "w-64"
        }`}
      >
        <button
          onClick={toggleCollapsed}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="absolute -right-3 top-7 z-20 flex h-6 w-6 items-center justify-center rounded-full bg-indigo-500 text-white shadow-lg shadow-indigo-900/50 transition hover:bg-indigo-400"
        >
          <Icon name={collapsed ? "right" : "left"} size={14} />
        </button>

        <div className={`flex items-center gap-3 px-4 py-5 ${collapsed ? "justify-center" : ""}`}>
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-lg shadow-indigo-900/40">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="white"
              strokeWidth="2"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M12 3l8 3v6c0 4.5-3.2 8.2-8 9-4.8-.8-8-4.5-8-9V6l8-3z" />
              <path d="M9 12l2 2 4-4" />
            </svg>
          </div>
          {!collapsed && (
            <div className="min-w-0">
              <p className="truncate font-semibold leading-tight text-white">CodeGuard AI</p>
              <p className="text-[11px] text-slate-500">AI code review</p>
            </div>
          )}
        </div>

        <div className="px-3">
          {collapsed ? (
            <button
              onClick={toggleCollapsed}
              title="Search"
              className="flex h-10 w-full items-center justify-center rounded-xl bg-white/5 text-slate-400 transition hover:bg-white/10 hover:text-slate-200"
            >
              <Icon name="search" />
            </button>
          ) : (
            <form onSubmit={submitSearch} className="relative">
              <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-500">
                <Icon name="search" size={16} />
              </span>
              <input
                value={term}
                onChange={(e) => setTerm(e.target.value)}
                placeholder="Search reviews..."
                className="w-full rounded-xl border border-white/10 bg-white/5 py-2.5 pl-9 pr-3 text-sm text-slate-100 placeholder-slate-500 outline-none transition focus:border-indigo-400/60 focus:bg-white/10"
              />
            </form>
          )}
        </div>

        <nav className="mt-4 flex-1 space-y-1 overflow-y-auto px-3">
          {NAV.map((item) => {
            const active = pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                title={collapsed ? item.label : undefined}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm transition ${
                  collapsed ? "justify-center" : ""
                } ${
                  active
                    ? "bg-gradient-to-r from-indigo-500 to-violet-600 font-medium text-white shadow-lg shadow-indigo-900/40"
                    : "text-slate-400 hover:bg-white/5 hover:text-slate-100"
                }`}
              >
                <Icon name={item.icon} />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </Link>
            );
          })}
        </nav>

        <div className="border-t border-white/10 p-3">
          {profile && (
            <Link
              href="/settings"
              title={collapsed ? fullName : undefined}
              className={`mb-2 flex items-center gap-2.5 rounded-xl bg-white/5 px-3 py-2.5 transition hover:bg-white/10 ${
                collapsed ? "justify-center px-0" : ""
              }`}
            >
              <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500/60 to-violet-600/60 text-xs font-semibold text-white">
                {initials(fullName)}
              </div>
              {!collapsed && (
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-slate-100">{fullName}</p>
                  <p className="text-[11px] text-slate-500">Account settings</p>
                </div>
              )}
            </Link>
          )}
          <button
            onClick={logout}
            title={collapsed ? "Log out" : undefined}
            className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-sm text-slate-400 transition hover:bg-white/5 hover:text-slate-100 ${
              collapsed ? "justify-center" : ""
            }`}
          >
            <Icon name="logout" />
            {!collapsed && <span>Log out</span>}
          </button>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between gap-4 border-b border-white/10 px-6">
          <p className="text-xs text-slate-500">
            AI findings are suggestions. Verify them before acting.
          </p>
          <button
            onClick={logout}
            className="rounded-lg border border-white/10 px-3 py-1.5 text-xs text-slate-300 transition hover:bg-white/5 md:hidden"
          >
            Log out
          </button>
        </header>

        <nav className="flex gap-2 overflow-x-auto border-b border-white/10 px-4 py-2 md:hidden">
          {NAV.map((item) => {
            const active = pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex shrink-0 items-center gap-2 rounded-lg px-3 py-1.5 text-xs transition ${
                  active
                    ? "bg-gradient-to-r from-indigo-500 to-violet-600 font-medium text-white"
                    : "text-slate-400 hover:bg-white/5"
                }`}
              >
                <Icon name={item.icon} size={14} />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="flex-1 p-6">{children}</div>
      </div>
    </div>
  );
}