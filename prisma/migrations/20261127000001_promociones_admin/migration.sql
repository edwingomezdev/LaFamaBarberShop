CREATE TABLE "Promocion" (
    "id" SERIAL NOT NULL,
    "titulo" TEXT NOT NULL,
    "descripcion" TEXT NOT NULL,
    "archivoUrl" TEXT NOT NULL,
    "ctaTexto" TEXT NOT NULL DEFAULT 'Reserva tu cita',
    "ctaUrl" TEXT NOT NULL DEFAULT '#reservar',
    "activa" BOOLEAN NOT NULL DEFAULT false,
    "iniciaAt" TIMESTAMP(3),
    "finalizaAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Promocion_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "Promocion_activa_iniciaAt_finalizaAt_idx"
ON "Promocion"("activa", "iniciaAt", "finalizaAt");
