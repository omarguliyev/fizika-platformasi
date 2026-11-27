ALTER TABLE "User" ADD COLUMN "avatarUrl" TEXT;
ALTER TABLE "User" ADD COLUMN "xp" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "Contest" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "status" TEXT NOT NULL DEFAULT 'DRAFT',
    "startsAt" DATETIME,
    "endsAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE TABLE "ContestQuestion" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "contestId" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "statement" TEXT NOT NULL,
    "imageUrl" TEXT,
    "startingXp" INTEGER NOT NULL DEFAULT 100,
    "acceptedAnswers" TEXT NOT NULL,
    "tolerance" REAL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "ContestQuestion_contestId_fkey" FOREIGN KEY ("contestId") REFERENCES "Contest" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "ContestEnrollment" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "contestId" TEXT NOT NULL,
    "enrolledAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ContestEnrollment_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ContestEnrollment_contestId_fkey" FOREIGN KEY ("contestId") REFERENCES "Contest" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "ContestSubmission" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "answer" TEXT NOT NULL,
    "isCorrect" BOOLEAN NOT NULL,
    "xpAwarded" INTEGER NOT NULL DEFAULT 0,
    "submittedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ContestSubmission_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ContestSubmission_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "ContestQuestion" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE TABLE "ContestQuestionSolve" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "questionId" TEXT NOT NULL,
    "xpAwarded" INTEGER NOT NULL,
    "solvedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ContestQuestionSolve_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "ContestQuestionSolve_questionId_fkey" FOREIGN KEY ("questionId") REFERENCES "ContestQuestion" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "Contest_status_startsAt_endsAt_idx" ON "Contest"("status", "startsAt", "endsAt");
CREATE INDEX "ContestQuestion_contestId_order_idx" ON "ContestQuestion"("contestId", "order");
CREATE UNIQUE INDEX "ContestEnrollment_userId_contestId_key" ON "ContestEnrollment"("userId", "contestId");
CREATE INDEX "ContestEnrollment_contestId_enrolledAt_idx" ON "ContestEnrollment"("contestId", "enrolledAt");
CREATE INDEX "ContestSubmission_userId_submittedAt_idx" ON "ContestSubmission"("userId", "submittedAt");
CREATE INDEX "ContestSubmission_questionId_submittedAt_idx" ON "ContestSubmission"("questionId", "submittedAt");
CREATE UNIQUE INDEX "ContestQuestionSolve_userId_questionId_key" ON "ContestQuestionSolve"("userId", "questionId");
CREATE INDEX "ContestQuestionSolve_questionId_solvedAt_idx" ON "ContestQuestionSolve"("questionId", "solvedAt");
