-- Additive Web Push alert storage. The application deploy must run this
-- migration explicitly before enabling the new routes/timer.
CREATE TABLE "WebPushSubscription" (
    "id" SERIAL NOT NULL,
    "endpointHash" TEXT NOT NULL,
    "encryptedPayload" TEXT NOT NULL,
    "managementTokenHash" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "failureCount" INTEGER NOT NULL DEFAULT 0,
    "lastSuccessAt" TIMESTAMP(3),
    "lastFailureAt" TIMESTAMP(3),
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WebPushSubscription_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WebPushPriceAlert" (
    "id" SERIAL NOT NULL,
    "subscriptionId" INTEGER NOT NULL,
    "productId" INTEGER NOT NULL,
    "targetPrice" INTEGER NOT NULL,
    "armed" BOOLEAN NOT NULL DEFAULT true,
    "crossingVersion" INTEGER NOT NULL DEFAULT 0,
    "lastObservedPrice" INTEGER,
    "lastObservedAt" TIMESTAMP(3),
    "lastTriggeredAt" TIMESTAMP(3),
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WebPushPriceAlert_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WebPushDelivery" (
    "id" SERIAL NOT NULL,
    "alertId" INTEGER NOT NULL,
    "crossingVersion" INTEGER NOT NULL,
    "observedPrice" INTEGER NOT NULL,
    "storeName" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lastError" TEXT,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "WebPushDelivery_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "WebPushRun" (
    "id" SERIAL NOT NULL,
    "startedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finishedAt" TIMESTAMP(3),
    "status" TEXT NOT NULL,
    "subscriptions" INTEGER NOT NULL DEFAULT 0,
    "alerts" INTEGER NOT NULL DEFAULT 0,
    "productsRequested" INTEGER NOT NULL DEFAULT 0,
    "productsRefreshed" INTEGER NOT NULL DEFAULT 0,
    "pagesVisited" INTEGER NOT NULL DEFAULT 0,
    "notificationsSent" INTEGER NOT NULL DEFAULT 0,
    "errors" INTEGER NOT NULL DEFAULT 0,
    "errorMessage" TEXT,

    CONSTRAINT "WebPushRun_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "WebPushSubscription_endpointHash_key" ON "WebPushSubscription"("endpointHash");
CREATE UNIQUE INDEX "WebPushSubscription_managementTokenHash_key" ON "WebPushSubscription"("managementTokenHash");
CREATE INDEX "WebPushSubscription_enabled_idx" ON "WebPushSubscription"("enabled");
CREATE INDEX "WebPushSubscription_lastSeenAt_idx" ON "WebPushSubscription"("lastSeenAt");
CREATE UNIQUE INDEX "WebPushPriceAlert_subscriptionId_productId_key" ON "WebPushPriceAlert"("subscriptionId", "productId");
CREATE INDEX "WebPushPriceAlert_productId_enabled_idx" ON "WebPushPriceAlert"("productId", "enabled");
CREATE UNIQUE INDEX "WebPushDelivery_alertId_crossingVersion_key" ON "WebPushDelivery"("alertId", "crossingVersion");
CREATE INDEX "WebPushDelivery_status_nextAttemptAt_idx" ON "WebPushDelivery"("status", "nextAttemptAt");
CREATE INDEX "WebPushRun_startedAt_idx" ON "WebPushRun"("startedAt");

ALTER TABLE "WebPushPriceAlert" ADD CONSTRAINT "WebPushPriceAlert_subscriptionId_fkey" FOREIGN KEY ("subscriptionId") REFERENCES "WebPushSubscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WebPushPriceAlert" ADD CONSTRAINT "WebPushPriceAlert_productId_fkey" FOREIGN KEY ("productId") REFERENCES "Product"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "WebPushDelivery" ADD CONSTRAINT "WebPushDelivery_alertId_fkey" FOREIGN KEY ("alertId") REFERENCES "WebPushPriceAlert"("id") ON DELETE CASCADE ON UPDATE CASCADE;
