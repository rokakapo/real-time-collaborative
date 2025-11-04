-- إضافة أعمدة لتتبع المستخدم الذي أنشأ وعدّل المهمة
ALTER TABLE todos 
ADD COLUMN IF NOT EXISTS created_by VARCHAR(100),
ADD COLUMN IF NOT EXISTS updated_by VARCHAR(100),
ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP;

-- إضافة index لتحسين الأداء
CREATE INDEX IF NOT EXISTS idx_todos_created_by ON todos(created_by);
CREATE INDEX IF NOT EXISTS idx_todos_updated_by ON todos(updated_by);
