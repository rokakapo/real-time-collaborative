-- إضافة عمود row_count لجدول excel_sheet_tabs
ALTER TABLE excel_sheet_tabs 
ADD COLUMN row_count INTEGER DEFAULT 50;

-- تحديث السجلات الموجودة
UPDATE excel_sheet_tabs 
SET row_count = 50 
WHERE row_count IS NULL;
