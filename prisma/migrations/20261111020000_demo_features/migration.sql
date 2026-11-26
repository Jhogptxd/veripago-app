-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "gmailForwardingAt" TIMESTAMP(3),
ADD COLUMN     "gmailForwardingCode" TEXT,
ADD COLUMN     "gmailForwardingFrom" TEXT,
ADD COLUMN     "gmailForwardingLink" TEXT,
ADD COLUMN     "ownerWhatsapp" TEXT;

-- AlterTable
ALTER TABLE "ReceiptScan" ADD COLUMN     "severity" TEXT,
ADD COLUMN     "source" TEXT NOT NULL DEFAULT 'CAMERA',
ADD COLUMN     "title" TEXT;

