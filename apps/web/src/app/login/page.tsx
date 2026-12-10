"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { apiFetch, getToken, setToken, ApiError } from "@/lib/api";

type Mode = "login" | "register";

const BAR_COLORS = ["bg-red-400", "bg-amber-400", "bg-sky-400", "bg-emerald-400"];
const STRENGTH_LABELS = ["Too weak", "Weak", "Okay", "Good", "Strong"];

function strength(password: string): number {
  let score = 0;
  if (password.length >= 8) score += 1;
  if (password.length >= 12) score += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
  if (/\d/.test(password) && /[^A-Za-z0-9]/.test(password)) score += 1;
  return score;
}

function EyeIcon({ open }: { open: boolean }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
      <circle cx="12" cy="12" r="3" />
      {!open && <line x1="3" y1="3" x2="21" y2="21" />}
    </svg>
  );
}

function Logo() {
  return (
    <div className="flex items-center gap-3">
      <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-violet-600 shadow-lg shadow-indigo-900/40">
        <svg
          width="22"
          height="22"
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
      <span className="text-lg font-semibold tracking-tight text-white">CodeGuard AI</span>
    </div>
  );
}

const HIGHLIGHTS = [
  "Reviews every pull request automatically",
  "Findings pinned to the exact lines of code",
  "CodeGuard never changes your repositories",
];

export default function LoginPage() {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>("register");
  const [first, setFirst] = useState("");
  const [last, setLast] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (getToken()) router.replace("/dashboard");
  }, [router]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);

    try {
      if (mode === "register") {
        await apiFetch("/auth/register", {
          method: "POST",
          body: JSON.stringify({
            name: `${first.trim()} ${last.trim()}`.trim(),
            email,
            password,
          }),
        });
      }

      const data = await apiFetch<{ token: string }>("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email, password }),
      });

      setToken(data.token);
      router.push("/dashboard");
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  const inputClass =
    "w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-slate-100 placeholder-slate-500 outline-none transition focus:border-indigo-400/60 focus:bg-white/10";

  const level = strength(password);
  const filled = password ? Math.max(1, level) : 0;

  return (
    <main className="grid min-h-screen gap-6 p-4 lg:grid-cols-2 lg:p-6">
      <section className="relative hidden flex-col justify-between overflow-hidden rounded-3xl bg-gradient-to-br from-indigo-950 via-[#17123a] to-violet-950 p-10 ring-1 ring-white/10 lg:flex">
        <div className="pointer-events-none absolute -left-24 -top-24 h-80 w-80 rounded-full bg-indigo-500/30 blur-3xl" />
        <div className="pointer-events-none absolute right-0 top-1/3 h-72 w-72 rounded-full bg-violet-600/25 blur-3xl" />

        <svg
          viewBox="0 0 600 400"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-x-0 bottom-0 h-3/5 w-full"
          aria-hidden="true"
        >
          <defs>
            <linearGradient id="wave-a" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#6366f1" stopOpacity="0.5" />
              <stop offset="100%" stopColor="#4c1d95" stopOpacity="0.05" />
            </linearGradient>
            <linearGradient id="wave-b" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#8b5cf6" stopOpacity="0.45" />
              <stop offset="100%" stopColor="#1e1b4b" stopOpacity="0.05" />
            </linearGradient>
          </defs>
          <path
            d="M0 210 C 90 150, 180 110, 300 165 S 500 255, 600 170 L600 400 L0 400 Z"
            fill="url(#wave-a)"
          />
          <path
            d="M0 280 C 120 225, 220 195, 330 245 S 520 320, 600 255 L600 400 L0 400 Z"
            fill="url(#wave-b)"
          />
        </svg>

        <div className="relative">
          <Logo />
        </div>

        <div className="relative">
          <h2 className="max-w-sm text-4xl font-semibold leading-tight tracking-tight text-white">
            Catch bugs before they merge.
          </h2>
          <p className="mt-3 max-w-sm text-sm leading-relaxed text-slate-300">
            AI-powered pull request reviews, with findings you can check against the real code.
          </p>
          <ul className="mt-6 space-y-3">
            {HIGHLIGHTS.map((item) => (
              <li key={item} className="flex items-center gap-3 text-sm text-slate-200">
                <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-400/20 text-indigo-200">
                  <svg
                    width="12"
                    height="12"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                </span>
                {item}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <section className="flex items-center justify-center px-2 py-8">
        <div className="w-full max-w-md">
          <div className="mb-8 lg:hidden">
            <Logo />
          </div>

          <h1 className="text-3xl font-semibold tracking-tight text-white">
            {mode === "register" ? "Create an account" : "Welcome back"}
          </h1>
          <p className="mt-2 text-sm text-slate-400">
            {mode === "register" ? "Already have an account? " : "New to CodeGuard AI? "}
            <button
              type="button"
              onClick={() => {
                setMode(mode === "register" ? "login" : "register");
                setError(null);
              }}
              className="font-medium text-indigo-300 underline-offset-4 transition hover:text-indigo-200 hover:underline"
            >
              {mode === "register" ? "Log in" : "Create an account"}
            </button>
          </p>

          <form onSubmit={handleSubmit} className="mt-8 space-y-4">
            {mode === "register" && (
              <div className="grid grid-cols-2 gap-3">
                <input
                  required
                  value={first}
                  onChange={(e) => setFirst(e.target.value)}
                  placeholder="First name"
                  autoComplete="given-name"
                  maxLength={40}
                  className={inputClass}
                />
                <input
                  value={last}
                  onChange={(e) => setLast(e.target.value)}
                  placeholder="Last name"
                  autoComplete="family-name"
                  maxLength={40}
                  className={inputClass}
                />
              </div>
            )}

            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email"
              autoComplete="email"
              className={inputClass}
            />

            <div>
              <div className="relative">
                <input
                  type={show ? "text" : "password"}
                  required
                  minLength={mode === "register" ? 8 : undefined}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === "register" ? "Enter your password" : "Password"}
                  autoComplete={mode === "register" ? "new-password" : "current-password"}
                  className={`${inputClass} pr-12`}
                />
                <button
                  type="button"
                  onClick={() => setShow((v) => !v)}
                  aria-label={show ? "Hide password" : "Show password"}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 transition hover:text-slate-200"
                >
                  <EyeIcon open={show} />
                </button>
              </div>

              {mode === "register" && password.length > 0 && (
                <div className="mt-2">
                  <div className="flex gap-1.5">
                    {[0, 1, 2, 3].map((i) => (
                      <span
                        key={i}
                        className={`h-1 flex-1 rounded-full ${
                          i < filled ? BAR_COLORS[Math.min(filled, 4) - 1] : "bg-white/10"
                        }`}
                      />
                    ))}
                  </div>
                  <p className="mt-1.5 text-xs text-slate-500">
                    {STRENGTH_LABELS[level]}. Use 8 or more characters; longer and mixed is stronger.
                  </p>
                </div>
              )}
            </div>

            {mode === "login" && (
              <div className="-mt-1 text-right">
                <Link href="/forgot-password" className="text-xs text-indigo-300 transition hover:text-indigo-200">
                  Forgot password?
                </Link>
              </div>
            )}

            {error && (
              <p
                role="alert"
                className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-2.5 text-sm text-red-300"
              >
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 py-3 text-sm font-semibold text-white shadow-lg shadow-indigo-900/40 transition hover:brightness-110 disabled:opacity-60"
            >
              {loading ? "Please wait..." : mode === "register" ? "Create account" : "Log in"}
            </button>
          </form>

          <p className="mt-6 text-xs leading-relaxed text-slate-500">
            AI findings are suggestions, not guarantees. Always verify them before acting. Your
            pull request code is sent to an AI provider to be reviewed;{" "}
            <Link href="/privacy" className="underline hover:text-slate-300">
              read how it is handled
            </Link>
            .
          </p>
        </div>
      </section>
    </main>
  );
}