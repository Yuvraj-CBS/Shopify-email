-- CreateTable
CREATE TABLE "public"."Store" (
    "id" SERIAL NOT NULL,
    "myshopifyUrl" TEXT NOT NULL,
    "ownerName" TEXT NOT NULL,
    "primaryDomain" TEXT,
    "contactEmail" TEXT NOT NULL,
    "contactPhone" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Store_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."StoreSettings" (
    "id" SERIAL NOT NULL,
    "storeId" INTEGER NOT NULL,
    "brandVoice" TEXT,
    "brandName" TEXT,
    "ownerName" TEXT,
    "includeWords" TEXT,
    "excludeWords" TEXT,
    "defaultLength" TEXT,
    "customInstructions" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "StoreSettings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."GenerationRequest" (
    "id" SERIAL NOT NULL,
    "storeId" INTEGER NOT NULL,
    "title" TEXT NOT NULL,
    "month" TEXT NOT NULL,
    "collection" TEXT NOT NULL,
    "frequencyPerWeek" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GenerationRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "public"."GenerationResult" (
    "id" SERIAL NOT NULL,
    "requestId" INTEGER NOT NULL,
    "subject" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "displayText" TEXT,
    "productTitle" TEXT,
    "productImageUrl" TEXT,
    "productLink" TEXT,
    "ctaButton" TEXT,
    "stock" INTEGER,
    "sendDate" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GenerationResult_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Store_myshopifyUrl_key" ON "public"."Store"("myshopifyUrl");

-- CreateIndex
CREATE UNIQUE INDEX "StoreSettings_storeId_key" ON "public"."StoreSettings"("storeId");

-- AddForeignKey
ALTER TABLE "public"."StoreSettings" ADD CONSTRAINT "StoreSettings_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "public"."Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."GenerationRequest" ADD CONSTRAINT "GenerationRequest_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "public"."Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "public"."GenerationResult" ADD CONSTRAINT "GenerationResult_requestId_fkey" FOREIGN KEY ("requestId") REFERENCES "public"."GenerationRequest"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
