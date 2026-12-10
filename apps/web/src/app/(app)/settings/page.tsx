"use client";

import { FormEvent, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { apiFetch, clearToken, ApiError } from "@/lib/api";
import { PROFILE_EVENT, Profile, displayName, initials } from "@/lib/user";
import { useSession } from "@/lib/session";
import { toast } from "@/lib/toast";
import { GithubMark, Icon } from "@/components/Icon";

type TabKey = "profile" | "security" | "github" | "data";
type Notice = { tone: "ok" | "error"; text: string } | null;

const TABS: { key: TabKey; label: string; hint: string }[] = [
  { key: "profile", label: "Profile", hint: "Your name and email" },
  { key: "security", label: "Security", hint: "Password" },
  { key: "github", label: "GitHub", hint: "Connection and automatic reviews" },
  { key: "data", label: "Data & account", hint: "Export, sign out, delete" },
];

const BANNERS: Record<string, { tone: "ok" | "error"; text: string }> = {
  connected: { tone: "ok", text: "GitHub connected. Reviews are being turned on for your repositories." },
  already_linked: {
    tone: "error",
    text: "That GitHub account is already linked to another CodeGuard account.",
  },
  error: { tone: "error", text: "Could not connect GitHub. Please try again." },
  denied: { tone: "error", text: "You cancelled on GitHub. Press Connect GitHub to try again." },
  expired: { tone: "error", text: "The connection took too long. Please press Connect GitHub again." },
  config: {
    tone: "error",
    text: "GitHub refused this server's credentials. The site owner needs to fix the GitHub OAuth settings.",
  },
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

// Accessible on/off switch
function Toggle({
  checked,
  disabled,
  onChange,
  label,
}: {
  checked: boolean;
  disabled?: boolean;
  onChange: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition disabled:opacity-50 ${
        checked ? "bg-gradient-to-r from-indigo-500 to-violet-500" : "bg-white/10"
      }`}
    >
      <span
        className={`inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-[22px]" : "translate-x-0.5"
        }`}
      />
    </button>
  );
}

function SettingRow({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-start justify-between gap-6 py-4">
      <div>
        <p className="text-sm font-medium text-slate-100">{title}</p>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">{description}</p>
      </div>
      {children}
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

  const { github, syncing, syncRepos, reloadGithub, connectGithub: startConnect } = useSession();
  const [githubNotice, setGithubNotice] = useState<Notice>(null);
  const [connecting, setConnecting] = useState(false);
  const [savingAuto, setSavingAuto] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  const [savingComment, setSavingComment] = useState(false);

  const [exporting, setExporting] = useState(false);
  const [dataNotice, setDataNotice] = useState<Notice>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteEmail, setDeleteEmail] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleteNotice, setDeleteNotice] = useState<Notice>(null);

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
  }, []);

  async function toggleComment() {
    if (!profile) return;
    const next = !profile.commentOnPrs;
    setSavingComment(true);
    setGithubNotice(null);
    try {
      await apiFetch("/api/me", { method: "PATCH", body: JSON.stringify({ commentOnPrs: next }) });
      setProfile({ ...profile, commentOnPrs: next });
      toast.success(next ? "PR comments turned on" : "PR comments turned off");
    } catch (err) {
      setGithubNotice({ tone: "error", text: errorText(err, "Could not save this setting") });
    } finally {
      setSavingComment(false);
    }
  }

  async function toggleAutoReview() {
    if (!profile) return;
    const next = !profile.autoReviewAll;
    setSavingAuto(true);
    setGithubNotice(null);
    try {
      await apiFetch("/api/me", { method: "PATCH", body: JSON.stringify({ autoReviewAll: next }) });
      setProfile({ ...profile, autoReviewAll: next });
      toast.success(
        next ? "Automatic reviews on" : "Automatic reviews off",
        next
          ? "Every repository you administer will be reviewed, including new ones."
          : "Repositories that already have reviews keep them. New ones are not added."
      );
      if (next) setTimeout(() => reloadGithub(), 1500);
    } catch (err) {
      setGithubNotice({ tone: "error", text: errorText(err, "Could not save this setting") });
    } finally {
      setSavingAuto(false);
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
      setProfile((p) => (p ? { ...p, hasPassword: true } : p));
      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");
      setPasswordNotice({ tone: "ok", text: profile?.hasPassword ? "Password changed." : "Password set. You can now also log in with your email." });
    } catch (err) {
      setPasswordNotice({ tone: "error", text: errorText(err, "Could not change your password") });
    } finally {
      setSavingPassword(false);
    }
  }

  async function connectGithub() {
    setConnecting(true);
    setGithubNotice(null);
    await startConnect();
    setConnecting(false);
  }

  async function disconnectGithub() {
    setDisconnecting(true);
    setGithubNotice(null);
    try {
      await apiFetch("/auth/github", { method: "DELETE" });
      setConfirmDisconnect(false);
      toast.success("GitHub disconnected", "Your existing reviews are kept.");
      reloadGithub();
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
        body: JSON.stringify({ password: deletePassword, confirmEmail: deleteEmail }),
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

  const connected = !!github?.connected && !github.needsReconnect;

  // One card: not connected -> one button; connected -> what is reviewed and two switches
  function renderGithubTab() {
    if (!github) {
      return (
        <section className="rounded-2xl border border-white/10 bg-white/[0.03] p-6">
          <div className="skeleton h-14 w-14 rounded-full" />
          <div className="skeleton mt-4 h-4 w-48" />
          <div className="skeleton mt-2 h-3 w-72" />
        </section>
      );
    }

    if (!connected) {
      return (
        <section className="relative overflow-hidden rounded-2xl border border-white/10 bg-gradient-to-br from-indigo-500/10 via-white/[0.02] to-transparent p-8">
          <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-indigo-500/20 blur-3xl" />
          <div className="relative flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-slate-900 shadow-xl">
            <GithubMark size={30} />
          </div>
          <h2 className="relative mt-6 text-xl font-semibold text-white">
            {github.needsReconnect ? "Reconnect GitHub" : "Connect GitHub"}
          </h2>
          <p className="relative mt-2 max-w-lg text-sm leading-relaxed text-slate-400">
            {github.needsReconnect
              ? "GitHub access expired. Reconnect to keep reviewing pull requests."
              : "Press the button, approve access on GitHub, and you are done. CodeGuard turns on reviews for every repository you administer, and each new pull request is reviewed automatically."}
          </p>
          <ol className="relative mt-6 grid max-w-xl gap-3 sm:grid-cols-3">
            {["Approve on GitHub", "Reviews turn on", "Open a pull request"].map((step, i) => (
              <li key={step} className="flex items-center gap-2.5 text-xs text-slate-300">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white/10 font-semibold">
                  {i + 1}
                </span>
                {step}
              </li>
            ))}
          </ol>
          <button
            onClick={connectGithub}
            disabled={connecting}
            className="relative mt-8 flex items-center gap-2.5 rounded-xl bg-white px-5 py-3 text-sm font-semibold text-slate-900 shadow-lg transition hover:bg-slate-200 disabled:opacity-60"
          >
            {connecting ? (
              <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-400 border-t-slate-900" />
            ) : (
              <GithubMark size={18} />
            )}
            {connecting ? "Opening GitHub..." : github.needsReconnect ? "Reconnect GitHub" : "Connect GitHub"}
          </button>
          {githubNotice && (
            <div className="relative mt-5">
              <NoticeBar notice={githubNotice} />
            </div>
          )}
          <p className="relative mt-6 text-xs leading-relaxed text-slate-500">
            CodeGuard only reads pull requests and adds a webhook. It never pushes or edits code.
            Revoke access any time under GitHub Settings, Applications.
          </p>
        </section>
      );
    }

    const active = github.activeRepos ?? 0;
    return (
      <>
        <section className="rounded-2xl border border-white/10 bg-gradient-to-b from-white/[0.06] to-white/[0.015] p-6">
          <div className="flex flex-wrap items-center gap-4">
            {github.avatarUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={github.avatarUrl} alt="" className="h-14 w-14 rounded-full ring-2 ring-white/10" />
            ) : (
              <div className="flex h-14 w-14 items-center justify-center rounded-full bg-white/5 ring-2 ring-white/10">
                <GithubMark size={26} />
              </div>
            )}
            <div className="min-w-0 flex-1">
              <p className="flex items-center gap-2 text-base font-semibold text-white">
                @{github.login}
                <span className="rounded-full bg-emerald-500/15 px-2 py-0.5 text-[11px] font-medium text-emerald-300">
                  Connected
                </span>
              </p>
              <p className="mt-1 flex items-center gap-2 text-sm text-slate-400">
                {syncing ? (
                  <>
                    <span className="h-3 w-3 animate-spin rounded-full border-2 border-indigo-300/30 border-t-indigo-300" />
                    Turning on reviews for your repositories...
                  </>
                ) : (
                  <>
                    Reviewing <span className="font-medium text-slate-100">{active}</span>{" "}
                    {active === 1 ? "repository" : "repositories"} automatically
                    {(github.pausedRepos ?? 0) > 0 && (
                      <span className="text-slate-500">· {github.pausedRepos} turned off</span>
                    )}
                  </>
                )}
              </p>
            </div>
            <div className="flex gap-2">
              <button
                onClick={() => syncRepos({ force: true })}
                disabled={syncing}
                className={`${secondaryButton} flex items-center gap-2`}
              >
                <Icon name="refresh" size={14} className={syncing ? "animate-spin" : ""} />
                Sync now
              </button>
              <a href="/repositories" className={`${secondaryButton} flex items-center gap-2`}>
                Manage
                <Icon name="arrowRight" size={14} />
              </a>
            </div>
          </div>

          <div className="mt-6 divide-y divide-white/10 border-t border-white/10">
            <SettingRow
              title="Review all my repositories automatically"
              description="Turns on reviews for every repository you administer, and for new ones as you create them. Repositories you turn off stay off."
            >
              <Toggle
                label="Review all my repositories automatically"
                checked={profile?.autoReviewAll ?? true}
                disabled={!profile || savingAuto}
                onChange={toggleAutoReview}
              />
            </SettingRow>
            <SettingRow
              title="Comment on pull requests"
              description="Post one summary comment on each pull request (as your GitHub account), edited on every new push."
            >
              <Toggle
                label="Comment on pull requests"
                checked={profile?.commentOnPrs ?? false}
                disabled={!profile || savingComment}
                onChange={toggleComment}
              />
            </SettingRow>
          </div>

          {githubNotice && (
            <div className="mt-4">
              <NoticeBar notice={githubNotice} />
            </div>
          )}
        </section>

        <Panel danger title="Disconnect GitHub" description="New pull requests stop being reviewed. Your existing reviews stay.">
          {!confirmDisconnect ? (
            <button onClick={() => setConfirmDisconnect(true)} className={secondaryButton}>
              Disconnect GitHub
            </button>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <button onClick={disconnectGithub} disabled={disconnecting} className={dangerButton}>
                {disconnecting ? "Disconnecting..." : "Yes, disconnect"}
              </button>
              <button onClick={() => setConfirmDisconnect(false)} className={secondaryButton}>
                Cancel
              </button>
            </div>
          )}
        </Panel>
      </>
    );
  }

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
              title={profile && !profile.hasPassword ? "Set a password" : "Change password"}
              description={
                profile && !profile.hasPassword
                  ? "You signed up with GitHub. Set a password to also log in with your email."
                  : "Use at least 8 characters. A longer password is stronger."
              }
            >
              <form onSubmit={changePassword} className="max-w-md space-y-4">
                {profile?.hasPassword !== false && (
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
                )}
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
                  {savingPassword ? "Saving..." : profile?.hasPassword === false ? "Set password" : "Update password"}
                </button>
                <p className="text-xs text-slate-500">
                  Changing your password does not sign out other devices. Their sessions end on
                  their own within 7 days.
                </p>
              </form>
            </Panel>
          )}

          {tab === "github" && renderGithubTab()}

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
                    {profile?.hasPassword === false ? (
                      <Field label={`Type ${profile.email} to confirm`}>
                        <input
                          value={deleteEmail}
                          onChange={(e) => setDeleteEmail(e.target.value)}
                          autoComplete="off"
                          required
                          className={inputClass}
                        />
                      </Field>
                    ) : (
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
                    )}
                    <NoticeBar notice={deleteNotice} />
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={
                          deleting ||
                          (profile?.hasPassword === false
                            ? deleteEmail.trim().toLowerCase() !== profile.email
                            : !deletePassword)
                        }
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