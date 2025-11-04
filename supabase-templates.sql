-- Create whiteboard_templates table
CREATE TABLE IF NOT EXISTS whiteboard_templates (
    id BIGSERIAL PRIMARY KEY,
    name TEXT NOT NULL,
    elements JSONB NOT NULL,
    group_id UUID REFERENCES groups(id) ON DELETE CASCADE,
    created_by UUID REFERENCES users(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create index for faster queries
CREATE INDEX IF NOT EXISTS idx_templates_group ON whiteboard_templates(group_id);

-- Disable RLS for now (using service role key)
ALTER TABLE whiteboard_templates DISABLE ROW LEVEL SECURITY;
