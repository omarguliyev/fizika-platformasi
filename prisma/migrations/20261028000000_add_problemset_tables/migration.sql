-- Add profiles table (Supabase auth profile extension)
CREATE TABLE IF NOT EXISTS "profiles" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "user_id" TEXT NOT NULL UNIQUE,
    "username" TEXT,
    "display_name" TEXT,
    "avatar_url" TEXT,
    "level" TEXT,
    "role" TEXT NOT NULL DEFAULT 'user',
    "xp" INTEGER NOT NULL DEFAULT 0,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL
);

CREATE INDEX IF NOT EXISTS "profiles_user_id_idx" ON "profiles"("user_id");
CREATE INDEX IF NOT EXISTS "profiles_role_idx" ON "profiles"("role");

-- Add questions table (problemset questions)
CREATE TABLE IF NOT EXISTS "questions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "statement" TEXT NOT NULL,
    "topic" TEXT NOT NULL,
    "subtopic" TEXT,
    "difficulty" TEXT NOT NULL,
    "question_type" TEXT NOT NULL,
    "image_url" TEXT,
    "pdf_url" TEXT,
    "source" TEXT,
    "level" TEXT NOT NULL,
    "source_type" TEXT,
    "source_contest_id" TEXT,
    "source_past_paper_id" TEXT,
    "source_year" INTEGER,
    "source_problem_number" INTEGER,
    "is_published" BOOLEAN NOT NULL DEFAULT false,
    "created_by" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL
);

CREATE INDEX IF NOT EXISTS "questions_is_published_idx" ON "questions"("is_published");
CREATE INDEX IF NOT EXISTS "questions_level_idx" ON "questions"("level");
CREATE INDEX IF NOT EXISTS "questions_difficulty_idx" ON "questions"("difficulty");
CREATE INDEX IF NOT EXISTS "questions_topic_idx" ON "questions"("topic");
CREATE INDEX IF NOT EXISTS "questions_source_type_idx" ON "questions"("source_type");
CREATE INDEX IF NOT EXISTS "questions_created_by_idx" ON "questions"("created_by");

-- Add question_choices table
CREATE TABLE IF NOT EXISTS "question_choices" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "question_id" TEXT NOT NULL,
    "text" TEXT NOT NULL,
    "order" INTEGER NOT NULL DEFAULT 0,
    "is_correct" BOOLEAN NOT NULL DEFAULT false,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "question_choices_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "question_choices_question_id_order_idx" ON "question_choices"("question_id", "order");

-- Add question_solutions table
CREATE TABLE IF NOT EXISTS "question_solutions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "question_id" TEXT NOT NULL UNIQUE,
    "correct_answer" TEXT,
    "accepted_answers" TEXT,
    "tolerance" REAL,
    "solution" TEXT,
    "correct_choice_id" TEXT,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "question_solutions_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "question_solutions_question_id_idx" ON "question_solutions"("question_id");

-- Add user_progress table
CREATE TABLE IF NOT EXISTS "user_progress" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "user_id" TEXT NOT NULL,
    "question_id" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "last_attempt_at" DATETIME,
    "created_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" DATETIME NOT NULL,
    CONSTRAINT "user_progress_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "user_progress_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX IF NOT EXISTS "user_progress_user_id_question_id_key" ON "user_progress"("user_id", "question_id");
CREATE INDEX IF NOT EXISTS "user_progress_user_id_idx" ON "user_progress"("user_id");
CREATE INDEX IF NOT EXISTS "user_progress_question_id_idx" ON "user_progress"("question_id");
CREATE INDEX IF NOT EXISTS "user_progress_status_idx" ON "user_progress"("status");

-- Add problem_submissions table (problemset answer submissions)
CREATE TABLE IF NOT EXISTS "problem_submissions" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "user_id" TEXT NOT NULL,
    "question_id" TEXT NOT NULL,
    "answer" TEXT,
    "verdict" TEXT NOT NULL,
    "score" REAL,
    "xp_awarded" INTEGER NOT NULL DEFAULT 0,
    "submitted_at" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "problem_submissions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "User" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "problem_submissions_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "questions" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX IF NOT EXISTS "problem_submissions_user_id_submitted_at_idx" ON "problem_submissions"("user_id", "submitted_at");
CREATE INDEX IF NOT EXISTS "problem_submissions_question_id_submitted_at_idx" ON "problem_submissions"("question_id", "submitted_at");
CREATE INDEX IF NOT EXISTS "problem_submissions_verdict_idx" ON "problem_submissions"("verdict");
