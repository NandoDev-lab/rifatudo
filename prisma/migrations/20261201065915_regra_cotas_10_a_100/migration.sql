-- AlterEnum
ALTER TYPE "PlatformChargeType" ADD VALUE 'EXPAND_TICKETS';

-- AlterTable
ALTER TABLE "PlatformCharge" ADD COLUMN     "extraTickets" INTEGER NOT NULL DEFAULT 0;
