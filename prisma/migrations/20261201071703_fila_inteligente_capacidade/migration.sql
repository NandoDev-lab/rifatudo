-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('USER', 'ADMIN');

-- CreateEnum
CREATE TYPE "QueueEntryStatus" AS ENUM ('WAITING', 'ADMITTED', 'COMPLETED', 'CANCELLED', 'EXPIRED', 'FAILED');

-- AlterTable
ALTER TABLE "Raffle" ADD COLUMN     "maxConcurrentOps" INTEGER,
ADD COLUMN     "peakQueueSize" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "User" ADD COLUMN     "role" "UserRole" NOT NULL DEFAULT 'USER';

-- CreateTable
CREATE TABLE "PlatformCapacityConfig" (
    "id" TEXT NOT NULL DEFAULT 'default',
    "defaultRaffleLimit" INTEGER NOT NULL DEFAULT 100,
    "globalMaxConcurrent" INTEGER NOT NULL DEFAULT 500,
    "grantTtlSeconds" INTEGER NOT NULL DEFAULT 45,
    "waitingTtlSeconds" INTEGER NOT NULL DEFAULT 90,
    "updatedById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PlatformCapacityConfig_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseQueueEntry" (
    "id" TEXT NOT NULL,
    "raffleId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "fingerprintHash" TEXT,
    "sequenceNumber" SERIAL NOT NULL,
    "status" "QueueEntryStatus" NOT NULL DEFAULT 'WAITING',
    "tokenHash" TEXT,
    "admittedAt" TIMESTAMP(3),
    "expiresAt" TIMESTAMP(3),
    "lastHeartbeatAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    "releasedAt" TIMESTAMP(3),
    "orderId" TEXT,
    "errorMessage" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PurchaseQueueEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CapacityAlertLog" (
    "id" TEXT NOT NULL,
    "severity" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "raffleId" TEXT,
    "message" TEXT NOT NULL,
    "metadata" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CapacityAlertLog_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseQueueEntry_tokenHash_key" ON "PurchaseQueueEntry"("tokenHash");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseQueueEntry_orderId_key" ON "PurchaseQueueEntry"("orderId");

-- CreateIndex
CREATE INDEX "PurchaseQueueEntry_raffleId_status_sequenceNumber_idx" ON "PurchaseQueueEntry"("raffleId", "status", "sequenceNumber");

-- CreateIndex
CREATE INDEX "PurchaseQueueEntry_status_expiresAt_idx" ON "PurchaseQueueEntry"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "PurchaseQueueEntry_status_lastHeartbeatAt_idx" ON "PurchaseQueueEntry"("status", "lastHeartbeatAt");

-- CreateIndex
CREATE INDEX "PurchaseQueueEntry_raffleId_sessionId_status_idx" ON "PurchaseQueueEntry"("raffleId", "sessionId", "status");

-- CreateIndex
CREATE INDEX "PurchaseQueueEntry_createdAt_idx" ON "PurchaseQueueEntry"("createdAt");

-- CreateIndex
CREATE INDEX "CapacityAlertLog_createdAt_idx" ON "CapacityAlertLog"("createdAt");

-- CreateIndex
CREATE INDEX "CapacityAlertLog_category_createdAt_idx" ON "CapacityAlertLog"("category", "createdAt");

-- CreateIndex
CREATE INDEX "CapacityAlertLog_raffleId_createdAt_idx" ON "CapacityAlertLog"("raffleId", "createdAt");

-- AddForeignKey
ALTER TABLE "PurchaseQueueEntry" ADD CONSTRAINT "PurchaseQueueEntry_raffleId_fkey" FOREIGN KEY ("raffleId") REFERENCES "Raffle"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CapacityAlertLog" ADD CONSTRAINT "CapacityAlertLog_raffleId_fkey" FOREIGN KEY ("raffleId") REFERENCES "Raffle"("id") ON DELETE SET NULL ON UPDATE CASCADE;
