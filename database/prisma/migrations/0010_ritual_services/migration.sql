ALTER TABLE "ServicePackage"
ADD COLUMN "subcategory" TEXT NOT NULL DEFAULT 'General',
ADD COLUMN "isAddOn" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "Booking"
ADD COLUMN "requestedServicesJson" JSONB NOT NULL DEFAULT '[]';
