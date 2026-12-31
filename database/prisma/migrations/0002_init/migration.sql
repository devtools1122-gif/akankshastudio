-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "public";

-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "vector";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('USER', 'COUPLE', 'ADMIN');

-- CreateEnum
CREATE TYPE "BookingStatus" AS ENUM ('PENDING', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'REJECTED');

-- CreateEnum
CREATE TYPE "MediaType" AS ENUM ('IMAGE', 'VIDEO');

-- CreateEnum
CREATE TYPE "MediaCategory" AS ENUM ('WEDDING', 'PRE_WEDDING', 'CANDID', 'CINEMATOGRAPHY', 'EVENT');

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "passwordHash" TEXT,
    "googleId" TEXT,
    "role" "UserRole" NOT NULL DEFAULT 'USER',
    "emailVerified" TIMESTAMP(3),
    "emailVerificationToken" TEXT,
    "emailVerificationExpiresAt" TIMESTAMP(3),
    "notificationPrefs" JSONB NOT NULL DEFAULT '{"email":true,"sms":false}',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "User_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ServicePackage" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "price" DECIMAL(10,2) NOT NULL,
    "durationHours" INTEGER NOT NULL,
    "deliverablesJson" JSONB NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ServicePackage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Booking" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "packageId" TEXT NOT NULL,
    "eventDate" DATE NOT NULL,
    "timeSlot" TEXT NOT NULL,
    "venue" TEXT NOT NULL,
    "status" "BookingStatus" NOT NULL DEFAULT 'PENDING',
    "googleCalendarEventId" TEXT,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "Booking_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "BlockedDate" (
    "id" TEXT NOT NULL,
    "date" DATE NOT NULL,
    "reason" TEXT NOT NULL,
    "source" TEXT NOT NULL DEFAULT 'ADMIN',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "BlockedDate_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WeddingEvent" (
    "id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "coupleNames" TEXT NOT NULL,
    "marriageDate" DATE NOT NULL,
    "passcodeHash" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "googleDriveFolderId" TEXT,
    "coverImageUrl" TEXT,
    "isPublished" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WeddingEvent_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaAsset" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "originalFilename" TEXT NOT NULL,
    "s3Url" TEXT NOT NULL,
    "thumbnailUrl" TEXT,
    "mediaType" "MediaType" NOT NULL DEFAULT 'IMAGE',
    "category" "MediaCategory" NOT NULL DEFAULT 'WEDDING',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "isCoupleSelected" BOOLEAN NOT NULL DEFAULT false,
    "coupleNote" TEXT,
    "rawConverted" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MediaAsset_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "FaceCluster" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "label" TEXT NOT NULL,
    "representativeCropUrl" TEXT,
    "embedding" vector(512),

    CONSTRAINT "FaceCluster_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MediaFaceMapping" (
    "id" TEXT NOT NULL,
    "mediaAssetId" TEXT NOT NULL,
    "faceClusterId" TEXT NOT NULL,
    "confidenceScore" DOUBLE PRECISION NOT NULL,
    "boundingBoxJson" JSONB NOT NULL,

    CONSTRAINT "MediaFaceMapping_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "GuestEnrollment" (
    "id" TEXT NOT NULL,
    "eventId" TEXT NOT NULL,
    "guestName" TEXT,
    "whatsappNumber" TEXT,
    "matchedClusterId" TEXT,
    "driveShareLink" TEXT,
    "whatsappStatus" TEXT NOT NULL DEFAULT 'NOT_SENT',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "GuestEnrollment_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE UNIQUE INDEX "User_googleId_key" ON "User"("googleId");

-- CreateIndex
CREATE UNIQUE INDEX "User_emailVerificationToken_key" ON "User"("emailVerificationToken");

-- CreateIndex
CREATE INDEX "User_role_createdAt_idx" ON "User"("role", "createdAt");

-- CreateIndex
CREATE INDEX "ServicePackage_isActive_category_idx" ON "ServicePackage"("isActive", "category");

-- CreateIndex
CREATE UNIQUE INDEX "Booking_googleCalendarEventId_key" ON "Booking"("googleCalendarEventId");

-- CreateIndex
CREATE INDEX "Booking_eventDate_status_idx" ON "Booking"("eventDate", "status");

-- CreateIndex
CREATE INDEX "Booking_userId_createdAt_idx" ON "Booking"("userId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "BlockedDate_date_key" ON "BlockedDate"("date");

-- CreateIndex
CREATE UNIQUE INDEX "WeddingEvent_slug_key" ON "WeddingEvent"("slug");

-- CreateIndex
CREATE INDEX "WeddingEvent_marriageDate_isPublished_idx" ON "WeddingEvent"("marriageDate", "isPublished");

-- CreateIndex
CREATE INDEX "MediaAsset_eventId_sortOrder_idx" ON "MediaAsset"("eventId", "sortOrder");

-- CreateIndex
CREATE INDEX "MediaAsset_eventId_category_idx" ON "MediaAsset"("eventId", "category");

-- CreateIndex
CREATE INDEX "FaceCluster_eventId_label_idx" ON "FaceCluster"("eventId", "label");

-- CreateIndex
CREATE INDEX "MediaFaceMapping_faceClusterId_confidenceScore_idx" ON "MediaFaceMapping"("faceClusterId", "confidenceScore");

-- CreateIndex
CREATE UNIQUE INDEX "MediaFaceMapping_mediaAssetId_faceClusterId_key" ON "MediaFaceMapping"("mediaAssetId", "faceClusterId");

-- CreateIndex
CREATE INDEX "GuestEnrollment_eventId_createdAt_idx" ON "GuestEnrollment"("eventId", "createdAt");

-- CreateIndex
CREATE INDEX "GuestEnrollment_matchedClusterId_idx" ON "GuestEnrollment"("matchedClusterId");

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Booking" ADD CONSTRAINT "Booking_packageId_fkey" FOREIGN KEY ("packageId") REFERENCES "ServicePackage"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaAsset" ADD CONSTRAINT "MediaAsset_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "WeddingEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "FaceCluster" ADD CONSTRAINT "FaceCluster_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "WeddingEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaFaceMapping" ADD CONSTRAINT "MediaFaceMapping_mediaAssetId_fkey" FOREIGN KEY ("mediaAssetId") REFERENCES "MediaAsset"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MediaFaceMapping" ADD CONSTRAINT "MediaFaceMapping_faceClusterId_fkey" FOREIGN KEY ("faceClusterId") REFERENCES "FaceCluster"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuestEnrollment" ADD CONSTRAINT "GuestEnrollment_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "WeddingEvent"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "GuestEnrollment" ADD CONSTRAINT "GuestEnrollment_matchedClusterId_fkey" FOREIGN KEY ("matchedClusterId") REFERENCES "FaceCluster"("id") ON DELETE SET NULL ON UPDATE CASCADE;

