"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { setToken } from "@/lib/api";
import { Logo } from "@/components/Icon";

// "Continue with GitHub" lands here. The API puts the session token in the URL fragment
// (#token=...), which browsers never send to any server; we store it and move on.
export default function GithubCallbackPage() {
  const router = useRouter();
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.hash.slice(1));
    const token = params.get("token");
    // Remove the token from the address bar and history right away
    window.history.replaceState(null, "", "/auth/callback");
    if (!token) {
      setFailed(true);
      router.replace("/login?error=github");
      return;
    }
    setToken(token);
    router.replace(params.get("new") ? "/dashboard?welcome=1" : "/dashboard?github=connected");
  }, [router]);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-6 px-6">
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <div className="absolute left-1/2 top-1/3 h-80 w-80 -translate-x-1/2 rounded-full bg-indigo-600/20 blur-[100px]" />
      </div>
      <Logo size="lg" />
      <div className="flex items-center gap-3 text-sm text-slate-300">
        <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-400/30 border-t-indigo-300" />
        {failed ? "Sign-in did not finish, taking you back..." : "Signing you in and turning on reviews..."}
      </div>
    </main>
  );
}
