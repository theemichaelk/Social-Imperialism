-- SaaS flow modules (Command Home, Insights & Goals, Posts Board, Quick Prompt, AI Campaign Wizard,
-- Library Topics/Docs, Imperial Commander). Additive only.

-- AlterTable
ALTER TABLE "ScheduledPost" ADD COLUMN "firstComment" TEXT,
ADD COLUMN "deletedAt" TIMESTAMP(3),
ADD COLUMN "shareTokenHash" TEXT,
ADD COLUMN "shareExpiresAt" TIMESTAMP(3),
ADD COLUMN "shareApprovalId" TEXT;

-- AlterTable
ALTER TABLE "InboxThread" ADD COLUMN "rating" INTEGER,
ADD COLUMN "reviewSource" TEXT;

-- CreateTable
CREATE TABLE "PromptRecipe" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "campaignId" TEXT,
    "name" TEXT NOT NULL,
    "prompt" TEXT NOT NULL,
    "postType" TEXT NOT NULL DEFAULT 'photo',
    "creativeMode" TEXT NOT NULL DEFAULT 'auto',
    "count" INTEGER NOT NULL DEFAULT 1,
    "generateImages" BOOLEAN NOT NULL DEFAULT false,
    "channelSetId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "PromptRecipe_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ContentTopic" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "campaignId" TEXT,
    "title" TEXT NOT NULL,
    "angle" TEXT,
    "audience" TEXT,
    "keywordsJson" TEXT NOT NULL DEFAULT '[]',
    "status" TEXT NOT NULL DEFAULT 'active',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ContentTopic_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BrandDocument" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "campaignId" TEXT,
    "title" TEXT NOT NULL,
    "sourceType" TEXT NOT NULL DEFAULT 'text',
    "sourceUrl" TEXT,
    "contentText" TEXT NOT NULL,
    "storageRef" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "BrandDocument_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BrandMemoryRule" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "campaignId" TEXT,
    "category" TEXT NOT NULL DEFAULT 'voice',
    "ruleText" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "BrandMemoryRule_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ChannelSet" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "socialAccountIdsJson" TEXT NOT NULL DEFAULT '[]',
    "platformsJson" TEXT NOT NULL DEFAULT '[]',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "ChannelSet_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ScheduleSlot" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "campaignId" TEXT,
    "dayOfWeek" INTEGER NOT NULL,
    "timeLocal" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'UTC',
    "channelSetId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ScheduleSlot_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommanderThread" (
    "id" TEXT NOT NULL,
    "projectId" TEXT NOT NULL,
    "campaignId" TEXT,
    "userId" TEXT NOT NULL,
    "title" TEXT NOT NULL DEFAULT 'New conversation',
    "activeSkill" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CommanderThread_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CommanderMessage" (
    "id" TEXT NOT NULL,
    "threadId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "content" TEXT NOT NULL,
    "contextDocIdsJson" TEXT,
    "toolRunsJson" TEXT,
    "creditsUsed" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CommanderMessage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ScheduledPost_shareTokenHash_key" ON "ScheduledPost"("shareTokenHash");
CREATE INDEX "ScheduledPost_projectId_deletedAt_idx" ON "ScheduledPost"("projectId", "deletedAt");
CREATE INDEX "PromptRecipe_projectId_campaignId_idx" ON "PromptRecipe"("projectId", "campaignId");
CREATE INDEX "ContentTopic_projectId_campaignId_idx" ON "ContentTopic"("projectId", "campaignId");
CREATE INDEX "BrandDocument_projectId_campaignId_idx" ON "BrandDocument"("projectId", "campaignId");
CREATE INDEX "BrandMemoryRule_projectId_status_idx" ON "BrandMemoryRule"("projectId", "status");
CREATE INDEX "ChannelSet_projectId_idx" ON "ChannelSet"("projectId");
CREATE INDEX "ScheduleSlot_projectId_dayOfWeek_idx" ON "ScheduleSlot"("projectId", "dayOfWeek");
CREATE INDEX "CommanderThread_projectId_updatedAt_idx" ON "CommanderThread"("projectId", "updatedAt");
CREATE INDEX "CommanderMessage_threadId_createdAt_idx" ON "CommanderMessage"("threadId", "createdAt");

-- AddForeignKey
ALTER TABLE "PromptRecipe" ADD CONSTRAINT "PromptRecipe_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ContentTopic" ADD CONSTRAINT "ContentTopic_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BrandDocument" ADD CONSTRAINT "BrandDocument_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "BrandMemoryRule" ADD CONSTRAINT "BrandMemoryRule_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ChannelSet" ADD CONSTRAINT "ChannelSet_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ScheduleSlot" ADD CONSTRAINT "ScheduleSlot_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CommanderThread" ADD CONSTRAINT "CommanderThread_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CommanderMessage" ADD CONSTRAINT "CommanderMessage_threadId_fkey" FOREIGN KEY ("threadId") REFERENCES "CommanderThread"("id") ON DELETE CASCADE ON UPDATE CASCADE;
