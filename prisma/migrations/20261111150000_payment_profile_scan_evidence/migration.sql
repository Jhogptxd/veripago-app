-- AlterTable
ALTER TABLE "Organization" ADD COLUMN     "deunaQrImage" TEXT,
ADD COLUMN     "deunaQrPayload" TEXT,
ADD COLUMN     "payAccountNumber" TEXT,
ADD COLUMN     "payAccountType" TEXT,
ADD COLUMN     "payBankName" TEXT,
ADD COLUMN     "payHolderId" TEXT,
ADD COLUMN     "payHolderName" TEXT;

-- AlterTable
ALTER TABLE "ReceiptScan" ADD COLUMN     "imageDataUri" TEXT;

