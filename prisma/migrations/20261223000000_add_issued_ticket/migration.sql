-- CreateTable: IssuedTicket only (leaves existing Pass and Counter tables untouched)
CREATE TABLE IF NOT EXISTS "IssuedTicket" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "number" TEXT NOT NULL,
    "passNo" TEXT NOT NULL,
    "type" "PassType" NOT NULL,
    "entry" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "IssuedTicket_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX IF NOT EXISTS "IssuedTicket_passNo_key" ON "IssuedTicket"("passNo");
