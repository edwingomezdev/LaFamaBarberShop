ALTER TABLE "Barbero"
ADD COLUMN "aceptaNuevasCitas" BOOLEAN NOT NULL DEFAULT true;

ALTER TABLE "DiaDescanso"
ADD COLUMN "horaInicio" TEXT,
ADD COLUMN "horaFin" TEXT;

CREATE TABLE "HorarioBarbero" (
    "id" SERIAL NOT NULL,
    "barberoId" INTEGER NOT NULL,
    "diaSemana" INTEGER NOT NULL,
    "usaHorarioGeneral" BOOLEAN NOT NULL DEFAULT true,
    "abierto" BOOLEAN NOT NULL DEFAULT true,
    "horaApertura" TEXT,
    "horaCierre" TEXT,
    "pausaInicio" TEXT,
    "pausaFin" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "HorarioBarbero_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "HorarioBarbero_barberoId_diaSemana_key"
ON "HorarioBarbero"("barberoId", "diaSemana");

CREATE INDEX "HorarioBarbero_barberoId_diaSemana_idx"
ON "HorarioBarbero"("barberoId", "diaSemana");

ALTER TABLE "HorarioBarbero"
ADD CONSTRAINT "HorarioBarbero_barberoId_fkey"
FOREIGN KEY ("barberoId") REFERENCES "Barbero"("id")
ON DELETE CASCADE ON UPDATE CASCADE;
