-- AlterTable
ALTER TABLE "User" ADD COLUMN "commentOnPrs" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "PullRequest" ADD COLUMN "githubCommentId" TEXT;

-- AlterTable
ALTER TABLE "Finding" ADD COLUMN "dismissed" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE INDEX "Review_createdAt_idx" ON "Review"("createdAt");
