-- Create whiteboard_elements table
CREATE TABLE IF NOT EXISTS whiteboard_elements (
    id BIGSERIAL PRIMARY KEY,
    element_id TEXT UNIQUE NOT NULL,
    element_data JSONB NOT NULL,
    group_id UUID REFERENCES groups(id) ON DELETE CASCADE,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Create index for faster queries
CREATE INDEX IF NOT EXISTS idx_whiteboard_group ON whiteboard_elements(group_id);
CREATE INDEX IF NOT EXISTS idx_whiteboard_element_id ON whiteboard_elements(element_id);

-- Disable RLS for now (using service role key)
ALTER TABLE whiteboard_elements DISABLE ROW LEVEL SECURITY;
