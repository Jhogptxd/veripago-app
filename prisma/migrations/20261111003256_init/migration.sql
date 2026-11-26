-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('AVAILABLE', 'CLAIMED', 'FLAGGED');

-- CreateEnum
CREATE TYPE "VerificationResult" AS ENUM ('VERIFIED', 'ALREADY_CLAIMED', 'NOT_FOUND_IN_BANK', 'AMOUNT_MISMATCH');

-- CreateEnum
CREATE TYPE "BankSource" AS ENUM ('DEUNA', 'PICHINCHA', 'GUAYAQUIL', 'PRODUBANCO', 'JEP', 'OTRO');

-- CreateEnum
CREATE TYPE "InboundEmailStatus" AS ENUM ('PARSED', 'DUPLICATE', 'IGNORED', 'FORWARDING_CONFIRMATION', 'ERROR');

-- CreateTable
CREATE TABLE "Organization" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "ownerEmail" TEXT NOT NULL,
    "inboundEmailAlias" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Organization_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CashierTerminal" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "accessPinHash" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CashierTerminal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BankNotification" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "bankSource" "BankSource" NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "referenceNumber" TEXT NOT NULL,
    "senderName" TEXT,
    "transactionAt" TIMESTAMP(3) NOT NULL,
    "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "emailSubject" TEXT,
    "parserUsed" TEXT NOT NULL,
    "status" "PaymentStatus" NOT NULL DEFAULT 'AVAILABLE',
    "claimedAt" TIMESTAMP(3),
    "claimedByTerminalId" TEXT,

    CONSTRAINT "BankNotification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ReceiptScan" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT NOT NULL,
    "terminalId" TEXT NOT NULL,
    "imageSha256" TEXT,
    "isBankReceipt" BOOLEAN NOT NULL,
    "bankDetected" "BankSource",
    "extractedAmount" DECIMAL(12,2),
    "extractedReference" TEXT,
    "extractedSenderName" TEXT,
    "extractedDateTime" TEXT,
    "transferType" TEXT,
    "tamperingSuspected" BOOLEAN NOT NULL DEFAULT false,
    "result" "VerificationResult" NOT NULL,
    "matchStrategy" TEXT,
    "message" TEXT NOT NULL,
    "matchedNotificationId" TEXT,
    "aiModel" TEXT,
    "rawExtraction" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ReceiptScan_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InboundEmailLog" (
    "id" TEXT NOT NULL,
    "organizationId" TEXT,
    "toAddress" TEXT NOT NULL,
    "fromAddress" TEXT NOT NULL,
    "subject" TEXT NOT NULL,
    "status" "InboundEmailStatus" NOT NULL,
    "reason" TEXT,
    "notificationId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InboundEmailLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Organization_ownerEmail_key" ON "Organization"("ownerEmail");

-- CreateIndex
CREATE UNIQUE INDEX "Organization_inboundEmailAlias_key" ON "Organization"("inboundEmailAlias");

-- CreateIndex
CREATE INDEX "CashierTerminal_organizationId_idx" ON "CashierTerminal"("organizationId");

-- CreateIndex
CREATE INDEX "BankNotification_organizationId_status_amount_idx" ON "BankNotification"("organizationId", "status", "amount");

-- CreateIndex
CREATE INDEX "BankNotification_organizationId_receivedAt_idx" ON "BankNotification"("organizationId", "receivedAt");

-- CreateIndex
CREATE UNIQUE INDEX "BankNotification_organizationId_bankSource_referenceNumber_key" ON "BankNotification"("organizationId", "bankSource", "referenceNumber");

-- CreateIndex
CREATE INDEX "ReceiptScan_organizationId_createdAt_idx" ON "ReceiptScan"("organizationId", "createdAt");

-- CreateIndex
CREATE INDEX "ReceiptScan_organizationId_result_idx" ON "ReceiptScan"("organizationId", "result");

-- CreateIndex
CREATE INDEX "InboundEmailLog_organizationId_createdAt_idx" ON "InboundEmailLog"("organizationId", "createdAt");

-- AddForeignKey
ALTER TABLE "CashierTerminal" ADD CONSTRAINT "CashierTerminal_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankNotification" ADD CONSTRAINT "BankNotification_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "BankNotification" ADD CONSTRAINT "BankNotification_claimedByTerminalId_fkey" FOREIGN KEY ("claimedByTerminalId") REFERENCES "CashierTerminal"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceiptScan" ADD CONSTRAINT "ReceiptScan_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceiptScan" ADD CONSTRAINT "ReceiptScan_terminalId_fkey" FOREIGN KEY ("terminalId") REFERENCES "CashierTerminal"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ReceiptScan" ADD CONSTRAINT "ReceiptScan_matchedNotificationId_fkey" FOREIGN KEY ("matchedNotificationId") REFERENCES "BankNotification"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InboundEmailLog" ADD CONSTRAINT "InboundEmailLog_organizationId_fkey" FOREIGN KEY ("organizationId") REFERENCES "Organization"("id") ON DELETE SET NULL ON UPDATE CASCADE;
