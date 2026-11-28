CREATE TABLE "ServicioAdicional" (
    "id" SERIAL NOT NULL,
    "nombre" TEXT NOT NULL,
    "descripcion" TEXT,
    "precio" DOUBLE PRECISION NOT NULL,
    "activo" BOOLEAN NOT NULL DEFAULT true,
    "orden" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServicioAdicional_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "ServicioAdicional_activo_orden_idx"
ON "ServicioAdicional"("activo", "orden");
