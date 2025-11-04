-- Add row_heights and col_widths columns to excel_sheet_tabs table

ALTER TABLE excel_sheet_tabs 
ADD COLUMN IF NOT EXISTS row_heights JSONB DEFAULT '{}',
ADD COLUMN IF NOT EXISTS col_widths JSONB DEFAULT '{}';

-- Add comment
COMMENT ON COLUMN excel_sheet_tabs.row_heights IS 'Row heights for each row index';
COMMENT ON COLUMN excel_sheet_tabs.col_widths IS 'Column widths for each column index';
