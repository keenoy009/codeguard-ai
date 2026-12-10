# Contributing to CodeGuard AI

Thanks for your interest! Bug reports, ideas and pull requests are welcome.

## Getting started

1. Fork the repository and create a branch from `main`.
2. Follow [Run it locally](README.md#run-it-locally) to start the app.
3. Make your change. Keep pull requests small and focused on one thing.

## Before you open a pull request

Run the same checks as CI from the repository root:

```bash
npm run typecheck   # API type-check
npm test            # API tests (Vitest)
npm run build       # API production compile + web build
```

- Add or update tests next to the code you change (`*.test.ts` in `apps/api/src`).
- New API endpoints use `requireAuth`, scope every query to `req.userId` and return the
  `{ success, ... }` / `{ success: false, error: { code, message } }` envelope.
- Changing the AI output shape means updating the prompt and `reviewSchema` in `ai.ts`, the
  worker, the Prisma schema (with a migration) and the web types together.
- Code style: TypeScript, double quotes, semicolons, 2-space indent, comments that explain *why*.
- Commit messages follow [Conventional Commits](https://www.conventionalcommits.org/)
  (`feat:`, `fix:`, `docs:`, ...).

## Reporting security issues

Please don't open a public issue. See [SECURITY.md](SECURITY.md).
