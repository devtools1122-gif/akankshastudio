ALTER TABLE "ServicePackage" ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "WeddingEvent" ADD COLUMN "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP;
ALTER TABLE "MediaAsset" ADD COLUMN "fileSizeBytes" BIGINT;

CREATE TABLE "RefreshToken" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RefreshToken_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RefreshToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "RefreshToken_tokenHash_key" ON "RefreshToken"("tokenHash");
CREATE INDEX "RefreshToken_userId_expiresAt_idx" ON "RefreshToken"("userId", "expiresAt");

CREATE TABLE "EmailVerificationToken" (
  "id" TEXT NOT NULL,
  "userId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "usedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EmailVerificationToken_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "EmailVerificationToken_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "EmailVerificationToken_tokenHash_key" ON "EmailVerificationToken"("tokenHash");
CREATE INDEX "EmailVerificationToken_userId_expiresAt_idx" ON "EmailVerificationToken"("userId", "expiresAt");

CREATE TABLE "FaceObservation" (
  "id" TEXT NOT NULL,
  "mediaAssetId" TEXT NOT NULL,
  "faceIndex" INTEGER NOT NULL,
  "embedding" vector(512) NOT NULL,
  "confidenceScore" DOUBLE PRECISION NOT NULL,
  "boundingBoxJson" JSONB NOT NULL,
  "clusterId" TEXT,
  CONSTRAINT "FaceObservation_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "FaceObservation_mediaAssetId_fkey" FOREIGN KEY ("mediaAssetId") REFERENCES "MediaAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "FaceObservation_clusterId_fkey" FOREIGN KEY ("clusterId") REFERENCES "FaceCluster"("id") ON DELETE SET NULL ON UPDATE CASCADE
);
CREATE UNIQUE INDEX "FaceObservation_mediaAssetId_faceIndex_key" ON "FaceObservation"("mediaAssetId", "faceIndex");
CREATE INDEX "FaceObservation_clusterId_idx" ON "FaceObservation"("clusterId");

DROP INDEX "BlockedDate_date_key";
CREATE UNIQUE INDEX "BlockedDate_date_source_key" ON "BlockedDate"("date", "source");
