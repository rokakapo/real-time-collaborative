-- Add merge_info column to excel_cells table
ALTER TABLE excel_cells 
ADD COLUMN IF NOT EXISTS merge_info JSONB DEFAULT '{}';
