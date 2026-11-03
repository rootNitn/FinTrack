CREATE TABLE "money_records" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "personName" TEXT NOT NULL,
    "direction" TEXT NOT NULL CHECK ("direction" IN ('LENT', 'BORROWED')),
    "amount" DECIMAL(14,2) NOT NULL CHECK ("amount" > 0),
    "remaining" DECIMAL(14,2) NOT NULL CHECK ("remaining" >= 0 AND "remaining" <= "amount"),
    "date" TIMESTAMP(3) NOT NULL,
    "dueDate" TIMESTAMP(3),
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "money_records_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "money_repayments" (
    "id" TEXT NOT NULL,
    "recordId" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL CHECK ("amount" > 0),
    "date" TIMESTAMP(3) NOT NULL,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "money_repayments_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "money_records_userId_date_idx" ON "money_records"("userId", "date");
CREATE INDEX "money_repayments_recordId_idx" ON "money_repayments"("recordId");
ALTER TABLE "money_records" ADD CONSTRAINT "money_records_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "money_repayments" ADD CONSTRAINT "money_repayments_recordId_fkey" FOREIGN KEY ("recordId") REFERENCES "money_records"("id") ON DELETE CASCADE ON UPDATE CASCADE;