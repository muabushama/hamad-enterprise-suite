# Google Sheets Payroll 2 — Architecture

قسم مستقل: **المرتبات والموظفين 2** (`/hr/payroll-2`).  
شيت المرتبات الحالي (`/hr/payroll`) لا يُحذف ولا يُستبدل.

## 1. Current Architecture

- Frontend: Vite + React SPA على Hostinger.
- Source of truth للتشغيل: `localStorage` + مزامنة `erp_*` عبر Supabase `erp_sync_kv`.
- المرتبات 1: `erp_payroll_v1` + `erp_payroll_runs_v1` + شبكة jspreadsheet.
- الموظفون: `erp_employees_v1`.
- الحضور / السلف / القيود: مخازن HR والمحاسبة الحالية.
- اعتماد وصرف المرتبات 1: `transitionPayrollRun` + `createPayrollJournal`.
- لا توجد Google credentials في الواجهة حالياً.

## 2. Google Sheets Integration Architecture

- Google Sheets = واجهة تحرير/مراجعة فقط.
- قاعدة النظام = Source of Truth.
- كل استدعاء Google يتم من Backend فقط:
  - Supabase Edge Function `google-payroll`
  - أو Worker `/api/google-payroll` إن وُجد `VITE_ERP_CLOUD_ORIGIN`
- Frontend لا يرى `refresh_token` / `client_secret`.
- التسلسل الإلزامي: Sheet Edit → Sync → Draft → Review → Approve → Pay.

## 3. Database Changes

مفاتيح تشغيل جديدة (تُزامَن كـ `erp_*`، منفصلة عن كشف 1):

- `erp_google_payroll_v1` — كشوف الفترة + صفوف + spreadsheet id
- `erp_google_payroll_settings_v1` — حالة الربط الظاهرة + Auto Sync + Template ID
- `erp_google_payroll_audit_v1` — سجل المزامنة وتغيير الخلايا
- `erp_google_payroll_snapshots_v1` — نسخ قبل Sync/Approve
- `erp_google_payroll_live_v1` — آخر صف موظف للملف الشخصي

جدول Backend فقط (service role):

- `google_oauth_tokens` — refresh/access tokens حسب `workspace_id`

مرجع القيد المحاسبي لكشف 2: `PAYROLL2-{periodKey}` حتى لا يكرر قيد كشف 1.

## 4. Google OAuth Flow

1. الإعدادات → التكاملات → ربط حساب Google.
2. Frontend يطلب `oauth_start` من الـ backend.
3. Google OAuth 2.0 بـ scopes:
   - `https://www.googleapis.com/auth/spreadsheets`
   - `https://www.googleapis.com/auth/drive.file`
4. Callback على الـ backend يخزّن التوكن ويحوّل المستخدم إلى `/admin/settings?google=ok`.
5. الواجهة تعرض الإيميل / الحالة / إعادة الربط / إلغاء الربط فقط.

## 5. Google Sheet Structure

ملف لكل فترة: `مرتبات - {شهر} {سنة}`.

أوراق:

- `المرتبات` (الأساسية للمزامنة)
- `تفاصيل الحسابات`
- `الحضور`
- `ملخص المرتبات`

صف 1: عناوين عربية.  
صف 2 مخفي: `column_key`.  
من صف 3: بيانات الموظفين.

أعمدة هوية مخفية ومحمية: `employee_id`, `payroll_row_id`.

## 6. Column Mapping

كل عمود له `column_key` ثابت من محرك المرتبات الحالي (`baseSalary`, `allowance1`, `net`, …).  
لا اعتماد دائم على حرف العمود ولا على نص العنوان.  
لو تغيّر الاسم أو الترتيب يُقرأ `column_key` من الصف المخفي / metadata.

## 7. Employee Mapping

- الربط بـ `employee_id` أولاً ثم `payroll_row_id`.
- صف جديد بدون `employee_id` لا ينشئ موظفاً تلقائياً.
- حذف صف من الشيت = إزالة من كشف الفترة فقط، وليس حذف الموظف.

## 8. Sync Strategy

- Push: النظام → Google (قيم المدخلات + معادلات الأعمدة المحسوبة).
- Pull: Google → مسودة كشف 2 (formula + effective value).
- Two-way: أحدث hash لكل صف؛ لو الطرفان تغيّرا → Conflict.
- `last_synced_hash` يمنع حلقة الكتابة.
- BatchGet / BatchUpdate فقط. لا طلب لكل خلية.
- Auto Sync اختياري كل 5 دقائق إذا كانت الصفحة ظاهرة.

## 9. Conflict Strategy

نافذة: قيمة النظام / قيمة Google / تجاهل.  
لا اختيار عشوائي.

## 10. Accounting Flow

Sync لا يصرف ولا ينشئ حركة خزنة.  
بعد Sync تُحفظ المسودة والإجماليات في قاعدة النظام.  
Dashboard يقرأ المسودة من DB لا من Google مباشرة.

## 11. Approve Flow

من النظام فقط. قبل الاعتماد:

- آخر Sync أحدث من Google `modifiedTime` أو يُرفض.
- لا أخطاء `#REF!` / `#VALUE!` / `#DIV/0!` / `#N/A`.
- Snapshot + قفل الشيت + قيد استحقاق `PAYROLL2-`.

## 12. Payment Flow

صرف من النظام فقط (خزنة/بنك).  
قيد دفع بنفس المرجع.  
ثم Push لحالة Paid / المدفوع / المتبقي إلى Google (أعمدة عرض فقط).
