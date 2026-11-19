-- CreateTable
CREATE TABLE "RhythmState" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "switchDateKey" TEXT NOT NULL,
    "spacingDays" INTEGER NOT NULL DEFAULT 3,
    "nextDueKey" TEXT,
    "fromBeforeShownSessionId" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RhythmState_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "RhythmSession" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "dateKey" TEXT NOT NULL,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lookBackFromKey" TEXT NOT NULL,
    "lookBackToKey" TEXT NOT NULL,
    "gapFromKey" TEXT,
    "gapToKey" TEXT,
    "gapChoice" TEXT,
    "lookBackStartedAt" DATETIME,
    "lookBackFinishedAt" DATETIME,
    "lookAheadDoneAt" DATETIME,
    "nextDateKey" TEXT,
    "whenTime" TEXT,
    "place" TEXT,
    "completedAt" DATETIME,
    "openForUserId" TEXT,
    CONSTRAINT "RhythmSession_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DayRecord" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "actionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "dateKey" TEXT NOT NULL,
    "crossedAt" DATETIME,
    "crossMoved" BOOLEAN NOT NULL DEFAULT false,
    "movedFromKey" TEXT,
    "answer" TEXT,
    "answeredAt" DATETIME,
    "answerSessionId" TEXT,
    "followUp" TEXT,
    "priorFate" TEXT,
    CONSTRAINT "DayRecord_actionId_fkey" FOREIGN KEY ("actionId") REFERENCES "Action" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "DayRecord_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "RhythmGap" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "sessionId" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "fromKey" TEXT NOT NULL,
    "toKey" TEXT NOT NULL,
    "plannedItems" TEXT NOT NULL,
    "shownAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RhythmGap_sessionId_fkey" FOREIGN KEY ("sessionId") REFERENCES "RhythmSession" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "RhythmGap_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- RedefineTables
PRAGMA defer_foreign_keys=ON;
PRAGMA foreign_keys=OFF;
CREATE TABLE "new_Action" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "tbd" DATETIME,
    "done" BOOLEAN NOT NULL DEFAULT false,
    "priority" TEXT NOT NULL DEFAULT 'P',
    "estimatedTimeMinutes" INTEGER,
    "startTimeOfDay" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "projectId" TEXT,
    "userId" TEXT NOT NULL,
    "sourceType" TEXT,
    "sourceId" TEXT,
    "forDate" DATETIME,
    "isGathered" BOOLEAN NOT NULL DEFAULT false,
    "actionFate" TEXT,
    "reviewSetting" TEXT NOT NULL DEFAULT 'ask',
    "sortOrder" INTEGER,
    "firstDueKey" TEXT,
    "gatherKey" TEXT,
    CONSTRAINT "Action_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Action_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Action" ("actionFate", "createdAt", "done", "estimatedTimeMinutes", "forDate", "id", "isGathered", "priority", "projectId", "sourceId", "sourceType", "startTimeOfDay", "tbd", "title", "userId") SELECT "actionFate", "createdAt", "done", "estimatedTimeMinutes", "forDate", "id", "isGathered", "priority", "projectId", "sourceId", "sourceType", "startTimeOfDay", "tbd", "title", "userId" FROM "Action";
DROP TABLE "Action";
ALTER TABLE "new_Action" RENAME TO "Action";
CREATE INDEX "Action_userId_tbd_idx" ON "Action"("userId", "tbd");
CREATE INDEX "Action_userId_forDate_idx" ON "Action"("userId", "forDate");
CREATE TABLE "new_Interval" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "estimatedTimeMinutes" INTEGER,
    "endTime" DATETIME,
    "repeatValue" INTEGER NOT NULL DEFAULT 1,
    "repeatUnit" TEXT,
    "customRepeatDates" TEXT,
    "customRepeatRule" TEXT,
    "predictedToDoTime" TEXT,
    "goalId" TEXT,
    "milestoneId" TEXT,
    "projectId" TEXT,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "reviewSetting" TEXT NOT NULL DEFAULT 'ask',
    "sortOrder" INTEGER,
    CONSTRAINT "Interval_goalId_fkey" FOREIGN KEY ("goalId") REFERENCES "Goal" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Interval_milestoneId_fkey" FOREIGN KEY ("milestoneId") REFERENCES "Milestone" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Interval_projectId_fkey" FOREIGN KEY ("projectId") REFERENCES "Project" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "Interval_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Interval" ("createdAt", "customRepeatDates", "customRepeatRule", "endTime", "estimatedTimeMinutes", "goalId", "id", "milestoneId", "predictedToDoTime", "projectId", "repeatUnit", "repeatValue", "status", "title", "updatedAt", "userId") SELECT "createdAt", "customRepeatDates", "customRepeatRule", "endTime", "estimatedTimeMinutes", "goalId", "id", "milestoneId", "predictedToDoTime", "projectId", "repeatUnit", "repeatValue", "status", "title", "updatedAt", "userId" FROM "Interval";
DROP TABLE "Interval";
ALTER TABLE "new_Interval" RENAME TO "Interval";
CREATE TABLE "new_Routine" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'active',
    "estimatedTimeMinutes" INTEGER,
    "endTime" DATETIME,
    "timeOfDayBlocks" TEXT,
    "timerDurationMinutes" INTEGER,
    "userId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    "reviewSetting" TEXT NOT NULL DEFAULT 'ask',
    "sortOrder" INTEGER,
    CONSTRAINT "Routine_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);
INSERT INTO "new_Routine" ("createdAt", "endTime", "estimatedTimeMinutes", "id", "status", "timeOfDayBlocks", "timerDurationMinutes", "title", "updatedAt", "userId") SELECT "createdAt", "endTime", "estimatedTimeMinutes", "id", "status", "timeOfDayBlocks", "timerDurationMinutes", "title", "updatedAt", "userId" FROM "Routine";
DROP TABLE "Routine";
ALTER TABLE "new_Routine" RENAME TO "Routine";
PRAGMA foreign_keys=ON;
PRAGMA defer_foreign_keys=OFF;

-- CreateIndex
CREATE UNIQUE INDEX "RhythmState_userId_key" ON "RhythmState"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "RhythmSession_openForUserId_key" ON "RhythmSession"("openForUserId");

-- CreateIndex
CREATE INDEX "RhythmSession_userId_completedAt_idx" ON "RhythmSession"("userId", "completedAt");

-- CreateIndex
CREATE INDEX "DayRecord_userId_dateKey_idx" ON "DayRecord"("userId", "dateKey");

-- CreateIndex
CREATE UNIQUE INDEX "DayRecord_actionId_dateKey_key" ON "DayRecord"("actionId", "dateKey");

-- CreateIndex
CREATE UNIQUE INDEX "RhythmGap_sessionId_key" ON "RhythmGap"("sessionId");
