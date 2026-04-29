ALTER TABLE "User"
ADD COLUMN "passwordHash" TEXT;

UPDATE "User"
SET "passwordHash" = '$2b$12$TmasS7ZmS7Par/ZlHYmAYe0YwFPrnLdseAOJ26y0qfMlc4ZtMoH.K'
WHERE "passwordHash" IS NULL;

ALTER TABLE "User"
ALTER COLUMN "passwordHash" SET NOT NULL;
