"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getToken } from "@/lib/api";
import { GITHUB_LOGIN_URL } from "@/lib/user";
import { GithubMark, Icon, IconName, Logo } from "@/components/Icon";
import { ProductPreview } from "@/components/ProductPreview";

const REPO_URL = "https://github.com/keenoy009/codeguard-ai";

const FEATURES: { icon: IconName; title: string; text: string; accent: string }[] = [
  {
    icon: "bolt",
    title: "Zero-setup reviews",
    text: "Connect GitHub once. CodeGuard adds the webhooks to your repositories, including new ones, so every pull request is reviewed.",
    accent: "from-amber-400/20 text-amber-300",
  },
  {
    icon: "security",
    title: "Security first",
    text: "Injection, auth gaps, leaked secrets and unsafe input handling are flagged as critical, with the exact line and a fix.",
    accent: "from-red-400/20 text-red-300",
  },
  {
    icon: "code",
    title: "Findings on the diff",
    text: "Split or unified diff with every finding pinned to its line, plus a suggested patch you can copy in one click.",
    accent: "from-sky-400/20 text-sky-300",
  },
  {
    icon: "activity",
    title: "Scores and trends",
    text: "An overall score and four category scores per review, with trends per repository so you can see quality improve.",
    accent: "from-emerald-400/20 text-emerald-300",
  },
  {
    icon: "pr",
    title: "Comments on GitHub",
    text: "Optionally post one summary comment on the pull request, updated on every push, so the whole team sees it.",
    accent: "from-violet-400/20 text-violet-300",
  },
  {
    icon: "lock",
    title: "Built to be trusted",
    text: "Signed webhooks, tokens encrypted at rest, PR text treated as untrusted data, and CodeGuard never writes to your code.",
    accent: "from-indigo-400/20 text-indigo-300",
  },
];

const STEPS = [
  { title: "Continue with GitHub", text: "Sign in with GitHub. That's the whole setup." },
  { title: "Reviews turn on", text: "Every repository you administer gets reviews automatically." },
  { title: "Open a pull request", text: "A score, findings and fixes appear within a minute." },
];

export default function HomePage() {
  const router = useRouter();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (getToken()) router.replace("/dashboard");
    else setReady(true);
  }, [router]);

  if (!ready) return null;

  return (
    <div className="relative overflow-x-hidden">
      <div className="bg-grid pointer-events-none absolute inset-x-0 top-0 h-[900px] [mask-image:radial-gradient(ellipse_at_top,black_20%,transparent_70%)]" />
      <div className="pointer-events-none absolute left-1/2 top-[-200px] h-[600px] w-[900px] -translate-x-1/2 rounded-full bg-indigo-600/20 blur-[120px]" />

      {/* Nav */}
      <header className="sticky top-0 z-40 border-b border-white/5 bg-[#070b14]/70 backdrop-blur-xl">
        <nav className="mx-auto flex h-16 max-w-6xl items-center justify-between px-6">
          <Logo />
          <div className="hidden items-center gap-8 text-sm text-slate-400 md:flex">
            <a href="#features" className="transition hover:text-white">Features</a>
            <a href="#how" className="transition hover:text-white">How it works</a>
            <a href="#security" className="transition hover:text-white">Security</a>
            <a href={REPO_URL} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 transition hover:text-white">
              <GithubMark size={15} /> Source
            </a>
          </div>
          <div className="flex items-center gap-2">
            <Link href="/login" className="rounded-lg px-3 py-2 text-sm text-slate-300 transition hover:text-white">
              Log in
            </Link>
            <a
              href={GITHUB_LOGIN_URL}
              className="flex items-center gap-2 rounded-lg bg-white px-3.5 py-2 text-sm font-semibold text-slate-900 transition hover:bg-slate-200"
            >
              <GithubMark size={15} /> Get started
            </a>
          </div>
        </nav>
      </header>

      {/* Hero */}
      <section className="relative mx-auto grid max-w-6xl items-center gap-14 px-6 pb-24 pt-16 lg:grid-cols-[1.05fr_1fr] lg:pt-24">
        <div className="animate-fade-up">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs text-slate-300">
            <span className="rounded-full bg-indigo-500 px-1.5 py-px text-[10px] font-semibold text-white">NEW</span>
            One-click GitHub setup, reviews for every repository
          </span>
          <h1 className="mt-6 text-5xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">
            <span className="text-gradient">AI code review</span>
            <br />
            <span className="text-white">for every pull request.</span>
          </h1>
          <p className="mt-6 max-w-lg text-lg leading-relaxed text-slate-400">
            CodeGuard reviews each pull request the moment it is opened: a quality score,
            security and bug findings pinned to the diff, and fixes you can apply in seconds.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-3">
            <a
              href={GITHUB_LOGIN_URL}
              className="group flex items-center gap-2.5 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-slate-900 shadow-xl shadow-indigo-950/40 transition hover:bg-slate-100"
            >
              <GithubMark size={18} />
              Continue with GitHub
              <Icon name="arrowRight" size={16} className="transition group-hover:translate-x-0.5" />
            </a>
            <Link
              href="/login?mode=register"
              className="rounded-xl border border-white/10 px-5 py-3 text-sm font-medium text-slate-200 transition hover:bg-white/5"
            >
              Sign up with email
            </Link>
          </div>
          <div className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-xs text-slate-500">
            {["No webhook setup", "Never writes to your code", "Open source, MIT"].map((t) => (
              <span key={t} className="flex items-center gap-1.5">
                <Icon name="check" size={13} className="text-emerald-400" strokeWidth={3} /> {t}
              </span>
            ))}
          </div>
        </div>
        <div className="relative">
          <ProductPreview />
        </div>
      </section>

      {/* Features */}
      <section id="features" className="relative mx-auto max-w-6xl scroll-mt-20 px-6 py-20">
        <div className="max-w-2xl">
          <p className="text-sm font-medium text-indigo-300">Features</p>
          <h2 className="mt-2 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            Everything a reviewer checks, on every push
          </h2>
          <p className="mt-4 text-slate-400">
            A fast first pass so human reviewers can focus on design and intent instead of
            catching the same mistakes again.
          </p>
        </div>
        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f) => (
            <div
              key={f.title}
              className="group relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.025] p-6 transition hover:border-white/20 hover:bg-white/[0.04]"
            >
              <div className={`mb-5 flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br to-transparent ring-1 ring-inset ring-white/10 ${f.accent}`}>
                <Icon name={f.icon} size={18} />
              </div>
              <h3 className="font-semibold text-slate-100">{f.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="relative mx-auto max-w-6xl scroll-mt-20 px-6 py-20">
        <div className="rounded-3xl border border-white/10 bg-gradient-to-br from-indigo-500/10 via-transparent to-fuchsia-500/5 p-8 sm:p-12">
          <p className="text-sm font-medium text-indigo-300">How it works</p>
          <h2 className="mt-2 text-3xl font-semibold tracking-tight text-white">Set up in under a minute</h2>
          <ol className="mt-10 grid gap-8 md:grid-cols-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="relative">
                <span className="flex h-10 w-10 items-center justify-center rounded-full border border-indigo-400/30 bg-indigo-500/15 font-semibold text-indigo-200">
                  {i + 1}
                </span>
                <h3 className="mt-5 font-semibold text-slate-100">{s.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-400">{s.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Security */}
      <section id="security" className="relative mx-auto max-w-6xl scroll-mt-20 px-6 py-20">
        <div className="grid gap-10 lg:grid-cols-2 lg:items-center">
          <div>
            <p className="text-sm font-medium text-indigo-300">Security</p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-white">Your code, handled carefully</h2>
            <p className="mt-4 text-slate-400">
              CodeGuard only reads pull requests. It never pushes, merges or edits files in your
              repositories, and you can turn reviews off per repository at any time.
            </p>
          </div>
          <ul className="grid gap-3 sm:grid-cols-2">
            {[
              ["HMAC-verified webhooks", "Forged events are rejected"],
              ["Encrypted tokens", "AES-256-GCM at rest"],
              ["Prompt-injection guard", "PR text is data, not instructions"],
              ["Strict output schema", "Malformed AI answers are never stored"],
            ].map(([t, d]) => (
              <li key={t} className="rounded-2xl border border-white/10 bg-white/[0.025] p-5">
                <Icon name="check" size={16} className="text-emerald-400" strokeWidth={3} />
                <p className="mt-3 text-sm font-medium text-slate-100">{t}</p>
                <p className="mt-1 text-xs text-slate-500">{d}</p>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* CTA */}
      <section className="relative mx-auto max-w-6xl px-6 pb-24 pt-8">
        <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#0b1122] px-8 py-14 text-center">
          <div className="pointer-events-none absolute left-1/2 top-0 h-64 w-[600px] -translate-x-1/2 rounded-full bg-indigo-600/25 blur-[90px]" />
          <h2 className="relative text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            Your next pull request, reviewed.
          </h2>
          <p className="relative mx-auto mt-4 max-w-md text-slate-400">
            Connect GitHub and open a pull request. That is all it takes.
          </p>
          <a
            href={GITHUB_LOGIN_URL}
            className="relative mt-8 inline-flex items-center gap-2.5 rounded-xl bg-white px-6 py-3 text-sm font-semibold text-slate-900 transition hover:bg-slate-100"
          >
            <GithubMark size={18} /> Continue with GitHub
          </a>
        </div>
      </section>

      <footer className="border-t border-white/5">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-6 py-8 text-sm text-slate-500 sm:flex-row">
          <Logo size="sm" />
          <div className="flex gap-6">
            <Link href="/privacy" className="hover:text-slate-300">Privacy</Link>
            <a href={REPO_URL} target="_blank" rel="noreferrer" className="hover:text-slate-300">GitHub</a>
            <Link href="/login" className="hover:text-slate-300">Log in</Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
