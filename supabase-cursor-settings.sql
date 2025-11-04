-- جدول إعدادات المؤشرات
CREATE TABLE IF NOT EXISTS cursor_settings (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  hidden_cursors TEXT[], -- قائمة معرفات المستخدمين المخفية
  hide_all BOOLEAN DEFAULT false,
  updated_at TIMESTAMP DEFAULT NOW()
);

-- Index لتحسين الأداء
CREATE INDEX IF NOT EXISTS idx_cursor_settings_user_id ON cursor_settings(user_id);
