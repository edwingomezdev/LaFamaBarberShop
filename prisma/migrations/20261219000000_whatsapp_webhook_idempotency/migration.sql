CREATE TABLE "WhatsAppWebhookEvent" (
    "messageId" TEXT NOT NULL,
    "status" VARCHAR(24) NOT NULL DEFAULT 'PROCESSING',
    "response" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WhatsAppWebhookEvent_pkey" PRIMARY KEY ("messageId")
);

CREATE INDEX "WhatsAppWebhookEvent_createdAt_idx" ON "WhatsAppWebhookEvent"("createdAt");
CREATE INDEX "WhatsAppWebhookEvent_status_updatedAt_idx" ON "WhatsAppWebhookEvent"("status", "updatedAt");
