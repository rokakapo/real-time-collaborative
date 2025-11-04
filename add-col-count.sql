-- إضافة عمود col_count لجدول excel_sheet_tabs
ALTER TABLE excel_sheet_tabs 
ADD COLUMN col_count INTEGER DEFAULT 26;

-- تحديث السجلات الموجودة
UPDATE excel_sheet_tabs 
SET col_count = 26 
WHERE col_count IS NULL;