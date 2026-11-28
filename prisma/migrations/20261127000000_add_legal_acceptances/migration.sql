ALTER TABLE "Usuario"
ADD COLUMN "aceptaPoliticaDatos" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN "aceptaPoliticaDatosAt" TIMESTAMP(3),
ADD COLUMN "versionPoliticaDatos" TEXT;

ALTER TABLE "Cita"
ADD COLUMN "aceptaTerminosAt" TIMESTAMP(3),
ADD COLUMN "versionLegal" TEXT;
