-- Some Windows/local databases use the C locale, where ILIKE does not fold
-- Ukrainian letters. Use deterministic Unicode collation on searched text.
-- Deterministic comparison keeps unique SKU/barcode/code values case-sensitive.
CREATE COLLATION IF NOT EXISTS "wms_unicode"
  (provider = icu, locale = 'und', deterministic = true);

ALTER TABLE "StockMovement"
  ALTER COLUMN "note" TYPE TEXT COLLATE "wms_unicode",
  ALTER COLUMN "referenceDoc" TYPE TEXT COLLATE "wms_unicode";
ALTER TABLE "Product"
  ALTER COLUMN "name" TYPE TEXT COLLATE "wms_unicode",
  ALTER COLUMN "sku" TYPE TEXT COLLATE "wms_unicode",
  ALTER COLUMN "barcode" TYPE TEXT COLLATE "wms_unicode";
ALTER TABLE "Batch" ALTER COLUMN "batchNumber" TYPE TEXT COLLATE "wms_unicode";
ALTER TABLE "Location" ALTER COLUMN "code" TYPE TEXT COLLATE "wms_unicode";
ALTER TABLE "User" ALTER COLUMN "fullName" TYPE TEXT COLLATE "wms_unicode";
