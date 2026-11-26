-- Nombre exacto de la caja al reclamar / escanear
ALTER TABLE "BankNotification" ADD COLUMN "claimedByName" TEXT;
ALTER TABLE "ReceiptScan" ADD COLUMN "terminalName" TEXT;

-- Tipo de terminal: caja o motorizado
ALTER TABLE "CashierTerminal" ADD COLUMN "kind" TEXT NOT NULL DEFAULT 'CAJA';

-- Código de tienda separado del alias de correo (backfill seguro para negocios existentes)
ALTER TABLE "Organization" ADD COLUMN "ownerPasswordHash" TEXT,
ADD COLUMN "storeCode" TEXT;
UPDATE "Organization" SET "storeCode" = split_part("inboundEmailAlias", '@', 1) WHERE "storeCode" IS NULL;
ALTER TABLE "Organization" ALTER COLUMN "storeCode" SET NOT NULL;
CREATE UNIQUE INDEX "Organization_storeCode_key" ON "Organization"("storeCode");

-- Backfill del nombre de la caja en pagos y escaneos ya registrados
UPDATE "BankNotification" b SET "claimedByName" = t."name"
FROM "CashierTerminal" t WHERE b."claimedByTerminalId" = t."id" AND b."claimedByName" IS NULL;
UPDATE "ReceiptScan" s SET "terminalName" = t."name"
FROM "CashierTerminal" t WHERE s."terminalId" = t."id" AND s."terminalName" IS NULL;

-- Cierres de turno
CREATE TABLE "ShiftClose" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "terminalId" TEXT NOT NULL,
    "terminalName" TEXT NOT NULL,
    "periodStart" TIMESTAMP(3) NOT NULL,
    "periodEnd" TIMESTAMP(3) NOT NULL,
    "paymentsCount" INTEGER NOT NULL,
    "totalAmount" DECIMAL(12,2) NOT NULL,
    "fraudBlocked" INTEGER NOT NULL,
    "breakdown" JSONB NOT NULL,
    "channel" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ShiftClose_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ShiftClose_organizationId_createdAt_idx" ON "ShiftClose"("organizationId", "createdAt");
ALTER TABLE "ShiftClose" ADD CONSTRAINT "ShiftClose_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ShiftClose" ADD CONSTRAINT "ShiftClose_terminalId_fkey" FOREIGN KEY ("terminalId") REFERENCES "CashierTerminal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
