-- AlterTable
ALTER TABLE "Repository" ADD COLUMN "webhookId" TEXT;

-- CreateIndex
CREATE INDEX "Repository_githubRepoId_idx" ON "Repository"("githubRepoId");
