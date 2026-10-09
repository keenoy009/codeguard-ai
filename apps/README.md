# CodeGuard AI 🛡️

**AI-Powered GitHub Pull Request Review Tool — Work in Progress**

CodeGuard AI is a developer tool designed to analyze GitHub pull requests and identify potential bugs, security vulnerabilities, performance issues, and code-quality problems using AI.

The project follows an event-driven architecture in which GitHub pull request events initiate a review workflow. The current implementation focuses on the backend foundation, authentication, GitHub integration, and secure webhook ingestion.

> **Project status:** Backend foundation and GitHub integration implemented. Background processing, AI-powered reviews, and the frontend dashboard are planned.

## 🎯 Project Goals

- Automate code review workflows for GitHub pull requests.
- Identify potential bugs, security vulnerabilities, and performance issues.
- Provide structured findings with severity levels and explanations.
- Help developers understand code changes and improve code quality.
- Present review results through a centralized dashboard.

## ✅ Implemented Features

### 1. Backend API
- Node.js and Express backend written in TypeScript.
- npm Workspaces monorepo structure.
- Health-check endpoint.
- Development workflow with automatic server reload.

### 2. Authentication and Authorization
- User registration and login.
- Password hashing using bcrypt.
- JWT-based authentication with token expiration.
- Middleware for protecting authenticated routes.
- Consistent API error-response structure.
- Generic login errors to avoid revealing whether an email is registered.

### 3. GitHub OAuth Integration
- GitHub OAuth authorization-code flow.
- Signed state parameter to associate a GitHub account with an authenticated application user and help protect against CSRF.
- Server-side exchange of the authorization code for an access token.
- GitHub access tokens kept on the backend rather than returned to the frontend.

### 4. GitHub REST API Integration
- Retrieve repositories associated with a connected GitHub account.
- Retrieve pull requests for a repository.
- Fetch pull request changed files and available unified diffs.
- Map GitHub API responses into application-specific data transfer objects.

### 5. GitHub Webhook Integration
- Receive GitHub webhook events, including `ping`, `push`, and `pull_request`.
- Verify webhook signatures using HMAC-SHA256.
- Validate signatures against the raw request body.
- Use constant-time signature comparison.
- Reject requests with invalid or missing signatures.

### 6. Database
- PostgreSQL database with Prisma ORM.
- User model with UUID primary key.
- Unique constraints for email and GitHub ID.
- Versioned database migrations.
- Shared Prisma client instance.

## 🏗️ Planned Architecture

The intended workflow is:

```text
GitHub Pull Request
        |
        v
GitHub Webhook
        |
        v
Express API
        |
        v
Job Queue (Planned)
        |
        v
Background Worker (Planned)
        |
        v
AI Code Analysis (Planned)
        |
        v
Review Findings Database (Planned)
        |
        v
Frontend Dashboard (Planned)
```

The job queue and background worker are intended to process review jobs asynchronously, allowing the API to handle incoming webhook events without waiting for AI analysis to finish.

The AI analysis component is intended to examine code changes and produce structured findings. These findings will eventually be persisted and presented through a dashboard with review scores and a diff viewer.

**Note:** The queue, worker, AI analysis pipeline, review findings persistence, and frontend dashboard are not yet implemented.

## 🛠️ Tech Stack

### Currently Used
- **Runtime:** Node.js
- **Backend:** Express.js
- **Language:** TypeScript
- **Database:** PostgreSQL
- **ORM:** Prisma
- **Authentication:** JWT and bcrypt
- **Integration:** GitHub OAuth and GitHub REST API
- **Webhook Security:** HMAC-SHA256
- **Development:** npm Workspaces and tsx

### Planned
- Redis and BullMQ for background job processing.
- AI integration for automated code analysis.
- Frontend dashboard and pull request diff viewer.
- Automated testing.
- Docker and CI/CD.
- Production deployment.

## 📁 Project Structure

The current repository uses an npm Workspaces monorepo.

```text
CodeGuard-AI/
├── apps/
│   └── api/
│       ├── src/
│       ├── package.json
│       └── ...
├── package.json
├── package-lock.json
└── README.md
```

The exact contents of `apps/api/src/` may evolve as additional modules are implemented.

## 🚀 Getting Started

### Prerequisites

- Node.js
- npm
- PostgreSQL
- A GitHub account
- A registered GitHub OAuth App

### 1. Clone the Repository

```bash
git clone https://github.com/keenoy009/codeguard-ai.git
cd codeguard-ai
```

Update the repository URL if your actual GitHub repository uses a different name or capitalization.

### 2. Install Dependencies

From the repository root, run:

```bash
npm install
```

### 3. Configure Environment Variables

Create the environment file at the location expected by the API configuration.

The application requires configuration for the database, JWT authentication, and GitHub OAuth. The exact variable names must match those used in the source code.

Typical configuration values include:

```env
DATABASE_URL=
JWT_SECRET=
GITHUB_CLIENT_ID=
GITHUB_CLIENT_SECRET=
GITHUB_CALLBACK_URL=
GITHUB_WEBHOOK_SECRET=
PORT=
```

Use the actual callback URL configured in your GitHub OAuth App. Do not commit real credentials, access tokens, or environment files.

### 4. Apply Database Migrations

After configuring PostgreSQL, run the Prisma migration command appropriate for the project's scripts and schema configuration. For a standard Prisma setup, this is typically:

```bash
npx prisma migrate deploy
```

Use the development migration command if you're creating and testing new migrations locally.

### 5. Start the Development Server

Check the scripts in the root and API `package.json` files. If the API provides a `dev` script, start it from the repository root using the appropriate npm workspace command, or run it from `apps/api`.

For example, if the workspace is named `api`:

```bash
npm run dev --workspace=api
```

The workspace name and script must match your actual `package.json` configuration.

### 6. Test GitHub Webhooks Locally

A public HTTPS tunnel such as ngrok can expose the local webhook endpoint during development.

Configure the webhook URL in your GitHub repository and set the matching webhook secret in your local environment. The webhook receiver can then validate incoming events.

## 🔐 Security Considerations

- Passwords are hashed before being stored.
- Protected routes verify JWTs.
- GitHub OAuth credentials and access tokens remain server-side.
- Webhook signatures are verified before processing incoming events.
- Environment variables are used for secrets and configuration.

Further hardening planned includes encrypting stored GitHub access tokens, narrowing OAuth permissions, adding input validation, and expanding automated security tests.

## 🗺️ Roadmap

- [x] Backend foundation and health endpoint
- [x] PostgreSQL and Prisma integration
- [x] User registration and login
- [x] JWT authentication middleware
- [x] GitHub OAuth integration
- [x] GitHub repository and pull request API integration
- [x] Webhook signature verification
- [ ] Redis and BullMQ job queue
- [ ] Background worker
- [ ] AI-powered code review pipeline
- [ ] Persistent review findings
- [ ] Frontend dashboard
- [ ] Pull request diff viewer and review scores
- [ ] Input validation and automated tests
- [ ] Docker and CI/CD
- [ ] Production deployment

## 👨‍💻 Author

**Keenoy Monteiro**

- GitHub: https://github.com/keenoy009
- LinkedIn: https://www.linkedin.com/in/keenoy-monteiro-08803b276/
- LeetCode: https://leetcode.com/u/keenoy009/

---

CodeGuard AI is an ongoing project built to explore secure backend development, GitHub integrations, event-driven architecture, and AI-assisted code review.