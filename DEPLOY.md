# 🚀 دليل رفع الموقع على Render

## الخطوات:

### 1. تحضير المشروع
```bash
# تأكد من وجود Git
git init
git add .
git commit -m "Initial commit"
```

### 2. رفع على GitHub
1. اذهب إلى https://github.com/new
2. أنشئ repository جديد
3. نفذ الأوامر:
```bash
git remote add origin https://github.com/YOUR_USERNAME/YOUR_REPO.git
git branch -M main
git push -u origin main
```

### 3. النشر على Render
1. اذهب إلى https://render.com
2. سجل دخول بحساب GitHub
3. اضغط "New +" → "Web Service"
4. اختر repository الخاص بك
5. الإعدادات:
   - **Name**: real-time-collaborative
   - **Environment**: Node
   - **Build Command**: `npm install`
   - **Start Command**: `npm start`
   - **Plan**: Free

### 4. إضافة المتغيرات البيئية
في صفحة الإعدادات، أضف:
- `SUPABASE_URL`: رابط Supabase الخاص بك
- `SUPABASE_ANON_KEY`: مفتاح Supabase

### 5. انتظر النشر
- سيستغرق 2-3 دقائق
- ستحصل على رابط مثل: `https://your-app.onrender.com`

---

## ✅ بدائل أخرى:

### Railway.app
```bash
npm install -g @railway/cli
railway login
railway init
railway up
```

### Fly.io
```bash
npm install -g flyctl
fly auth login
fly launch
fly deploy
```

---

## ⚠️ ملاحظات مهمة:
- الخطة المجانية على Render تنام بعد 15 دقيقة من عدم النشاط
- أول طلب بعد النوم قد يستغرق 30 ثانية
- للحفاظ على التطبيق نشطاً، استخدم خدمة ping مثل UptimeRobot
