ALTER TABLE "Configuracion"
ADD COLUMN "barberosPuedenBloquearHorarios" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE "BloqueoHorarioBarbero" (
  "id" SERIAL NOT NULL,
  "barberoId" INTEGER NOT NULL,
  "fecha" DATE NOT NULL,
  "horaInicio" TEXT NOT NULL,
  "horaFin" TEXT NOT NULL,
  "motivo" VARCHAR(160),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "BloqueoHorarioBarbero_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "BloqueoHorarioBarbero_barberoId_fkey" FOREIGN KEY ("barberoId") REFERENCES "Barbero"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE INDEX "BloqueoHorarioBarbero_barberoId_fecha_idx" ON "BloqueoHorarioBarbero"("barberoId", "fecha");
