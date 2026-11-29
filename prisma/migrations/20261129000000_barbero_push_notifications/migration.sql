CREATE TABLE "BarberoPushSubscription" (
    "id" SERIAL NOT NULL,
    "barberoId" INTEGER NOT NULL,
    "endpoint" TEXT NOT NULL,
    "p256dh" TEXT NOT NULL,
    "auth" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "BarberoPushSubscription_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "BarberoPushSubscription_endpoint_key" ON "BarberoPushSubscription"("endpoint");
CREATE INDEX "BarberoPushSubscription_barberoId_idx" ON "BarberoPushSubscription"("barberoId");

ALTER TABLE "BarberoPushSubscription"
ADD CONSTRAINT "BarberoPushSubscription_barberoId_fkey"
FOREIGN KEY ("barberoId") REFERENCES "Barbero"("id") ON DELETE CASCADE ON UPDATE CASCADE;
