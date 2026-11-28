CREATE TABLE "RitualMedia" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "imagenes" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "videos" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RitualMedia_pkey" PRIMARY KEY ("id")
);
