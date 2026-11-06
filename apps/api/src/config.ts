import "dotenv/config";

// Fail fast with a clear message instead of crashing later inside a request.
export function checkEnv(required: string[]) {
  const missing = required.filter((name) => !process.env[name]);
  if (missing.length > 0) {
    console.error(`Missing required environment variables: ${missing.join(", ")}`);
    process.exit(1);
  }
  if ((process.env.JWT_SECRET ?? "").length < 16) {
    console.warn("Warning: JWT_SECRET is shorter than 16 characters, use a long random value");
  }
}
