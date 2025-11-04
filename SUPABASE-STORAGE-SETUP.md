# إعداد Supabase Storage للدردشة المحسّنة

## الخطوات المطلوبة

### 1. إنشاء Bucket جديد

في لوحة تحكم Supabase:

1. اذهب إلى **Storage**
2. انقر على **New bucket**
3. اسم الـ Bucket: `chat-uploads`
4. اجعله **Public** (حتى يمكن الوصول للملفات)
5. انقر **Create bucket**

### 2. تطبيق SQL Migration

قم بتشغيل الملف `supabase-chat-enhanced.sql` في SQL Editor:

```sql
-- Enhanced Chat Features Migration

-- Add columns to chat_messages for reply and pinned
ALTER TABLE chat_messages
ADD COLUMN IF NOT EXISTS reply_to_id UUID REFERENCES chat_messages(id) ON DELETE SET NULL,
ADD COLUMN IF NOT EXISTS is_pinned BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS pinned_at TIMESTAMP WITH TIME ZONE,
ADD COLUMN IF NOT EXISTS pinned_by TEXT,
ADD COLUMN IF NOT EXISTS file_url TEXT,
ADD COLUMN IF NOT EXISTS file_name TEXT,
ADD COLUMN IF NOT EXISTS file_type TEXT,
ADD COLUMN IF NOT EXISTS file_size INTEGER,
ADD COLUMN IF NOT EXISTS voice_url TEXT,
ADD COLUMN IF NOT EXISTS voice_duration INTEGER;

-- Create index for pinned messages
CREATE INDEX IF NOT EXISTS idx_chat_messages_pinned ON chat_messages(group_id, is_pinned) WHERE is_pinned = TRUE;

-- Create index for replies
CREATE INDEX IF NOT EXISTS idx_chat_messages_reply ON chat_messages(reply_to_id) WHERE reply_to_id IS NOT NULL;

-- Create full text search index for messages
CREATE INDEX IF NOT EXISTS idx_chat_messages_text_search ON chat_messages USING gin(to_tsvector('arabic', text));
```

### 3. تثبيت المكتبات

```bash
npm install
```

### 4. إعادة تشغيل الخادم

```bash
npm start
```

## الميزات الجديدة

### ✅ الرد على رسائل محددة (Reply)
- انقر على زر ↩️ في أي رسالة للرد عليها
- سيظهر معاينة للرسالة الأصلية في رسالتك

### 📌 تثبيت رسائل مهمة (Pin)
- انقر على زر 📌 لتثبيت رسالة مهمة
- ستظهر الرسائل المثبتة في الأعلى
- انقر على الرسالة المثبتة للانتقال إليها

### 📎 مشاركة الملفات
- انقر على زر 📎 لإرفاق ملف (صور، PDF، مستندات)
- الحد الأقصى: 10MB
- الصور تظهر مباشرة في الدردشة

### 🎤 رسائل صوتية
- انقر على زر 🎤 لبدء التسجيل
- انقر مرة أخرى لإيقاف وإرسال
- يتم حفظ التسجيل تلقائياً

### 🔍 البحث في الرسائل
- انقر على زر 🔍 لفتح شريط البحث
- ابحث في جميع الرسائل السابقة
- النتائج تظهر فوراً أثناء الكتابة

## ملاحظات

- جميع الملفات تُحفظ في Supabase Storage
- الرسائل الصوتية بصيغة WebM
- البحث يدعم اللغة العربية
- الرسائل المثبتة محدودة بـ 10 رسائل (يمكن تعديلها)

## استكشاف الأخطاء

### خطأ في رفع الملفات
- تأكد من إنشاء bucket باسم `chat-uploads`
- تأكد من أن الـ bucket عام (Public)

### الرسائل الصوتية لا تعمل
- تأكد من منح إذن الميكروفون للمتصفح
- بعض المتصفحات تتطلب HTTPS للميكروفون

### البحث لا يعمل
- تأكد من تطبيق الـ SQL migration
- تأكد من وجود index للبحث النصي
