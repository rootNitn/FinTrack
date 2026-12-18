CREATE TYPE "BackgroundJobResult" AS ENUM ('SUCCESS', 'PARTIAL', 'FAILED');

CREATE TABLE "background_job_status" (
    "jobId" TEXT NOT NULL,
    "result" "BackgroundJobResult" NOT NULL,
    "completedAt" TIMESTAMP(3) NOT NULL,
    "lastSuccessAt" TIMESTAMP(3),

    CONSTRAINT "background_job_status_pkey" PRIMARY KEY ("jobId")
);
