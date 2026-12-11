-- CreateTable
CREATE TABLE "UserFeature" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "key" TEXT NOT NULL,
    "allowedAt" DATETIME,
    "onAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "UserFeature_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AssistantConsent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "acceptedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "provider" TEXT NOT NULL,
    "transcriptionProvider" TEXT,
    "areaListVersion" TEXT NOT NULL,
    CONSTRAINT "AssistantConsent_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AssistantConversation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "contextJson" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "AssistantConversation_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AssistantTurn" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "conversationId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "text" TEXT,
    "failureCode" TEXT,
    "replyToTurnId" TEXT,
    "retriedAt" DATETIME,
    "provider" TEXT,
    "model" TEXT,
    "durationMs" INTEGER,
    "toolRounds" INTEGER,
    "startedAt" DATETIME,
    "todayKey" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AssistantTurn_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "AssistantConversation" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AssistantTurn_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AssistantProposal" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "conversationId" TEXT NOT NULL,
    "turnId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "payloadJson" TEXT NOT NULL,
    "snapshotJson" TEXT NOT NULL,
    "wordingJson" TEXT NOT NULL,
    "editedWordingJson" TEXT,
    "outcomeJson" TEXT,
    "appliedIdsJson" TEXT,
    "refusedWhileStale" BOOLEAN NOT NULL DEFAULT false,
    "decidedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AssistantProposal_conversationId_fkey" FOREIGN KEY ("conversationId") REFERENCES "AssistantConversation" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AssistantProposal_turnId_fkey" FOREIGN KEY ("turnId") REFERENCES "AssistantTurn" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "AssistantProposal_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AssistantUsageDay" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "dayKey" TEXT NOT NULL,
    "messagesSent" INTEGER NOT NULL DEFAULT 0,
    "turnsStarted" INTEGER NOT NULL DEFAULT 0,
    "byKindJson" TEXT NOT NULL DEFAULT '{}',
    "failedTurns" INTEGER NOT NULL DEFAULT 0,
    "failedAccepts" INTEGER NOT NULL DEFAULT 0,
    "partlyAppliedAccepts" INTEGER NOT NULL DEFAULT 0,
    CONSTRAINT "AssistantUsageDay_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateIndex
CREATE UNIQUE INDEX "UserFeature_userId_key_key" ON "UserFeature"("userId", "key");

-- CreateIndex
CREATE UNIQUE INDEX "AssistantConsent_userId_key" ON "AssistantConsent"("userId");

-- CreateIndex
CREATE INDEX "AssistantConversation_userId_updatedAt_idx" ON "AssistantConversation"("userId", "updatedAt");

-- CreateIndex
CREATE INDEX "AssistantTurn_conversationId_createdAt_idx" ON "AssistantTurn"("conversationId", "createdAt");

-- CreateIndex
CREATE INDEX "AssistantProposal_conversationId_idx" ON "AssistantProposal"("conversationId");

-- CreateIndex
CREATE UNIQUE INDEX "AssistantUsageDay_userId_dayKey_key" ON "AssistantUsageDay"("userId", "dayKey");
