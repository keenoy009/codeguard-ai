const TOKEN_KEY = "codeguard_token";

export function getToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string) {
  window.localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  window.localStorage.removeItem(TOKEN_KEY);
}

export class ApiError extends Error {
  code: string;
  status: number;

  constructor(code: string, message: string, status: number) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = getToken();
  const headers = new Headers(options.headers);

  if (options.body) headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);

  let res: Response;
  try {
    res = await fetch(`/backend${path}`, { ...options, headers });
  } catch {
    throw new ApiError("NETWORK_ERROR", "Cannot reach the server. Is the API running?", 0);
  }

  const data = await res.json().catch(() => null);

  if (!res.ok || data?.success === false) {
    const code = data?.error?.code ?? "REQUEST_FAILED";

    // An expired or invalid token means the user must log in again
    if (res.status === 401 && token && code !== "INVALID_CREDENTIALS") {
      clearToken();
      window.location.href = "/login";
    }

    throw new ApiError(code, data?.error?.message ?? "Something went wrong", res.status);
  }

  return data as T;
}