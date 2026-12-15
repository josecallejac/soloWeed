-- Additive performance indexes for hot public & operational queries
-- Apply via `npx prisma migrate deploy` during a scheduled maintenance window.
CREATE INDEX IF NOT EXISTS "Product_updatedAt_idx" ON "Product"("updatedAt");
CREATE INDEX IF NOT EXISTS "Offer_storeId_lastSeenAt_idx" ON "Offer"("storeId", "lastSeenAt");
CREATE INDEX IF NOT EXISTS "Offer_lastSeenAt_idx" ON "Offer"("lastSeenAt");
CREATE INDEX IF NOT EXISTS "PriceHistory_recordedAt_idx" ON "PriceHistory"("recordedAt");
CREATE INDEX IF NOT EXISTS "OutboundClick_createdAt_idx" ON "OutboundClick"("createdAt");
