-- CreateTable: IssuedCounter (dedicated to IssuedTicket; does not touch Counter or Pass)
CREATE TABLE IF NOT EXISTS "IssuedCounter" (
    "id" UUID NOT NULL,
    "totalEntries" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "IssuedCounter_pkey" PRIMARY KEY ("id")
);

-- Seed singleton row initialized from currently checked-in IssuedTicket rows (COUPLE = 2, STAG = 1)
INSERT INTO "IssuedCounter" ("id", "totalEntries")
SELECT
    '00000000-0000-0000-0000-000000000001'::uuid,
    COALESCE(SUM(CASE WHEN "type" = 'COUPLE' THEN 2 ELSE 1 END), 0)::integer
FROM "IssuedTicket"
WHERE "entry" = true
ON CONFLICT ("id") DO NOTHING;
