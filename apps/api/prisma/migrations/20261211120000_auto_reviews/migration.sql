-- One-click GitHub: automatic reviews for all repositories, GitHub sign-in
ALTER TABLE "User" ADD COLUMN "autoReviewAll" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "githubLogin" TEXT,
ADD COLUMN "lastRepoSyncAt" TIMESTAMP(3),
ADD COLUMN "hasPassword" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "Repository" ADD COLUMN "reviewsPaused" BOOLEAN NOT NULL DEFAULT false;
