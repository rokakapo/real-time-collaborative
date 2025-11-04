-- Create excel_sheets table for storing saved sheets
CREATE TABLE IF NOT EXISTS excel_sheets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name TEXT NOT NULL,
  cells JSONB NOT NULL DEFAULT '{}',
  group_id UUID REFERENCES groups(id) ON DELETE CASCADE,
  created_by UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Create excel_cells table for real-time cell updates
CREATE TABLE IF NOT EXISTS excel_cells (
  id BIGSERIAL PRIMARY KEY,
  cell_id TEXT NOT NULL,
  value TEXT,
  display_value TEXT,
  format JSONB DEFAULT '{}',
  merge_info JSONB DEFAULT '{}',
  group_id UUID REFERENCES groups(id) ON DELETE CASCADE,
  updated_by TEXT,
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(cell_id, group_id)
);

-- Create indexes
CREATE INDEX IF NOT EXISTS idx_excel_sheets_group_id ON excel_sheets(group_id);
CREATE INDEX IF NOT EXISTS idx_excel_sheets_created_at ON excel_sheets(created_at);
CREATE INDEX IF NOT EXISTS idx_excel_cells_group_id ON excel_cells(group_id);
CREATE INDEX IF NOT EXISTS idx_excel_cells_cell_id ON excel_cells(cell_id);

-- Function to update updated_at timestamp
CREATE OR REPLACE FUNCTION update_excel_sheets_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Trigger to auto-update updated_at
CREATE TRIGGER excel_sheets_updated_at
BEFORE UPDATE ON excel_sheets
FOR EACH ROW
EXECUTE FUNCTION update_excel_sheets_updated_at();
