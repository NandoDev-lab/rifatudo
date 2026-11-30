/*
  Warnings:

  - You are about to drop the column `orderId` on the `Ticket` table. All the data in the column will be lost.
  - Added the required column `expiresAt` to the `Order` table without a default value. This is not possible if the table is not empty.

*/
-- AlterEnum
ALTER TYPE "OrderStatus" ADD VALUE 'SUPERSEDED';

-- DropForeignKey
ALTER TABLE "Ticket" DROP CONSTRAINT "Ticket_orderId_fkey";

-- DropIndex
DROP INDEX "Order_raffleId_status_idx";

-- DropIndex
DROP INDEX "Ticket_orderId_idx";

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "expiresAt" TIMESTAMP(3) NOT NULL;

-- AlterTable
ALTER TABLE "Ticket" DROP COLUMN "orderId",
ADD COLUMN     "confirmedOrderId" TEXT;

-- CreateTable
CREATE TABLE "OrderTicket" (
    "id" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "OrderTicket_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "OrderTicket_ticketId_idx" ON "OrderTicket"("ticketId");

-- CreateIndex
CREATE UNIQUE INDEX "OrderTicket_orderId_ticketId_key" ON "OrderTicket"("orderId", "ticketId");

-- CreateIndex
CREATE INDEX "Order_raffleId_status_expiresAt_idx" ON "Order"("raffleId", "status", "expiresAt");

-- CreateIndex
CREATE INDEX "Ticket_confirmedOrderId_idx" ON "Ticket"("confirmedOrderId");

-- AddForeignKey
ALTER TABLE "Ticket" ADD CONSTRAINT "Ticket_confirmedOrderId_fkey" FOREIGN KEY ("confirmedOrderId") REFERENCES "Order"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderTicket" ADD CONSTRAINT "OrderTicket_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "OrderTicket" ADD CONSTRAINT "OrderTicket_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "Ticket"("id") ON DELETE CASCADE ON UPDATE CASCADE;
