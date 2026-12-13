CREATE TABLE "RegistroActividad" (
  "id" BIGSERIAL NOT NULL,
  "actorUsuarioId" INTEGER,
  "actorRol" VARCHAR(24),
  "actorBarberoId" INTEGER,
  "metodo" VARCHAR(8) NOT NULL,
  "ruta" VARCHAR(180) NOT NULL,
  "estadoHttp" INTEGER NOT NULL,
  "ipHash" VARCHAR(64),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RegistroActividad_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "RegistroActividad_createdAt_idx" ON "RegistroActividad"("createdAt");
CREATE INDEX "RegistroActividad_actorUsuarioId_createdAt_idx" ON "RegistroActividad"("actorUsuarioId", "createdAt");
