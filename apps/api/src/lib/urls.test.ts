import { afterEach, describe, expect, it, vi } from "vitest";
import { configuredPublicApiUrl, frontendUrl, githubCallbackUrl, publicFrontendUrl } from "./urls";

afterEach(() => {
  vi.unstubAllEnvs();
});

function clearUrlEnv() {
  for (const name of ["FRONTEND_URL", "GITHUB_CALLBACK_URL", "PUBLIC_API_URL", "RENDER_EXTERNAL_URL"]) {
    vi.stubEnv(name, "");
  }
}

describe("public URLs", () => {
  it("uses localhost defaults when nothing is set", () => {
    clearUrlEnv();
    expect(frontendUrl()).toBe("http://localhost:3000");
    expect(githubCallbackUrl()).toBe("http://localhost:4000/auth/github/callback");
    expect(configuredPublicApiUrl()).toBeNull();
    expect(publicFrontendUrl()).toBeNull();
  });

  it("derives the single-domain layout from RENDER_EXTERNAL_URL", () => {
    clearUrlEnv();
    vi.stubEnv("RENDER_EXTERNAL_URL", "https://codeguard.onrender.com/");
    expect(frontendUrl()).toBe("https://codeguard.onrender.com");
    expect(githubCallbackUrl()).toBe("https://codeguard.onrender.com/backend/auth/github/callback");
    expect(configuredPublicApiUrl()).toBe("https://codeguard.onrender.com");
    expect(publicFrontendUrl()).toBe("https://codeguard.onrender.com");
  });

  it("prefers explicit settings over the host's URL", () => {
    clearUrlEnv();
    vi.stubEnv("RENDER_EXTERNAL_URL", "https://codeguard.onrender.com");
    vi.stubEnv("FRONTEND_URL", "https://app.example.com/");
    vi.stubEnv("GITHUB_CALLBACK_URL", "https://api.example.com/auth/github/callback");
    vi.stubEnv("PUBLIC_API_URL", "https://api.example.com");
    expect(frontendUrl()).toBe("https://app.example.com");
    expect(githubCallbackUrl()).toBe("https://api.example.com/auth/github/callback");
    expect(configuredPublicApiUrl()).toBe("https://api.example.com");
  });
});
