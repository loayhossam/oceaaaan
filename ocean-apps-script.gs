// ============================================================
// OCEAN MEDIA — Google Apps Script Backend
// النسخة: v4.2 — مزامنة فورية + بيانات موحدة + Real-time polling + الأسعار + إدارة المستخدمين والباسوردات
// ============================================================
// طريقة النشر:
//   1. افتح Google Sheets الخاص بـ Ocean
//   2. Extensions → Apps Script
//   3. احذف الكود الموجود والصق هذا الكود كاملاً
//   4. اضغط Save (Ctrl+S)
//   5. Run → setupAllSheets (أول مرة فقط لإنشاء الشيتات)
//   6. Deploy → New Deployment
//      - Type: Web App
//      - Execute as: Me
//      - Who has access: Anyone
//   7. انسخ الرابط → ضعه في الداشبورد (إعدادات → Sheets)
// ============================================================

// ── أسماء الشيتات
const SHEET_NAMES = {
  orders:   'orders',
  bookings: 'bookings',
  clients:  'clients',
  reviews:  'reviews',
  pricing:  'pricing',   // ← الأسعار والباقات
  team:     'team',       // ← الموظفين والأدمن
  meta:     'meta',       // ← لتتبع آخر تحديث (polling)
};

// ── هيدر كل شيت
const HEADERS = {
  orders:   ['رقم الطلب','الخدمة','التاريخ','الوقت','الحالة','اسم العميل','هاتف العميل','التفاصيل','ملاحظة داخلية','المسؤول','وقت الإضافة'],
  bookings: ['رقم الحجز','اسم العميل','الهاتف','التاريخ','الوقت','المدة (ساعة)','التفاصيل','وقت الإضافة'],
  clients:  ['رقم العميل','الاسم','الهاتف','واتساب','التخصص','المنطقة','ملاحظات','كلمة المرور','تاريخ التسجيل'],
  team:     ['رقم الموظف','الاسم','اسم المستخدم','كلمة المرور','الدور','الصلاحيات','ملاحظة','آخر دخول','تاريخ الإضافة'],
  reviews:  ['رقم التقييم','اسم العميل','الدور','المنطقة','التقييم','النص','الصورة الأولى','وقت الإضافة'],
  pricing:  ['الرقم','اسم الباقة','الأيقونة','مميزة','السعر','الفترة','المميزات','ملاحظة','آخر تحديث'],
  meta:     ['المفتاح','القيمة','آخر تحديث'],
};

// ── نقطة الدخول لطلبات GET
function doGet(e) {
  const params = (e && e.parameter) ? e.parameter : {};
  const action = params.action;
  if (action === 'poll') {
    return handlePoll(params.since);
  }
  return ok({ status: 'Ocean Apps Script v4.0 ✅', time: now() });
}

// ── نقطة الدخول الوحيدة لكل الطلبات POST
function doPost(e) {
  try {
    const data = JSON.parse(e.postData.contents);
    const ss   = SpreadsheetApp.getActiveSpreadsheet();

    switch (data.action) {

      // ─ اختبار الاتصال
      case 'ping':
        return ok({ status: 'connected', version: '4.0', time: now() });

      // ─ إضافة صف واحد
      case 'append': {
        const sheet = getOrCreateSheet(ss, data.sheet);
        sheet.appendRow([...data.row, now()]);
        updateMeta(ss, data.sheet);
        return ok({ inserted: true, timestamp: now() });
      }

      // ─ قراءة كل الصفوف
      case 'read': {
        const sheet = ss.getSheetByName(SHEET_NAMES[data.sheet] || data.sheet);
        if (!sheet) return ok({ rows: [], total: 0 });
        const all  = sheet.getDataRange().getValues();
        const rows = all.length > 1 ? all.slice(1) : [];
        return ok({ rows, total: rows.length, timestamp: now() });
      }

      // ─ قراءة الكل دفعة واحدة (للمزامنة الشاملة الفورية)
      case 'readAll': {
        const result = {};
        Object.keys(SHEET_NAMES).forEach(key => {
          if (key === 'meta') return;
          const sheet = ss.getSheetByName(SHEET_NAMES[key]);
          if (!sheet) { result[key] = []; return; }
          const all = sheet.getDataRange().getValues();
          result[key] = all.length > 1 ? all.slice(1) : [];
        });
        result.timestamp = now();
        result.lastUpdated = getLastUpdated(ss);
        return ok(result);
      }

      // ─ polling — إرجاع آخر تحديث (للمزامنة التلقائية)
      case 'poll': {
        const lastUpdated = getLastUpdated(ss);
        let hasNew = true; // افتراضياً في جديد
        if(data.since && lastUpdated) {
          try {
            // قارن الوقتين — لو lastUpdated أحدث من since فيه جديد
            hasNew = new Date(lastUpdated) > new Date(data.since);
          } catch(ex) { hasNew = true; }
        }
        return ok({ lastUpdated, hasNew, timestamp: now() });
      }

      // ─ تحديث خلية محددة بالـ ID
      case 'update': {
        const sheet = ss.getSheetByName(SHEET_NAMES[data.sheet] || data.sheet);
        if (!sheet) return ok({ error: 'Sheet not found: ' + data.sheet });
        const rows = sheet.getDataRange().getValues();
        const colMaps = {
          orders:   { status:5, note:9, assignee:10 },
          bookings: { status:5 },
        };
        const colMap = colMaps[data.sheet] || {};
        const col    = data.col !== undefined ? data.col : (colMap[data.field] || 5);
        for (let i = 1; i < rows.length; i++) {
          if (String(rows[i][0]) === String(data.id)) {
            sheet.getRange(i + 1, col).setValue(data.val);
            updateMeta(ss, data.sheet);
            return ok({ updated: true, row: i + 1, timestamp: now() });
          }
        }
        return ok({ notFound: true });
      }

      // ─ حذف صف بالـ ID
      case 'delete': {
        const sheet = ss.getSheetByName(SHEET_NAMES[data.sheet] || data.sheet);
        if (!sheet) return ok({ error: 'Sheet not found: ' + data.sheet });
        const rows = sheet.getDataRange().getValues();
        for (let i = 1; i < rows.length; i++) {
          if (String(rows[i][0]) === String(data.id)) {
            sheet.deleteRow(i + 1);
            updateMeta(ss, data.sheet);
            return ok({ deleted: true, timestamp: now() });
          }
        }
        return ok({ notFound: true });
      }

      // ─ مزامنة كاملة لشيت واحد (يمسح القديم ويكتب الجديد)
      case 'bulkAppend': {
        const sheet = getOrCreateSheet(ss, data.sheet);
        const lastRow = sheet.getLastRow();
        if (lastRow > 1) sheet.deleteRows(2, lastRow - 1);
        if (data.rows && data.rows.length > 0) {
          const ts = now();
          const allRows = data.rows.map(row => [...row, ts]);
          sheet.getRange(2, 1, allRows.length, allRows[0].length).setValues(allRows);
        }
        updateMeta(ss, data.sheet);
        return ok({ inserted: data.rows ? data.rows.length : 0, timestamp: now() });
      }

      // ─ مزامنة شاملة لكل الشيتات دفعة واحدة
      case 'bulkAppendAll': {
        const ts = now();
        let totalInserted = 0;
        const keys = ['orders','bookings','clients','reviews','pricing','team'];
        keys.forEach(key => {
          if (!data[key] || !data[key].length) return;
          const sheet = getOrCreateSheet(ss, key);
          const lastRow = sheet.getLastRow();
          if (lastRow > 1) sheet.deleteRows(2, lastRow - 1);
          const allRows = data[key].map(row => [...row, ts]);
          sheet.getRange(2, 1, allRows.length, allRows[0].length).setValues(allRows);
          totalInserted += allRows.length;
        });
        updateMetaAll(ss);
        return ok({ inserted: totalInserted, timestamp: ts });
      }

      // ─ إضافة/تحديث تقييم
      case 'upsertReview': {
        const sheet = getOrCreateSheet(ss, 'reviews');
        const rows = sheet.getDataRange().getValues();
        // ابحث عن تقييم بنفس الـ ID
        for (let i = 1; i < rows.length; i++) {
          if (String(rows[i][0]) === String(data.row[0])) {
            sheet.getRange(i + 1, 1, 1, data.row.length).setValues([data.row]);
            updateMeta(ss, 'reviews');
            return ok({ updated: true });
          }
        }
        sheet.appendRow([...data.row, now()]);
        updateMeta(ss, 'reviews');
        return ok({ inserted: true });
      }

      // ─ حفظ الفريق كاملاً (من الداشبورد)
      case 'saveTeam': {
        const sheet = getOrCreateSheet(ss, 'team');
        const lastRow = sheet.getLastRow();
        if (lastRow > 1) sheet.deleteRows(2, lastRow - 1);
        if (data.team && data.team.length > 0) {
          const ts = now();
          const rows = data.team.map(s => [
            s.id       || '',
            s.name     || '',
            s.user     || '',
            s.pass     || '',
            s.role     || 'employee',
            (s.perms   || []).join(' | '),
            s.note     || '',
            s.lastLogin|| '—',
            ts,
          ]);
          sheet.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
        }
        updateMeta(ss, 'team');
        return ok({ saved: true, count: data.team ? data.team.length : 0, timestamp: now() });
      }

      // ─ قراءة الفريق
      case 'getTeam': {
        const sheet = ss.getSheetByName(SHEET_NAMES.team);
        if (!sheet) return ok({ team: [] });
        const all = sheet.getDataRange().getValues();
        const team = all.length > 1 ? all.slice(1).map(r => ({
          id:       String(r[0]||''),
          name:     String(r[1]||''),
          user:     String(r[2]||''),
          pass:     String(r[3]||''),
          role:     String(r[4]||'employee'),
          perms:    String(r[5]||'').split('|').map(s=>s.trim()).filter(Boolean),
          note:     String(r[6]||''),
          lastLogin:String(r[7]||'—'),
        })) : [];
        return ok({ team, timestamp: now() });
      }

      // ─ حفظ عملاء كاملاً مع باسورداتهم
      case 'saveClients': {
        const sheet = getOrCreateSheet(ss, 'clients');
        const lastRow = sheet.getLastRow();
        if (lastRow > 1) sheet.deleteRows(2, lastRow - 1);
        if (data.clients && data.clients.length > 0) {
          const ts = now();
          const rows = data.clients.map(c => [
            c.id        || '',
            c.name      || '',
            c.phone     || '',
            c.wa        || '',
            c.specialty || '',
            c.area      || '',
            c.notes     || '',
            c.pass      || '',
            ts,
          ]);
          sheet.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
        }
        updateMeta(ss, 'clients');
        return ok({ saved: true, count: data.clients ? data.clients.length : 0, timestamp: now() });
      }

      // ─ تحديث باسورد عميل واحد
      case 'updateClientPass': {
        const sheet = ss.getSheetByName(SHEET_NAMES.clients);
        if (!sheet) return ok({ error: 'clients sheet not found' });
        const rows = sheet.getDataRange().getValues();
        for (let i = 1; i < rows.length; i++) {
          if (String(rows[i][0]) === String(data.id) || String(rows[i][2]) === String(data.phone)) {
            sheet.getRange(i + 1, 8).setValue(data.pass); // col 8 = كلمة المرور
            updateMeta(ss, 'clients');
            return ok({ updated: true, timestamp: now() });
          }
        }
        return ok({ notFound: true });
      }

      // ─ تحديث باسورد موظف واحد
      case 'updateTeamPass': {
        const sheet = ss.getSheetByName(SHEET_NAMES.team);
        if (!sheet) return ok({ error: 'team sheet not found' });
        const rows = sheet.getDataRange().getValues();
        for (let i = 1; i < rows.length; i++) {
          if (String(rows[i][0]) === String(data.id)) {
            sheet.getRange(i + 1, 4).setValue(data.pass); // col 4 = كلمة المرور
            updateMeta(ss, 'team');
            return ok({ updated: true, timestamp: now() });
          }
        }
        return ok({ notFound: true });
      }

      // ─ حفظ الأسعار كاملة (من الداشبورد)
      case 'savePricing': {
        const sheet = getOrCreateSheet(ss, 'pricing');
        // امسح البيانات القديمة (احتفظ بالهيدر)
        const lastRow = sheet.getLastRow();
        if (lastRow > 1) sheet.deleteRows(2, lastRow - 1);
        if (data.pricing && data.pricing.length > 0) {
          const ts = now();
          const rows = data.pricing.map((p, i) => [
            i + 1,
            p.name   || '',
            p.icon   || '📦',
            p.feat   ? 'true' : 'false',
            p.price  || '',
            p.period || '',
            (p.features || []).join(' | '),
            p.extras || '',
            ts,
          ]);
          sheet.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
        }
        updateMeta(ss, 'pricing');
        return ok({ saved: true, count: data.pricing ? data.pricing.length : 0, timestamp: now() });
      }

      // ─ قراءة الأسعار فقط
      case 'getPricing': {
        const sheet = ss.getSheetByName(SHEET_NAMES.pricing);
        if (!sheet) return ok({ pricing: [] });
        const all = sheet.getDataRange().getValues();
        const pricing = all.length > 1 ? all.slice(1).map(r => ({
          name:     String(r[1]||''),
          icon:     String(r[2]||'📦'),
          feat:     r[3] === true || r[3] === 'true' || r[3] === 1 || r[3] === '1',
          price:    String(r[4]||''),
          period:   String(r[5]||''),
          features: String(r[6]||'').split('|').map(s=>s.trim()).filter(Boolean),
          extras:   String(r[7]||''),
        })) : [];
        return ok({ pricing, timestamp: now() });
      }

      default:
        return ok({ error: 'unknown action: ' + data.action });
    }

  } catch (err) {
    return ok({ error: err.message, stack: err.stack });
  }
}

// ── إرجاع بيانات للـ polling عبر GET
function handlePoll(since) {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const lastUpdated = getLastUpdated(ss);
  const hasNew = since ? (new Date(lastUpdated) > new Date(since)) : true;
  return ok({ lastUpdated, hasNew, timestamp: now() });
}

// ── تحديث وقت آخر تغيير في شيت meta
function updateMeta(ss, sheetKey) {
  try {
    const meta = getOrCreateSheet(ss, 'meta');
    const rows = meta.getDataRange().getValues();
    const key  = 'lastUpdated_' + sheetKey;
    const ts   = now();
    for (let i = 1; i < rows.length; i++) {
      if (rows[i][0] === key) {
        meta.getRange(i + 1, 2).setValue(ts);
        meta.getRange(i + 1, 3).setValue(ts);
        // تحديث الـ lastUpdated العام أيضاً
        updateGlobalMeta(meta, rows, ts);
        return;
      }
    }
    meta.appendRow([key, ts, ts]);
    updateGlobalMeta(meta, null, ts);
  } catch(e) {}
}

function updateGlobalMeta(metaSheet, existingRows, ts) {
  try {
    const rows = existingRows || metaSheet.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (rows[i][0] === 'lastUpdated') {
        metaSheet.getRange(i + 1, 2).setValue(ts);
        metaSheet.getRange(i + 1, 3).setValue(ts);
        return;
      }
    }
    metaSheet.appendRow(['lastUpdated', ts, ts]);
  } catch(e) {}
}

function updateMetaAll(ss) {
  const ts = now();
  const meta = getOrCreateSheet(ss, 'meta');
  const keys = ['orders','bookings','clients','reviews','lastUpdated'];
  keys.forEach(key => {
    const fullKey = key === 'lastUpdated' ? key : 'lastUpdated_' + key;
    const rows = meta.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (rows[i][0] === fullKey) {
        meta.getRange(i + 1, 2).setValue(ts);
        return;
      }
    }
    meta.appendRow([fullKey, ts, ts]);
  });
}

function getLastUpdated(ss) {
  try {
    const meta = ss.getSheetByName(SHEET_NAMES.meta);
    if (!meta) return null;
    const rows = meta.getDataRange().getValues();
    for (let i = 1; i < rows.length; i++) {
      if (rows[i][0] === 'lastUpdated') return rows[i][1];
    }
    return null;
  } catch(e) { return null; }
}

// ── إنشاء الشيت تلقائياً + إضافة الهيدر
function getOrCreateSheet(ss, sheetKey) {
  const name  = SHEET_NAMES[sheetKey] || sheetKey;
  let   sheet = ss.getSheetByName(name);
  if (!sheet) {
    sheet = ss.insertSheet(name);
    const header = HEADERS[sheetKey];
    if (header) {
      sheet.appendRow(header);
      const headerRange = sheet.getRange(1, 1, 1, header.length);
      headerRange.setBackground('#0B1626');
      headerRange.setFontColor('#38BDF8');
      headerRange.setFontWeight('bold');
      headerRange.setHorizontalAlignment('center');
      sheet.setFrozenRows(1);
      // عرض الأعمدة
      header.forEach((_, idx) => sheet.setColumnWidth(idx + 1, 140));
    }
  }
  return sheet;
}

// ── وقت الآن بالعربي
function now() {
  return new Date().toLocaleString('ar-EG', { timeZone: 'Africa/Cairo' });
}

// ── مساعد JSON
function ok(data) {
  return ContentService
    .createTextOutput(JSON.stringify({ ok: true, ...data }))
    .setMimeType(ContentService.MimeType.JSON);
}

// ── إعداد كل الشيتات دفعة واحدة (شغّلها مرة واحدة يدوياً)
function setupAllSheets() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  Object.keys(SHEET_NAMES).forEach(key => getOrCreateSheet(ss, key));
  // ترتيب الشيتات
  const order = ['orders','bookings','clients','reviews','pricing','team','meta'];
  order.forEach((name, idx) => {
    const s = ss.getSheetByName(name);
    if (s) ss.setActiveSheet(s); ss.moveActiveSheet(idx + 1);
  });
  SpreadsheetApp.getUi().alert('✅ تم إنشاء شيتات: orders · bookings · clients · reviews · pricing · team · meta\n\nالنظام جاهز للاستخدام!');
}