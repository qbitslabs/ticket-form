-- Add whatsappSent flag to IssuedTicket (defaults to false)
ALTER TABLE "IssuedTicket" ADD COLUMN IF NOT EXISTS "whatsappSent" BOOLEAN NOT NULL DEFAULT false;
