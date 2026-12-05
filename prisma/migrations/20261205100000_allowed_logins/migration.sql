-- CreateTable
CREATE TABLE "AllowedLogin" (
    "discordId" TEXT NOT NULL,
    "note" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AllowedLogin_pkey" PRIMARY KEY ("discordId")
);
