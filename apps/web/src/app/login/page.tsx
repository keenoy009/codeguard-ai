"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { apiFetch, getToken, setToken, ApiError } from "@/lib/api";
import { GITHUB_LOGIN_URL } from "@/lib/user";
import { GithubMark, Icon, Logo } from "@/components/Icon";
import { ProductPreview } from "@/components/ProductPreview";

type Mode = "login" | "register";

const STRENGTH = [
  { label: "Too weak", color: "bg-red-400" },
  { label: "Weak", color: "bg-red-400" },
  { label: "Okay", color: "bg-amber-400" },
  { label: "Good", color: "bg-sky-400" },
  { label: "Strong", color: "bg-emerald-400" },
];

function strength(password: string): number {
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password) && /[^A-Za-z0-9]/.test(password)) score += 1;
  return score;
}

// Errors the API can send back to /login?error=... after a GitHub sign-in attempt
const GITHUB_ERRORS: Record<string, string> = {
  github: "GitHub sign-in did not finish. Please try again.",
  github_email: "Your GitHub account has no verified email address. Verify one on GitHub, then try again.",
  github_other_account:
    "That email already belongs to an account linked to a different GitHub user. Log in with your password instead.",
  github_unavailable: "GitHub sign-in is not configured on this server yet.",
  github_denied: "You cancelled on GitHub. Press Continue with GitHub to try again.",
  github_expired: "The sign-in took too long or was started in another browser. Please try again.",
  github_config:
    "GitHub refused this server's credentials, so sign-in can't finish. The site owner needs to fix the GitHub OAuth settings.",
};

const inputBase =
  "peer w-full rounded-xl border border-white/10 bg-white/[0.04] py-3 pl-11 pr-4 text-sm text-slate-100 placeholder-slate-500 outline-none transition focus:border-indigo-400/70 focus:bg-white/[0.07] focus:ring-4 focus:ring-indigo-500/10";

function InputIcon({ name }: { name: "mail" | "lock" | "user" }) {
  return (
    <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 transition peer-focus:text-indigo-300">
      <Icon name={name} size={16} />
    </span>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [githubLoading, setGithubLoading] = useState(false);

  useEffect(() => {
    if (getToken()) {
      router.replace("/dashboard");
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const err = params.get("error");
    if (err) setError(GITHUB_ERRORS[err] ?? GITHUB_ERRORS.github);
    if (params.get("mode") === "register") setMode("register");
    if (err || params.has("mode")) window.history.replaceState(null, "", "/login");
  }, [router]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      if (mode === "register") {
        await apiFetch("/auth/register", {
          method: "POST",
          body: JSON.stringify({ name: name.trim(), email, password }),
        });
      }
      const data = await apiFetch<{ token: string }>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });
      setToken(data.token);
      router.push(mode === "register" ? "/dashboard?welcome=1" : "/dashboard");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong");
      setLoading(false);
    }
  }

  function switchMode(next: Mode) {
    setMode(next);
    setError(null);
  }

  const level = strength(password);

  return (
    <main className="relative grid min-h-screen lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
      {/* Form side */}
      <section className="relative flex flex-col px-6 py-8 sm:px-12">
        <div className="pointer-events-none absolute inset-0 overflow-hidden lg:hidden">
          <div className="absolute -top-32 left-1/2 h-72 w-72 -translate-x-1/2 rounded-full bg-indigo-600/20 blur-3xl" />
        </div>

        <Link href="/" className="relative w-fit">
          <Logo />
        </Link>

        <div className="relative mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-center py-10">
          <div className="animate-fade-up">
            <h1 className="text-[28px] font-semibold tracking-tight text-white">
              {mode === "login" ? "Welcome back" : "Create your account"}
            </h1>
            <p className="mt-2 text-sm text-slate-400">
              {mode === "login"
                ? "Sign in to see the reviews of your pull requests."
                : "Free to start. Your first review is a pull request away."}
            </p>
          </div>

          <a
            href={GITHUB_LOGIN_URL}
            onClick={() => setGithubLoading(true)}
            className="group relative mt-8 flex w-full animate-fade-up items-center justify-center gap-3 overflow-hidden rounded-xl bg-white px-4 py-3 text-sm font-semibold text-slate-900 shadow-lg shadow-black/30 transition hover:bg-slate-100 [animation-delay:60ms]"
          >
            {githubLoading ? (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-400 border-t-slate-900" />
            ) : (
              <GithubMark size={18} />
            )}
            Continue with GitHub
            <span className="absolute right-4 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-slate-700">
              <Icon name="arrowRight" size={16} />
            </span>
          </a>
          <p className="mt-2.5 flex animate-fade-up items-center justify-center gap-1.5 text-center text-xs text-slate-500 [animation-delay:90ms]">
            <Icon name="bolt" size={12} className="text-amber-300" />
            One click: signs you in and turns on reviews for your repositories
          </p>

          <div className="my-7 flex items-center gap-4 text-[11px] font-medium uppercase tracking-[0.14em] text-slate-600">
            <span className="h-px flex-1 bg-white/10" />
            or use email
            <span className="h-px flex-1 bg-white/10" />
          </div>

          <div className="mb-5 grid grid-cols-2 rounded-xl border border-white/10 bg-white/[0.03] p-1 text-sm">
            {(["login", "register"] as Mode[]).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => switchMode(m)}
                className={`rounded-lg py-2 font-medium transition ${
                  mode === m ? "bg-white/10 text-white shadow-sm" : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {m === "login" ? "Log in" : "Sign up"}
              </button>
            ))}
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {mode === "register" && (
              <div className="relative animate-fade-in">
                <input
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Full name"
                  autoComplete="name"
                  maxLength={80}
                  className={inputBase}
                />
                <InputIcon name="user" />
              </div>
            )}

            <div className="relative">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@company.com"
                autoComplete="email"
                className={inputBase}
              />
              <InputIcon name="mail" />
            </div>

            <div>
              <div className="relative">
                <input
                  type={show ? "text" : "password"}
                  required
                  minLength={mode === "register" ? 8 : undefined}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === "register" ? "Create a password" : "Password"}
                  autoComplete={mode === "register" ? "new-password" : "current-password"}
                  className={`${inputBase} pr-12`}
                />
                <InputIcon name="lock" />
                <button
                  type="button"
                  onClick={() => setShow((v) => !v)}
                  aria-label={show ? "Hide password" : "Show password"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 rounded-md p-1 text-slate-500 transition hover:text-slate-200"
                >
                  <Icon name={show ? "eyeOff" : "eye"} size={16} />
                </button>
              </div>

              {mode === "register" && password.length > 0 && (
                <div className="mt-2.5 animate-fade-in">
                  <div className="flex gap-1.5">
                    {[1, 2, 3, 4].map((i) => (
                      <span
                        key={i}
                        className={`h-1 flex-1 rounded-full transition-colors ${
                          i <= Math.max(1, level) ? STRENGTH[Math.max(1, level)].color : "bg-white/10"
                        }`}
                      />
                    ))}
                  </div>
                  <p className="mt-1.5 text-xs text-slate-500">
                    {STRENGTH[level].label} · 8+ characters, mix cases, numbers and symbols
                  </p>
                </div>
              )}
            </div>

            {mode === "login" && (
              <div className="flex justify-end">
                <Link href="/forgot-password" className="text-xs font-medium text-indigo-300 transition hover:text-indigo-200">
                  Forgot password?
                </Link>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="flex animate-fade-in items-start gap-2.5 rounded-xl border border-red-500/25 bg-red-500/10 px-3.5 py-3 text-sm text-red-200"
              >
                <Icon name="alert" size={16} className="mt-0.5 shrink-0 text-red-300" />
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="relative flex w-full items-center justify-center gap-2 overflow-hidden rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-900/40 transition hover:brightness-110 disabled:opacity-60"
            >
              {loading && <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />}
              {loading ? "Please wait" : mode === "register" ? "Create account" : "Log in"}
            </button>
          </form>

          <p className="mt-8 text-center text-xs leading-relaxed text-slate-500">
            Pull request code is sent to an AI provider for review. AI findings are suggestions,
            always verify them.{" "}
            <Link href="/privacy" className="text-slate-400 underline underline-offset-2 hover:text-slate-200">
              Privacy
            </Link>
          </p>
        </div>

        <p className="relative text-xs text-slate-600">© {new Date().getFullYear()} CodeGuard AI</p>
      </section>

      {/* Showcase side */}
      <section className="relative hidden overflow-hidden border-l border-white/10 bg-[#080d1a] lg:flex lg:flex-col lg:justify-center lg:px-14 xl:px-20">
        <div className="bg-grid pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_at_center,black_30%,transparent_75%)]" />
        <div className="pointer-events-none absolute -left-20 top-10 h-96 w-96 rounded-full bg-indigo-600/25 blur-[100px]" />
        <div className="pointer-events-none absolute -right-10 bottom-0 h-96 w-96 rounded-full bg-fuchsia-600/15 blur-[110px]" />

        <div className="relative mx-auto w-full max-w-xl">
          <div className="mb-8 animate-fade-up">
            <span className="inline-flex items-center gap-2 rounded-full border border-indigo-400/20 bg-indigo-500/10 px-3 py-1 text-xs font-medium text-indigo-200">
              <span className="h-1.5 w-1.5 animate-pulse-ring rounded-full bg-emerald-400" />
              Reviews every pull request automatically
            </span>
            <h2 className="mt-5 text-4xl font-semibold leading-[1.1] tracking-tight xl:text-[44px]">
              <span className="text-gradient">Catch bugs and security issues</span>
              <br />
              <span className="text-white">before they merge.</span>
            </h2>
          </div>

          <ProductPreview />

          <ol className="mt-10 grid grid-cols-3 gap-4">
            {[
              { n: "1", t: "Connect GitHub", d: "One click, no webhooks to set up" },
              { n: "2", t: "Open a pull request", d: "Reviewed within a minute" },
              { n: "3", t: "Fix what matters", d: "Findings pinned to the diff" },
            ].map((s, i) => (
              <li
                key={s.n}
                className="animate-fade-up rounded-2xl border border-white/10 bg-white/[0.03] p-4"
                style={{ animationDelay: `${400 + i * 90}ms` }}
              >
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-indigo-500/20 text-xs font-semibold text-indigo-200">
                  {s.n}
                </span>
                <p className="mt-3 text-sm font-medium text-slate-100">{s.t}</p>
                <p className="mt-1 text-xs leading-relaxed text-slate-500">{s.d}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </main>
  );
}
