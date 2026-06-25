# 🌊 Ocean Media — دليل النشر الكامل

## الملفات المطلوبة

| الملف | الوصف |
|-------|-------|
| `ocean-website.html` | الموقع الرئيسي (واجهة العميل) |
| `dashboard.html` | لوحة تحكم الأدمن |
| `ocean-apps-script.gs` | كود Google Apps Script (Backend للـ Sheets) |

---

## الخطوة 1 — تجهيز Google Sheets

1. افتح [Google Sheets](https://sheets.google.com) وأنشئ Spreadsheet جديد
2. سمّيه `Ocean Media Data` (أو أي اسم تريد)
3. احتفظ بالرابط — ستحتاجه لاحقاً

---

## الخطوة 2 — نشر Apps Script

1. داخل الـ Spreadsheet: **Extensions → Apps Script**
2. احذف كل الكود الموجود
3. الصق محتوى ملف `ocean-apps-script.gs` كاملاً
4. اضغط **Save** (Ctrl+S)
5. من القائمة: **Run → setupAllSheets** → اسمح بالصلاحيات
   - هيخلق شيتات `orders` و`bookings` و`clients` تلقائياً مع هيدر منسّق
6. **Deploy → New Deployment**
   - Type: **Web App**
   - Execute as: **Me**
   - Who has access: **Anyone**
7. اضغط **Deploy** → انسخ الـ **Web App URL**

> ⚠️ الرابط بيبدأ بـ `https://script.google.com/macros/s/...`

---

## الخطوة 3 — ربط الداشبورد بـ Sheets

1. افتح `dashboard.html` في المتصفح
2. سجّل دخول: **admin** / **Admin@2025**
3. روح **إعدادات → Google Sheets**
4. الصق الـ Web App URL في خانة "رابط Apps Script"
5. اضغط **اختبار الاتصال** — يجب أن يظهر ✅ متصل
6. اضغط **حفظ الإعدادات**

---

## الخطوة 4 — ربط الموقع الرئيسي بـ Sheets

افتح `ocean-website.html` وعدّل في الـ `CONFIG` (أول ما تفتح ملف الـ JS):

```javascript
const CONFIG = {
  SHEETS_URL: 'https://script.google.com/macros/s/YOUR_SCRIPT_ID_HERE/exec',  // ← الصق الرابط هنا
  WA_NUMBER:  '201XXXXXXXXX',  // ← رقم الواتساب بدون + (مصري: يبدأ بـ 2010 أو 2011...)
  USE_SHEETS: true,            // ← غيّرها لـ true بعد ما تضيف الرابط
};
```

---

## الخطوة 5 — النشر على الاستضافة

### خيار A — Netlify Drop (أسرع طريقة، مجاني)
1. روح [netlify.com/drop](https://app.netlify.com/drop)
2. اسحب الملفين `ocean-website.html` و`dashboard.html` فوق الصفحة
3. **مهم:** سمّي `ocean-website.html` إلى `index.html` قبل الرفع
4. الموقع يتنشر فوراً برابط مثل `https://random-name.netlify.app`

### خيار B — GitHub Pages (مجاني + دومين مخصص)
```bash
# أنشئ repo جديد على GitHub
# ارفع الملفات
# Settings → Pages → Branch: main → Save
# الموقع يظهر على: https://username.github.io/ocean
```

### خيار C — استضافة مشتركة (مدفوعة)
- ارفع الملفات على `public_html` أو `www`
- `ocean-website.html` → `index.html`
- `dashboard.html` → `dashboard.html`

---

## بيانات الدخول الافتراضية

### داشبورد الأدمن
| المستخدم | كلمة المرور |
|----------|-------------|
| `admin` | `Admin@2025` |

> ⚠️ **غيّر كلمة المرور فوراً** من الداشبورد → إعدادات → الأمان

### الموقع الرئيسي (عملاء)
- العملاء يسجلون حسابات جديدة من الموقع
- بيانات المسجلين تُحفظ في `localStorage` ويُرفع نسخة منها لـ Sheets

---

## بنية Google Sheets بعد الإعداد

### شيت `orders`
| رقم الطلب | الخدمة | التاريخ | الوقت | الحالة | اسم العميل | هاتف العميل | التفاصيل | ملاحظة | المسؤول | وقت الإضافة |
|-----------|--------|---------|-------|--------|-----------|------------|---------|-------|---------|------------|

### شيت `bookings`
| رقم الحجز | اسم العميل | الهاتف | التاريخ | الوقت | المدة | التفاصيل | وقت الإضافة |
|-----------|-----------|-------|---------|-------|-------|---------|------------|

### شيت `clients`
| رقم العميل | الاسم | الهاتف | واتساب | التخصص | المنطقة | ملاحظات | تاريخ التسجيل |
|-----------|------|-------|-------|--------|--------|--------|--------------|

---

## حل المشاكل الشائعة

**❌ خطأ CORS عند اختبار الاتصال**
→ تأكد إن الـ Web App مضبوط على "Anyone" في Who has access

**❌ "Sheet not found"**
→ شغّل دالة `setupAllSheets()` يدوياً من Apps Script

**❌ البيانات مش بتتحفظ في Sheets**
→ تأكد إن `USE_SHEETS: true` في `CONFIG` في الموقع الرئيسي

**❌ الداشبورد مش بيشوف بيانات الموقع**
→ اضغط "مزامنة شاملة" في الداشبورد لجلب البيانات من Sheets

---

## ملاحظات أمان مهمة

- 🔒 غيّر كلمة مرور الأدمن فور النشر
- 🔒 لا تشارك رابط الداشبورد علناً
- 🔒 يمكنك تغيير اسم ملف `dashboard.html` لأي اسم سري
- 🔒 البيانات تُخزَّن في `localStorage` — لا تستخدم نفس المتصفح لحسابات مختلفة

---

_Ocean Media System v3.0 — بُني بواسطة Loay Hossam_
