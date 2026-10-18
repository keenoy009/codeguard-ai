-- AlterTable
ALTER TABLE "User" ADD COLUMN     "githubRefreshToken" TEXT,
ADD COLUMN     "githubTokenExpiresAt" TIMESTAMP(3);
