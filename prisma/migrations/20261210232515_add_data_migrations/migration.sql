-- CreateTable
CREATE TABLE "_data_migrations" (
    "name" VARCHAR(200) NOT NULL,
    "appliedAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "_data_migrations_pkey" PRIMARY KEY ("name")
);
