CREATE TABLE "server_session" (
    "sid" TEXT NOT NULL,
    "data" JSONB NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "server_session_pkey" PRIMARY KEY ("sid")
);

CREATE INDEX "server_session_expires_at_idx" ON "server_session"("expires_at");
