"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { clearToken, getToken } from "@/lib/api";
import { displayName, initials } from "@/lib/user";
import { SessionProvider, useSession } from "@/lib/session";
import { GithubMark, Icon, IconName, Logo } from "@/components/Icon";
import { CommandPalette, PaletteAction } from "@/components/CommandPalette";

const NAV: { label: string; href: string; icon: IconName; section: "main" | "insights" | "account" }[] = [
  { label: "Dashboard", href: "/dashboard", icon: "dashboard", section: "main" },
  { label: "Reviews", href: "/reviews", icon: "reviews", section: "main" },
  { label: "Repositories", href: "/repositories", icon: "repositories", section: "main" },
  { label: "Analytics", href: "/analytics", icon: "analytics", section: "insights" },
  { label: "Security", href: "/security", icon: "security", section: "insights" },
  { label: "Integrations", href: "/integrations", icon: "integrations", section: "account" },
  { label: "Settings", href: "/settings", icon: "settings", section: "account" },
];

const SECTIONS = [
  { key: "main", label: "Workspace" },
  { key: "insights", label: "Insights" },
  { key: "account", label: "Account" },
] as const;

const COLLAPSE_KEY = "codeguard_sidebar_collapsed";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (!getToken()) router.replace("/login");
    else setReady(true);
  }, [router]);

  if (!ready) return null;
  return (
    <SessionProvider>
      <Shell>{children}</Shell>
    </SessionProvider>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const { profile, github, syncing, syncRepos, connectGithub } = useSession();
  const [collapsed, setCollapsed] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    try {
      setCollapsed(window.localStorage.getItem(COLLAPSE_KEY) === "1");
    } catch {
      // Storage can be blocked by the browser; the sidebar just stays expanded
    }
  }, []);

  // Ctrl/Cmd+K opens the command palette from anywhere
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen((v) => !v);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    function onClick(e: MouseEvent) {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false);
    }
    document.addEventListener("mousedown", onClick);
    return () => document.removeEventListener("mousedown", onClick);
  }, [menuOpen]);

  useEffect(() => setMobileOpen(false), [pathname]);

  function toggleCollapsed() {
    const next = !collapsed;
    setCollapsed(next);
    try {
      window.localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0");
    } catch {
      // Storage can be blocked by the browser; nothing else to do
    }
  }

  const logout = useCallback(() => {
    clearToken();
    router.replace("/login");
  }, [router]);

  const actions = useMemo<PaletteAction[]>(() => {
    const list: PaletteAction[] = [];
    if (github?.connected) {
      list.push({
        id: "sync",
        label: "Sync repositories",
        hint: "Turn on reviews for new repositories",
        icon: "refresh",
        run: () => syncRepos({ force: true }),
      });
    } else {
      list.push({ id: "connect", label: "Connect GitHub", hint: "One click setup", icon: "pr", run: connectGithub });
    }
    list.push(
      { id: "export", label: "Export my data", icon: "download", run: () => router.push("/settings?tab=data") },
      { id: "logout", label: "Log out", icon: "logout", run: logout }
    );
    return list;
  }, [github?.connected, syncRepos, connectGithub, router, logout]);

  const fullName = profile ? displayName(profile.name, profile.email) : "";
  const current = NAV.find((n) => pathname.startsWith(n.href));
  const usage = profile?.usage;
  const usagePct = usage ? Math.min(100, Math.round((usage.used / Math.max(1, usage.limit)) * 100)) : 0;

  const sidebar = (mobile: boolean) => {
    const small = collapsed && !mobile;
    return (
      <>
        <div className={`flex h-16 items-center px-4 ${small ? "justify-center" : ""}`}>
          <Link href="/dashboard">
            <Logo withText={!small} />
          </Link>
        </div>

        <div className="px-3">
          <button
            onClick={() => setPaletteOpen(true)}
            title="Search (Ctrl+K)"
            className={`flex h-10 w-full items-center gap-2.5 rounded-xl border border-white/10 bg-white/[0.03] px-3 text-sm text-slate-500 transition hover:border-white/20 hover:text-slate-300 ${
              small ? "justify-center px-0" : ""
            }`}
          >
            <Icon name="search" size={15} />
            {!small && (
              <>
                <span className="flex-1 text-left">Search...</span>
                <kbd className="rounded border border-white/10 px-1.5 font-mono text-[10px]">Ctrl K</kbd>
              </>
            )}
          </button>
        </div>

        <nav className="mt-3 flex-1 overflow-y-auto px-3 pb-3">
          {SECTIONS.map((section) => (
            <div key={section.key} className="mt-3">
              {!small && (
                <p className="px-3 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-600">
                  {section.label}
                </p>
              )}
              <div className="space-y-0.5">
                {NAV.filter((n) => n.section === section.key).map((item) => {
                  const active = pathname.startsWith(item.href);
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      title={small ? item.label : undefined}
                      className={`group relative flex items-center gap-3 rounded-xl px-3 py-2 text-sm transition ${
                        small ? "justify-center" : ""
                      } ${
                        active
                          ? "bg-white/[0.07] font-medium text-white"
                          : "text-slate-400 hover:bg-white/[0.04] hover:text-slate-100"
                      }`}
                    >
                      {active && (
                        <span className="absolute left-0 top-1/2 h-5 w-[3px] -translate-y-1/2 rounded-r-full bg-gradient-to-b from-indigo-400 to-violet-500" />
                      )}
                      <Icon name={item.icon} size={17} className={active ? "text-indigo-300" : ""} />
                      {!small && <span className="truncate">{item.label}</span>}
                    </Link>
                  );
                })}
              </div>
            </div>
          ))}
        </nav>

        {/* GitHub status card */}
        {!small && github && (
          <div className="mx-3 mb-3 rounded-2xl border border-white/10 bg-gradient-to-br from-white/[0.05] to-transparent p-3.5">
            {github.connected && !github.needsReconnect ? (
              <>
                <div className="flex items-center gap-2.5">
                  {github.avatarUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={github.avatarUrl} alt="" className="h-7 w-7 rounded-full ring-1 ring-white/20" />
                  ) : (
                    <GithubMark size={20} />
                  )}
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-xs font-medium text-slate-200">@{github.login}</p>
                    <p className="flex items-center gap-1.5 text-[11px] text-slate-500">
                      <span
                        className={`h-1.5 w-1.5 rounded-full ${syncing ? "animate-pulse bg-amber-400" : "bg-emerald-400"}`}
                      />
                      {syncing ? "Setting up reviews..." : `${github.activeRepos ?? 0} repos reviewed`}
                    </p>
                  </div>
                  <button
                    onClick={() => syncRepos({ force: true })}
                    disabled={syncing}
                    title="Sync repositories"
                    className="rounded-lg p-1.5 text-slate-500 transition hover:bg-white/5 hover:text-slate-200 disabled:opacity-50"
                  >
                    <Icon name="refresh" size={14} className={syncing ? "animate-spin" : ""} />
                  </button>
                </div>
              </>
            ) : (
              <>
                <p className="text-xs font-medium text-slate-200">
                  {github.needsReconnect ? "Reconnect GitHub" : "Connect GitHub"}
                </p>
                <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
                  One click and every pull request gets reviewed.
                </p>
                <button
                  onClick={connectGithub}
                  className="mt-3 flex w-full items-center justify-center gap-2 rounded-lg bg-white py-2 text-xs font-semibold text-slate-900 transition hover:bg-slate-200"
                >
                  <GithubMark size={14} /> Connect
                </button>
              </>
            )}
          </div>
        )}

        {!small && usage && (
          <div className="mx-3 mb-3 px-1">
            <div className="flex items-center justify-between text-[11px] text-slate-500">
              <span>Reviews today</span>
              <span className="tabular-nums text-slate-400">
                {usage.used} / {usage.limit}
              </span>
            </div>
            <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/[0.06]">
              <div
                className={`h-full rounded-full transition-all ${
                  usagePct >= 90 ? "bg-red-400" : usagePct >= 70 ? "bg-amber-400" : "bg-gradient-to-r from-indigo-400 to-violet-400"
                }`}
                style={{ width: `${Math.max(2, usagePct)}%` }}
              />
            </div>
          </div>
        )}
      </>
    );
  };

  return (
    <div className="flex min-h-screen">
      {/* Desktop sidebar */}
      <aside
        className={`sticky top-0 hidden h-screen shrink-0 flex-col border-r border-white/[0.07] bg-[#090e1a] transition-[width] duration-200 md:flex ${
          collapsed ? "w-[72px]" : "w-64"
        }`}
      >
        {sidebar(false)}
        <button
          onClick={toggleCollapsed}
          aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="absolute -right-3 top-[22px] z-20 flex h-6 w-6 items-center justify-center rounded-full border border-white/10 bg-[#111827] text-slate-400 shadow-lg transition hover:text-white"
        >
          <Icon name={collapsed ? "right" : "left"} size={13} />
        </button>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 animate-fade-in bg-black/60" onClick={() => setMobileOpen(false)} />
          <aside className="relative flex h-full w-72 animate-slide-in flex-col border-r border-white/10 bg-[#090e1a]">
            {sidebar(true)}
          </aside>
        </div>
      )}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-3 border-b border-white/[0.07] bg-[#070b14]/80 px-4 backdrop-blur-xl sm:px-6">
          <button
            onClick={() => setMobileOpen(true)}
            aria-label="Open menu"
            className="rounded-lg p-2 text-slate-400 hover:bg-white/5 md:hidden"
          >
            <Icon name="menu" size={18} />
          </button>

          <div className="flex min-w-0 items-center gap-2 text-sm">
            <span className="hidden text-slate-500 sm:inline">CodeGuard</span>
            <Icon name="right" size={14} className="hidden text-slate-600 sm:inline" />
            <span className="truncate font-medium text-slate-200">{current?.label ?? "Review"}</span>
          </div>

          <div className="ml-auto flex items-center gap-2">
            {syncing && (
              <span className="hidden items-center gap-2 rounded-full border border-amber-400/20 bg-amber-500/10 px-3 py-1 text-xs text-amber-200 sm:flex">
                <span className="h-3 w-3 animate-spin rounded-full border-2 border-amber-300/30 border-t-amber-300" />
                Turning on reviews
              </span>
            )}
            {github && !github.connected && (
              <button
                onClick={connectGithub}
                className="hidden items-center gap-2 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 transition hover:bg-slate-200 sm:flex"
              >
                <GithubMark size={14} /> Connect GitHub
              </button>
            )}
            <button
              onClick={() => setPaletteOpen(true)}
              aria-label="Search"
              className="rounded-lg p-2 text-slate-400 transition hover:bg-white/5 hover:text-slate-200 md:hidden"
            >
              <Icon name="search" size={17} />
            </button>

            <div ref={menuRef} className="relative">
              <button
                onClick={() => setMenuOpen((v) => !v)}
                className="flex items-center gap-2 rounded-xl p-1 pr-2 transition hover:bg-white/5"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
              >
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 text-xs font-semibold text-white">
                  {initials(fullName)}
                </span>
                <Icon name="down" size={14} className="text-slate-500" />
              </button>
              {menuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 top-12 w-60 animate-scale-in overflow-hidden rounded-2xl border border-white/10 bg-[#0d1322] p-1.5 shadow-2xl shadow-black/60"
                >
                  <div className="px-3 py-2.5">
                    <p className="truncate text-sm font-medium text-slate-100">{fullName}</p>
                    <p className="truncate text-xs text-slate-500">{profile?.email}</p>
                  </div>
                  <div className="my-1 h-px bg-white/10" />
                  {[
                    { label: "Settings", href: "/settings", icon: "settings" as IconName },
                    { label: "GitHub connection", href: "/settings?tab=github", icon: "integrations" as IconName },
                  ].map((l) => (
                    <Link
                      key={l.href}
                      href={l.href}
                      onClick={() => setMenuOpen(false)}
                      className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-slate-300 transition hover:bg-white/5 hover:text-white"
                    >
                      <Icon name={l.icon} size={15} /> {l.label}
                    </Link>
                  ))}
                  <button
                    onClick={logout}
                    className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-slate-300 transition hover:bg-white/5 hover:text-white"
                  >
                    <Icon name="logout" size={15} /> Log out
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 animate-fade-in px-4 py-6 sm:px-6 lg:px-8">{children}</main>
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        pages={NAV.map(({ label, href, icon }) => ({ label, href, icon }))}
        actions={actions}
      />
    </div>
  );
}
