# Security policy

## Reporting a vulnerability

Please **do not open a public issue** for security problems. Report them privately through
GitHub: **Security → Report a vulnerability** on this repository. Include the steps to
reproduce and the impact you expect. You should get a reply within a few days.

## Supported versions

Only the latest commit on `main` is supported.

## How CodeGuard protects data

- GitHub webhooks are verified with HMAC-SHA256 (constant-time comparison over the raw body)
  and deduplicated per delivery.
- GitHub OAuth tokens are encrypted at rest with AES-256-GCM.
- Passwords are hashed with bcrypt; password-reset tokens are stored only as SHA-256 hashes,
  expire after one hour and work once.
- Every query is scoped to the logged-in user; other users' resources return 404.
- Pull request content is treated as untrusted data in the AI prompt, and the AI's answer must
  pass a strict schema before anything is stored.
- Login, registration and password-reset endpoints are rate limited.

Pull request code is sent to an AI provider (OpenRouter) for review. See the in-app
privacy page (`/privacy`).
