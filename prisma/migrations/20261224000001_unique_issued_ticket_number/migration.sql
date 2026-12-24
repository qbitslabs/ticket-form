-- Deduplicate IssuedTicket by number, preferring checked-in, then WhatsApp-sent, then earliest created
WITH ranked AS (
  SELECT
    "id",
    "passNo",
    ROW_NUMBER() OVER (
      PARTITION BY "number"
      ORDER BY "entry" DESC, "whatsappSent" DESC, "createdAt" ASC
    ) AS rn
  FROM "IssuedTicket"
),
removed AS (
  DELETE FROM "IssuedTicket"
  WHERE "id" IN (SELECT "id" FROM ranked WHERE rn > 1)
  RETURNING "passNo"
)
DELETE FROM "Pass"
WHERE "passNo" IN (SELECT "passNo" FROM removed)
  AND "entry" = false;

-- Enforce one number = one entry going forward
CREATE UNIQUE INDEX IF NOT EXISTS "IssuedTicket_number_key" ON "IssuedTicket"("number");
