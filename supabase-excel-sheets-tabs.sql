-- Create excel_sheet_tabs table for managing multiple sheets/tabs
CREATE TABLE IF NOT EXISTS excel_sheet_tabs (
  id BIGSERIAL PRIMARY KEY,
  sheet_id INTEGER NOT NULL,
  name TEXT NOT NULL DEFAULT 'Sheet1',
  color TEXT,
  position INTEGER NOT NULL DEFAULT 0,
  group_id UUID REFERENCES groups(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(sheet_id, group_id)
);

-- Create index
CREATE INDEX IF NOT EXISTS idx_excel_sheet_tabs_group_id ON excel_sheet_tabs(group_id);
CREATE INDEX IF NOT EXISTS idx_excel_sheet_tabs_position ON excel_sheet_tabs(position);

-- Add sheet_id to excel_cells to link cells to specific sheets
ALTER TABLE excel_cells 
ADD COLUMN IF NOT EXISTS sheet_id INTEGER DEFAULT 1;

-- Create index for sheet_id
CREATE INDEX IF NOT EXISTS idx_excel_cells_sheet_id ON excel_cells(sheet_id);

-- Update unique constraint to include sheet_id
DO $$ 
BEGIN
  ALTER TABLE excel_cells DROP CONSTRAINT IF EXISTS excel_cells_cell_id_group_id_key;
  
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'excel_cells_cell_id_group_id_sheet_id_key'
  ) THEN
    ALTER TABLE excel_cells ADD CONSTRAINT excel_cells_cell_id_group_id_sheet_id_key 
      UNIQUE(cell_id, group_id, sheet_id);
  END IF;
END $$;

-- Add project_id to excel_sheet_tabs to link tabs to saved projects
ALTER TABLE excel_sheet_tabs 
ADD COLUMN IF NOT EXISTS project_id UUID REFERENCES excel_sheets(id) ON DELETE CASCADE;

-- Create index for project_id
CREATE INDEX IF NOT EXISTS idx_excel_sheet_tabs_project_id ON excel_sheet_tabs(project_id);

-- Add tabs data to excel_sheets for saving complete projects
ALTER TABLE excel_sheets 
ADD COLUMN IF NOT EXISTS tabs JSONB DEFAULT '[]';

-- Insert default tab for each group if not exists
INSERT INTO excel_sheet_tabs (sheet_id, name, position, group_id)
SELECT 1, 'Sheet1', 0, id FROM groups
WHERE NOT EXISTS (
  SELECT 1 FROM excel_sheet_tabs WHERE group_id = groups.id AND sheet_id = 1
);
