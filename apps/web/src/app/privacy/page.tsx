import Link from "next/link";

export const metadata = { title: "Privacy - CodeGuard AI" };

const SECTIONS: { title: string; body: string[] }[] = [
  {
    title: "What CodeGuard reads",
    body: [
      "When a pull request is opened or updated in a repository where you turned on reviews, CodeGuard reads the pull request title, description and the changed code (the diff) through your connected GitHub account.",
    ],
  },
  {
    title: "Where your code goes",
    body: [
      "The diff is sent to an AI model provider (OpenRouter and the model provider behind it) to produce the review. Do not turn on reviews for repositories whose code you are not allowed to share with a third-party AI service.",
      "Passwords, tokens and environment secrets are never sent to the AI. Code that already contains secrets will be, because it is part of the diff, so keep secrets out of your commits.",
    ],
  },
  {
    title: "What CodeGuard stores",
    body: [
      "Your name, email and a salted hash of your password. Your GitHub access tokens, stored encrypted. The review results: scores, summaries and findings, which can quote short pieces of your code.",
      "The code diff itself is fetched when needed and is not kept as a copy.",
    ],
  },
  {
    title: "Your control",
    body: [
      "You can turn reviews off for any repository, which removes the webhook CodeGuard added to GitHub. You can disconnect GitHub, export all of your data, or delete your account (Settings). Deleting your account removes your reviews and findings and the webhooks CodeGuard created.",
    ],
  },
  {
    title: "Not a guarantee",
    body: [
      "AI findings are suggestions. They can be wrong or miss real problems, and CodeGuard is not a complete security scanner. Always verify findings before acting on them.",
    ],
  },
];

export default function PrivacyPage() {
  return (
    <main className="mx-auto max-w-2xl px-4 py-12">
      <Link href="/login" className="text-xs text-slate-500 hover:text-slate-300">
        &larr; Back
      </Link>
      <h1 className="mt-4 text-3xl font-semibold text-white">Privacy</h1>
      <p className="mt-2 text-sm text-slate-400">How CodeGuard AI handles your code and data.</p>

      <div className="mt-8 space-y-7">
        {SECTIONS.map((s) => (
          <section key={s.title}>
            <h2 className="text-base font-semibold text-slate-100">{s.title}</h2>
            {s.body.map((p) => (
              <p key={p} className="mt-2 text-sm leading-relaxed text-slate-300">
                {p}
              </p>
            ))}
          </section>
        ))}
      </div>
    </main>
  );
}
