-- إضافة عمود status للمهام (للدعم Kanban)
ALTER TABLE todos 
ADD COLUMN IF NOT EXISTS status VARCHAR(20) DEFAULT 'pending';

-- القيم المسموحة: 'pending', 'in-progress', 'completed'
-- يمكن إضافة constraint للتحقق من القيم
ALTER TABLE todos 
ADD CONSTRAINT todos_status_check 
CHECK (status IN ('pending', 'in-progress', 'completed'));

-- إضافة index لتحسين الأداء
CREATE INDEX IF NOT EXISTS idx_todos_status ON todos(status);
CREATE INDEX IF NOT EXISTS idx_todos_group_status ON todos(group_id, status);
