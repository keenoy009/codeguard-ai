"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, clearToken, ApiError } from "@/lib/api";
import { PROFILE_EVENT, Profile, displayName, initials } from "@/lib/user";

interface GithubStatus {
  connected: boolean;
  login: string | null;
  avatarUrl: string | null;
  needsReconnect: boolean;
}

type TabKey = "profile" | "security" | "github" | "data";
type Notice = { tone: "ok" | "error"; text: string } | null;

const TABS: { key: TabKey; label: string; hint: string }[] = [
  { key: "profile", label: "Profile", hint: "Your name and email" },
  { key: "security", label: "Security", hint: "Password" },
  { key: "github", label: "GitHub", hint: "Connection and webhook" },
  { key: "data", label: "Data & account", hint: "Export, sign out, delete" },
];

const BANNERS: Record<string, { tone: "ok" | "error"; text: string }> = {
  connected: { tone: "ok", text: "GitHub connected." },
  already_linked: {
    tone: "error",
    text: "That GitHub account is already linked to another CodeGuard account.",
  },
  error: { tone: "error", text: "Could not connect GitHub. Please try again." },
};

const inputClass =
  "w-full rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-slate-100 placeholder-slate-500 outline-none transition focus:border-indigo-400/60 focus:bg-white/10 disabled:cursor-not-allowed disabled:opacity-50";
const primaryButton =
  "rounded-xl bg-gradient-to-r from-indigo-500 to-violet-600 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-indigo-900/40 transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50";
const secondaryButton =
  "rounded-xl border border-white/10 px-4 py-2 text-sm text-slate-200 transition hover:bg-white/5 disabled:cursor-not-allowed disabled:opacity-50";
const dangerButton =
  "rounded-xl bg-red-500/90 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-500 disabled:cursor-not-allowed disabled:opacity-50";

function errorText(err: unknown, fallback: string): string {
  return err instanceof ApiError ? err.message : fallback;
}

function Panel({
  title,
  description,
  danger = false,
  children,
}: {
  title: string;
  description?: string;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section
      className={`rounded-2xl border p-6 shadow-xl shadow-black/20 ${
        danger
          ? "border-red-500/30 bg-gradient-to-b from-red-500/[0.07] to-transparent"
          : "border-white/10 bg-gradient-to-b from-white/[0.06] to-white/[0.015]"
      }`}
    >
      <h2 className={`text-base font-semibold ${danger ? "text-red-300" : "text-slate-100"}`}>
        {title}
      </h2>
      {description && <p className="mt-1 text-sm text-slate-400">{description}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

function NoticeBar({ notice }: { notice: Notice }) {
  if (!notice) return null;
  const tone =
    notice.tone === "ok"
      ? "border-emerald-400/30 bg-emerald-400/10 text-emerald-200"
      : "border-red-500/30 bg-red-500/10 text-red-300";
  return (
    <p role="status" className={`rounded-xl border px-4 py-2.5 text-sm ${tone}`}>
      {notice.text}
    </p>
  );
}

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-medium text-slate-400">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block text-xs text-slate-500">{hint}</span>}
    </label>
  );
}

function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard can be blocked by the browser; nothing else to do
    }
  }

  return (
    <div className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/30 px-4 py-2.5">
      <div className="min-w-0">
        <p className="text-[11px] uppercase tracking-wide text-slate-500">{label}</p>
        <p className="truncate font-mono text-sm text-slate-200">{value}</p>
      </div>
      <button
        type="button"
        onClick={copy}
        className="shrink-0 rounded-lg border border-white/10 px-3 py-1 text-xs text-slate-300 transition hover:bg-white/10"
      >
        {copied ? "Copied" : "Copy"}
      </button>
    </div>
  );
}

export default function SettingsPage() {
  const router = useRouter();
  const [tab, setTab] = useState<TabKey>("profile");
  const [banner, setBanner] = useState<Notice>(null);

  const [profile, setProfile] = useState<Profile | null>(null);
  const [nameDraft, setNameDraft] = useState("");
  const [savingName, setSavingName] = useState(false);
  const [profileNotice, setProfileNotice] = useState<Notice>(null);

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [savingPassword, setSavingPassword] = useState(false);
  const [passwordNotice, setPasswordNotice] = useState<Notice>(null);

  const [github, setGithub] = useState<GithubStatus | null>(null);
  const [githubNotice, setGithubNotice] = useState<Notice>(null);
  const [connecting, setConnecting] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  const [savingComment, setSavingComment] = useState(false);

  const [exporting, setExporting] = useState(false);
  const [dataNotice, setDataNotice] = useState<Notice>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteNotice, setDeleteNotice] = useState<Notice>(null);

  function loadGithub() {
    apiFetch<GithubStatus>("/auth/github/status")
      .then(setGithub)
      .catch((err) =>
        setGithubNotice({ tone: "error", text: errorText(err, "Could not check GitHub") })
      );
  }

  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const wantedTab = query.get("tab");
    if (wantedTab && TABS.some((t) => t.key === wantedTab)) {
      setTab(wantedTab as TabKey);
      window.history.replaceState(null, "", "/settings");
    }
    const result = query.get("github");
    if (result && BANNERS[result]) {
      setBanner(BANNERS[result]);
      setTab("github");
      window.history.replaceState(null, "", "/settings");
    }

    apiFetch<Profile>("/api/me")
      .then((p) => {
        setProfile(p);
        setNameDraft(p.name ?? "");
      })
      .catch((err) =>
        setProfileNotice({ tone: "error", text: errorText(err, "Could not load your profile") })
      );

    loadGithub();
  }, []);

  async function toggleComment() {
    if (!profile) return;
    const next = !profile.commentOnPrs;
    setSavingComment(true);
    setGithubNotice(null);
    try {
      await apiFetch("/api/me", { method: "PATCH", body: JSON.stringify({ commentOnPrs: next }) });
      setProfile({ ...profile, commentOnPrs: next });
    } catch (err) {
      setGithubNotice({ tone: "error", text: errorText(err, "Could not save this setting") });
    } finally {
      setSavingComment(false);
    }
  }

  async function saveName(e: FormEvent) {
    e.preventDefault();
    setSavingName(true);
    setProfileNotice(null);
    try {
      const data = await apiFetch<{ name: string }>("/api/me", {
        method: "PATCH",
        body: JSON.stringify({ name: nameDraft }),
      });
      setProfile((p) => (p ? { ...p, name: data.name } : p));
      setNameDraft(data.name);
      window.dispatchEvent(new Event(PROFILE_EVENT));
      setProfileNotice({ tone: "ok", text: "Profile updated." });
    } catch (err) {
      setProfileNotice({ tone: "error", text: errorText(err, "Could not save your name") });
    } finally {
      setSavingName(false);
    }
  }

  async function changePassword(e: FormEvent) {
    e.preventDefault();
    setPasswordNotice(null);

    if (newPassword.length < 8) {
      setPasswordNotice({ tone: "error", text: "New password must be at least 8 characters." });
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordNotice({ tone: "error", text: "The new passwords do not match." });
      return;
    }

    setSavingPassword(true);
    try {
      await apiFetch("/api/me/password", {
        method: "POST",
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordNotice({ tone: "ok", text: "Password changed." });
    } catch (err) {
      setPasswordNotice({ tone: "error", text: errorText(err, "Could not change your password") });
    } finally {
      setSavingPassword(false);
    }
  }

  async function connectGithub() {
    setConnecting(true);
    setGithubNotice(null);
    try {
      const data = await apiFetch<{ url: string }>("/auth/github/url");
      window.location.href = data.url;
    } catch (err) {
      setGithubNotice({ tone: "error", text: errorText(err, "Could not start the connection") });
      setConnecting(false);
    }
  }

  async function disconnectGithub() {
    setDisconnecting(true);
    setGithubNotice(null);
    try {
      await apiFetch("/auth/github", { method: "DELETE" });
      setConfirmDisconnect(false);
      setGithubNotice({ tone: "ok", text: "GitHub disconnected." });
      loadGithub();
    } catch (err) {
      setGithubNotice({ tone: "error", text: errorText(err, "Could not disconnect GitHub") });
    } finally {
      setDisconnecting(false);
    }
  }

  async function exportData() {
    setExporting(true);
    setDataNotice(null);
    try {
      const data = await apiFetch<{ export: unknown }>("/api/me/export");
      const blob = new Blob([JSON.stringify(data.export, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = "codeguard-export.json";
      link.click();
      URL.revokeObjectURL(url);
      setDataNotice({ tone: "ok", text: "Your data was downloaded." });
    } catch (err) {
      setDataNotice({ tone: "error", text: errorText(err, "Could not export your data") });
    } finally {
      setExporting(false);
    }
  }

  async function deleteAccount(e: FormEvent) {
    e.preventDefault();
    setDeleting(true);
    setDeleteNotice(null);
    try {
      await apiFetch("/api/me", {
        method: "DELETE",
        body: JSON.stringify({ password: deletePassword }),
      });
      clearToken();
      router.replace("/login");
    } catch (err) {
      setDeleteNotice({ tone: "error", text: errorText(err, "Could not delete your account") });
      setDeleting(false);
    }
  }

  function signOut() {
    clearToken();
    router.replace("/login");
  }

  const fullName = profile ? displayName(profile.name, profile.email) : "";
  const memberSince = profile
    ? new Date(profile.createdAt).toLocaleDateString(undefined, {
        year: "numeric",
        month: "long",
        day: "numeric",
      })
    : "";
  const nameChanged = nameDraft.trim() !== (profile?.name ?? "");

  const githubLabel = !github?.connected
    ? "Connect GitHub"
    : github.needsReconnect
      ? "Reconnect GitHub"
      : "Reconnect";

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-6">
        <h1 className="text-2xl font-semibold tracking-tight text-white">Settings</h1>
        <p className="mt-1 text-sm text-slate-400">
          Manage your profile, security and connected services.
        </p>
      </div>

      {banner && (
        <div className="mb-4">
          <NoticeBar notice={banner} />
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-[220px_1fr]">
        <nav className="flex gap-2 overflow-x-auto lg:flex-col lg:overflow-visible">
          {TABS.map((t) => (
            <button
              key={t.key}
              onClick={() => setTab(t.key)}
              className={`shrink-0 rounded-xl px-4 py-2.5 text-left transition ${
                tab === t.key
                  ? "bg-indigo-500/15 ring-1 ring-inset ring-indigo-400/30"
                  : "hover:bg-white/5"
              }`}
            >
              <span
                className={`block text-sm font-medium ${
                  tab === t.key ? "text-indigo-100" : "text-slate-300"
                }`}
              >
                {t.label}
              </span>
              <span className="hidden text-xs text-slate-500 lg:block">{t.hint}</span>
            </button>
          ))}
        </nav>

        <div className="min-w-0 space-y-5">
          {tab === "profile" && (
            <>
              <Panel title="Profile" description="How you appear in CodeGuard AI.">
                <div className="mb-6 flex items-center gap-4">
                  <div className="flex h-16 w-16 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-violet-600 text-xl font-semibold text-white shadow-lg shadow-indigo-900/40">
                    {profile ? initials(fullName) : "..."}
                  </div>
                  <div>
                    <p className="text-lg font-semibold text-white">{fullName || "Loading..."}</p>
                    {profile && (
                      <p className="text-sm text-slate-400">Member since {memberSince}</p>
                    )}
                  </div>
                </div>

                <form onSubmit={saveName} className="space-y-4">
                  <Field label="Full name">
                    <input
                      value={nameDraft}
                      onChange={(e) => setNameDraft(e.target.value)}
                      placeholder="Your name"
                      maxLength={80}
                      required
                      className={inputClass}
                    />
                  </Field>
                  <Field label="Email" hint="Email cannot be changed yet.">
                    <input value={profile?.email ?? ""} disabled className={inputClass} />
                  </Field>
                  <NoticeBar notice={profileNotice} />
                  <button
                    type="submit"
                    disabled={savingName || !nameChanged || !nameDraft.trim()}
                    className={primaryButton}
                  >
                    {savingName ? "Saving..." : "Save changes"}
                  </button>
                </form>
              </Panel>
            </>
          )}

          {tab === "security" && (
            <Panel
              title="Change password"
              description="Use at least 8 characters. A longer password is stronger."
            >
              <form onSubmit={changePassword} className="max-w-md space-y-4">
                <Field label="Current password">
                  <input
                    type="password"
                    value={currentPassword}
                    onChange={(e) => setCurrentPassword(e.target.value)}
                    autoComplete="current-password"
                    required
                    className={inputClass}
                  />
                </Field>
                <Field label="New password">
                  <input
                    type="password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    autoComplete="new-password"
                    required
                    className={inputClass}
                  />
                </Field>
                <Field label="Confirm new password">
                  <input
                    type="password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    autoComplete="new-password"
                    required
                    className={inputClass}
                  />
                </Field>
                <NoticeBar notice={passwordNotice} />
                <button type="submit" disabled={savingPassword} className={primaryButton}>
                  {savingPassword ? "Updating..." : "Update password"}
                </button>
                <p className="text-xs text-slate-500">
                  Changing your password does not sign out other devices. Their sessions end on
                  their own after at most one hour.
                </p>
              </form>
            </Panel>
          )}

          {tab === "github" && (
            <>
              <Panel
                title="GitHub connection"
                description="CodeGuard uses this to read your pull requests."
              >
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-4">
                    {github?.avatarUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={github.avatarUrl}
                        alt=""
                        className="h-14 w-14 rounded-full ring-2 ring-white/10"
                      />
                    ) : (
                      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-white/5 text-slate-500 ring-2 ring-white/10">
                        <svg width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M12 .5a11.5 11.5 0 0 0-3.64 22.4c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.18 1.76 1.18 1.02 1.75 2.68 1.24 3.33.95.1-.74.4-1.24.72-1.53-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.28 1.18-3.09-.12-.29-.51-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.18 1.83 1.18 3.09 0 4.42-2.7 5.4-5.27 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5z" />
                        </svg>
                      </div>
                    )}
                    <div>
                      {!github && <p className="text-sm text-slate-500">Checking...</p>}
                      {github && !github.connected && (
                        <>
                          <p className="text-sm font-medium text-slate-200">Not connected</p>
                          <p className="text-xs text-slate-500">
                            Connect GitHub so CodeGuard can review your pull requests.
                          </p>
                        </>
                      )}
                      {github?.connected && !github.needsReconnect && (
                        <>
                          <p className="flex items-center gap-2 text-sm font-medium text-slate-100">
                            <span className="h-2 w-2 rounded-full bg-emerald-400" />
                            Connected{github.login ? ` as ${github.login}` : ""}
                          </p>
                          <p className="text-xs text-slate-500">
                            The connection renews itself automatically.
                          </p>
                        </>
                      )}
                      {github?.connected && github.needsReconnect && (
                        <>
                          <p className="flex items-center gap-2 text-sm font-medium text-amber-200">
                            <span className="h-2 w-2 rounded-full bg-amber-400" />
                            Connection expired
                          </p>
                          <p className="text-xs text-slate-500">
                            Reconnect to keep reviews working.
                          </p>
                        </>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={connectGithub}
                      disabled={connecting || !github}
                      className={github?.connected && !github.needsReconnect ? secondaryButton : primaryButton}
                    >
                      {connecting ? "Opening GitHub..." : githubLabel}
                    </button>
                    {github?.connected && (
                      <button
                        onClick={() => setConfirmDisconnect(true)}
                        className={secondaryButton}
                      >
                        Disconnect
                      </button>
                    )}
                  </div>
                </div>

                {confirmDisconnect && (
                  <div className="mt-5 rounded-xl border border-amber-400/30 bg-amber-400/10 p-4">
                    <p className="text-sm text-amber-100">
                      Disconnect GitHub? New pull requests will not be reviewed until you connect
                      again. Your existing reviews stay.
                    </p>
                    <div className="mt-3 flex gap-2">
                      <button
                        onClick={disconnectGithub}
                        disabled={disconnecting}
                        className={dangerButton}
                      >
                        {disconnecting ? "Disconnecting..." : "Yes, disconnect"}
                      </button>
                      <button onClick={() => setConfirmDisconnect(false)} className={secondaryButton}>
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {githubNotice && (
                  <div className="mt-5">
                    <NoticeBar notice={githubNotice} />
                  </div>
                )}

                <div className="mt-6 grid gap-4 border-t border-white/10 pt-5 sm:grid-cols-2">
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      What CodeGuard does
                    </p>
                    <ul className="mt-2 space-y-1.5 text-sm text-slate-300">
                      <li>Reads pull request code and changed files</li>
                      <li>Receives a webhook when a pull request changes</li>
                      <li>Never edits or pushes to your repositories</li>
                    </ul>
                  </div>
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                      Permission note
                    </p>
                    <p className="mt-2 text-sm leading-relaxed text-slate-400">
                      GitHub&apos;s <code className="text-slate-300">repo</code> permission is the
                      one that allows reading private repositories, and it also covers write
                      access. CodeGuard only reads. To revoke access at any time, remove the app
                      under GitHub Settings, Applications.
                    </p>
                  </div>
                </div>
              </Panel>

              <Panel
                title="Comment on pull requests"
                description="Post the review summary on the pull request itself, so your team sees it without opening CodeGuard."
              >
                <label className="flex items-center justify-between gap-4">
                  <span className="text-sm text-slate-300">
                    Post (and update) one summary comment per pull request
                  </span>
                  <input
                    type="checkbox"
                    checked={profile?.commentOnPrs ?? false}
                    disabled={!profile || savingComment}
                    onChange={toggleComment}
                    className="h-5 w-5 accent-indigo-500"
                  />
                </label>
                <p className="mt-3 text-xs leading-relaxed text-slate-500">
                  Off by default. The comment is posted as your GitHub account and is edited on every
                  new push instead of adding a new one.
                </p>
              </Panel>

              <Panel
                title="Turn on reviews"
                description="No webhook setup needed: CodeGuard adds it to GitHub for you."
              >
                <p className="text-sm leading-relaxed text-slate-300">
                  Open{" "}
                  <a href="/repositories" className="text-indigo-300 underline underline-offset-2">
                    Repositories
                  </a>{" "}
                  and press <span className="font-medium text-slate-100">Enable reviews</span> on a
                  repository. After that, every pull request that is opened, reopened, or updated
                  with new commits is reviewed automatically. You need admin access to the
                  repository.
                </p>
                <p className="mt-3 text-xs leading-relaxed text-slate-500">
                  Prefer to do it by hand? Add a webhook at{" "}
                  <span className="font-mono">/api/webhooks/github</span> on your API&apos;s public
                  address, content type JSON, Pull requests events, with the server&apos;s webhook
                  secret.
                </p>
              </Panel>
            </>
          )}

          {tab === "data" && (
            <>
              <Panel
                title="Your data"
                description="Download everything CodeGuard stores about you: your profile, repositories, pull requests, reviews and findings. Passwords and tokens are never included."
              >
                <div className="space-y-4">
                  <NoticeBar notice={dataNotice} />
                  <button onClick={exportData} disabled={exporting} className={secondaryButton}>
                    {exporting ? "Preparing..." : "Download my data (JSON)"}
                  </button>
                </div>
              </Panel>

              <Panel title="Session" description="Sign out of CodeGuard AI on this device.">
                <button onClick={signOut} className={secondaryButton}>
                  Sign out
                </button>
              </Panel>

              <Panel
                danger
                title="Delete account"
                description="Permanently deletes your account and every review, finding and repository record. This cannot be undone."
              >
                {!confirmDelete ? (
                  <button onClick={() => setConfirmDelete(true)} className={dangerButton}>
                    Delete my account
                  </button>
                ) : (
                  <form onSubmit={deleteAccount} className="max-w-md space-y-4">
                    <Field label="Enter your password to confirm">
                      <input
                        type="password"
                        value={deletePassword}
                        onChange={(e) => setDeletePassword(e.target.value)}
                        autoComplete="current-password"
                        required
                        className={inputClass}
                      />
                    </Field>
                    <NoticeBar notice={deleteNotice} />
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={deleting || !deletePassword}
                        className={dangerButton}
                      >
                        {deleting ? "Deleting..." : "Permanently delete"}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDelete(false);
                          setDeletePassword("");
                          setDeleteNotice(null);
                        }}
                        className={secondaryButton}
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </Panel>
            </>
          )}
        </div>
      </div>
    </div>
  );
}