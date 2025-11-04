-- Screen Share Sessions Table
CREATE TABLE IF NOT EXISTS screenshare_sessions (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id TEXT NOT NULL,
    user_name TEXT NOT NULL,
    group_id UUID REFERENCES groups(id) ON DELETE CASCADE,
    started_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
    ended_at TIMESTAMP WITH TIME ZONE,
    duration_seconds INTEGER,
    viewers_count INTEGER DEFAULT 0,
    created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Screen Share Viewers Table
CREATE TABLE IF NOT EXISTS screenshare_viewers (
    id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    session_id UUID REFERENCES screenshare_sessions(id) ON DELETE CASCADE,
    viewer_id TEXT NOT NULL,
    viewer_name TEXT NOT NULL,
    joined_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);

-- Indexes for better performance
CREATE INDEX IF NOT EXISTS idx_screenshare_sessions_group ON screenshare_sessions(group_id);
CREATE INDEX IF NOT EXISTS idx_screenshare_sessions_user ON screenshare_sessions(user_id);
CREATE INDEX IF NOT EXISTS idx_screenshare_viewers_session ON screenshare_viewers(session_id);

-- Enable Row Level Security
ALTER TABLE screenshare_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE screenshare_viewers ENABLE ROW LEVEL SECURITY;

-- Policies for screenshare_sessions
CREATE POLICY "Enable read access for all users" ON screenshare_sessions
    FOR SELECT USING (true);

CREATE POLICY "Enable insert for authenticated users" ON screenshare_sessions
    FOR INSERT WITH CHECK (true);

CREATE POLICY "Enable update for session owner" ON screenshare_sessions
    FOR UPDATE USING (true);

-- Policies for screenshare_viewers
CREATE POLICY "Enable read access for all users" ON screenshare_viewers
    FOR SELECT USING (true);

CREATE POLICY "Enable insert for authenticated users" ON screenshare_viewers
    FOR INSERT WITH CHECK (true);

-- Function to increment viewers count
CREATE OR REPLACE FUNCTION increment_viewers(session_id UUID)
RETURNS void AS $$
BEGIN
    UPDATE screenshare_sessions
    SET viewers_count = viewers_count + 1
    WHERE id = session_id;
END;
$$ LANGUAGE plpgsql;

-- Function to calculate duration
CREATE OR REPLACE FUNCTION calculate_duration(session_id UUID)
RETURNS INTEGER AS $$
DECLARE
    start_time TIMESTAMP WITH TIME ZONE;
    end_time TIMESTAMP WITH TIME ZONE;
BEGIN
    SELECT started_at, ended_at INTO start_time, end_time
    FROM screenshare_sessions
    WHERE id = session_id;
    
    IF end_time IS NULL THEN
        end_time := NOW();
    END IF;
    
    RETURN EXTRACT(EPOCH FROM (end_time - start_time))::INTEGER;
END;
$$ LANGUAGE plpgsql;
