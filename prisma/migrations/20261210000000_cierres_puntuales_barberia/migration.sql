CREATE TABLE "CierreBarberia" (
  "id" SERIAL NOT NULL,
  "fecha" DATE NOT NULL,
  "motivo" VARCHAR(160),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "CierreBarberia_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CierreBarberia_fecha_key" ON "CierreBarberia"("fecha");
