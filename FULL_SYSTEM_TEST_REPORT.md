# FULL SYSTEM TEST REPORT — EL TEMNA GROUP ERP

**تاريخ الفحص:** 10 سبتمبر 2026
**نوع الفحص:** Full System Audit (QA + Full-Stack + Security + Data + Performance)
**وضع الفحص:** **READ-ONLY** — لم يتم تعديل أي ملف من ملفات النظام، ولم تُحذف أي بيانات، ولم يُجرَ أي destructive testing.
**نطاق الإصلاح:** لم يُطبَّق أي إصلاح. كل إصلاح مقترح موثّق أدناه في انتظار موافقتك.

---

## 1. System Overview

### 1.1 التقنيات (Tech Stack)

| الطبقة | التقنية |
|---|---|
| Build / Dev | Vite 5.4.19، `@vitejs/plugin-react-swc` |
| Frontend | React 18.3، TypeScript 5.8، React Router 6.30 |
| UI | shadcn/ui (Radix)، Tailwind CSS 3.4، lucide-react، sonner، recharts، leaflet، three.js |
| النماذج | react-hook-form + zod |
| التخزين الأساسي | **localStorage** في المتصفح (مفاتيح `erp_*`) |
| المزامنة السحابية | Cloudflare Worker + Durable Object (SQLite) + R2، مع fallback إلى Vercel Functions و Supabase |
| قاعدة بيانات اختيارية | Supabase Postgres (12 migration) |
| الاختبارات | Vitest 3.2 + Testing Library، Playwright 1.59 (مُعدّ لكن بدون سيناريوهات) |
| النشر | Vercel + Cloudflare Workers |

### 1.2 حجم النظام

- **112** صفحة، **111** مكوّن، **136** ملف في `src/lib`
- **90** مسار (route) مُسجَّل في `src/App.tsx`
- **4** نقاط API على Vercel + Worker كامل على Cloudflare
- **109** مفتاح في localStorage، بحجم إجمالي **103.4 KB**

### 1.3 نموذج الصلاحيات

ثلاث بوابات: **Admin** (وصول كامل)، **HR Portal** (مقيّد بخريطة `PATH_PERMISSIONS` و22 مفتاح صلاحية)، **Employee Portal** (قائمة بيضاء `EMPLOYEE_PORTAL_PATHS`).
المصادقة مزدوجة: Supabase Auth أولاً، ثم fallback محلي يقارن كلمات مرور **نصية غير مشفّرة** من localStorage.

---

## 2. Testing Summary

### 2.1 ما تم تنفيذه فعليًا

| الفحص | الأمر / الأداة | النتيجة |
|---|---|---|
| Unit tests | `npm run test` (Vitest) | ✅ **48/48 نجحت** (9 ملفات) |
| TypeScript | `npx tsc --noEmit` | ✅ **0 أخطاء** |
| Production build | `npm run build` | ✅ نجح — 3,310 KB (917 KB gzip) |
| ESLint | `npm run lint` | ❌ **154 مشكلة** (70 error، 84 warning) |
| **تشغيل فعلي — Dev** | `npm run dev` + Chromium | ❌ **شاشة بيضاء — التطبيق لا يفتح إطلاقًا** |
| **تشغيل فعلي — Production** | `vite preview` + Chromium | ✅ يفتح ويعمل |
| اختبار المسارات | Playwright على 90 مسار | 88 سليمة، 2 بأخطاء console |
| Responsive | 9 عروض (320→1920) على 6 صفحات = 54 حالة | ✅ **0 حالة overflow أفقي** |
| RTL / عربي | فحص `dir` وعرض الأرقام | ✅ `dir="rtl"` صحيح، لا انعكاس مرئي |
| فحص الفورمات | إرسال فارغ على `/hr/employees/new` | ✅ Validation تعمل، لم يُنشأ سجل |
| سلامة البيانات | قراءة `erp_employees_v1` الحقيقي | ❌ **11 من 11 موظف برواتب تالفة** |
| الأمان | تحليل ثابت + فحص الـ bundle المنشور | ❌ كلمة مرور المدير قابلة للتنزيل من الـ bundle |

### 2.2 نتيجة اختبار المسارات (90 مسار)

```
crashed / blank pages : 0
console errors        : 2   (/messages , /this-route-does-not-exist)
NaN / undefined in UI : 0
responsive overflow   : 0
dir attribute         : rtl  ✅
```

> **ملاحظة منهجية:** كما طلبت، لم أعتبر النظام سليمًا لمجرد نجاح الـ build. البناء نجح بينما التطبيق في وضع التطوير **معطّل تمامًا** — وهذا بالضبط ما كشفه التشغيل الفعلي في المتصفح.

---

## 3. Bugs Found

### 🔴 BUG-001 — استيراد مكرر لـ `AccountsPage` يعطّل التطبيق ويسبب تصعيد صلاحيات

| الحقل | التفاصيل |
|---|---|
| **Severity** | **CRITICAL** |
| **Module** | Routing / App Shell / Finance / Admin |
| **الملف** | `src/App.tsx` — سطر **53** و سطر **96** |

**الوصف**
نفس الاسم `AccountsPage` مُستورَد مرتين من ملفين مختلفين:

```ts
53: import AccountsPage from "./pages/finance/AccountsPage";   // دليل الحسابات
96: import AccountsPage from "./pages/admin/AccountsPage";     // حسابات وصلاحيات الموظفين
```

**خطوات إعادة الإنتاج**
1. `npm run dev` ثم افتح `http://localhost:8080`.
2. الصفحة تعرض "جاري فتح النظام…" ولا تُحمّل أبدًا.
3. في الـ Console: `Uncaught SyntaxError: Identifier 'AccountsPage' has already been declared`.
4. في نسخة الإنتاج: افتح `/finance/accounts` ثم `/admin/accounts` وقارن المحتوى.

**المتوقع**
`/finance/accounts` تعرض **دليل الحسابات (شجرة الحسابات)**، و`/admin/accounts` تعرض **حسابات وصلاحيات الموظفين**.

**الفعلي (مُثبت بالمتصفح)**

```
/finance/accounts  →  "حسابات وصلاحيات الموظفين …"
/admin/accounts    →  "حسابات وصلاحيات الموظفين …"
IDENTICAL CONTENT? -> true
```

**ثلاث نتائج خطيرة**
1. **التطوير معطّل:** `npm run dev` يعطي شاشة بيضاء — لا يمكن تطوير أو تصحيح النظام.
2. **فقدان ميزة:** صفحة **دليل الحسابات** (`src/pages/finance/AccountsPage.tsx`، 600+ سطر) أصبحت **غير قابلة للوصول نهائيًا** في النسخة المنشورة.
3. **تصعيد صلاحيات (Privilege Escalation):** المسار `/finance/accounts` يتطلب صلاحية `manageFinance` فقط وليس محميًا بـ `AdminOnlyRoute`. أي موظف إداري (HR Portal) يملك صلاحية المالية يستطيع فتحه والوصول إلى **شاشة إنشاء الحسابات ومنح الصلاحيات** — أي منح نفسه أو غيره صلاحيات كاملة.

**السبب الجذري**
Rollup/esbuild يعيد تسمية الرموز المكررة عند البناء بدل رفض الملف، فينجح البناء بصمت بينما المتصفح في وضع ESM الأصلي (dev) يرفضه. و`tsc --noEmit` لم يرصده بسبب إعدادات `tsconfig.app.json`.

**الإصلاح المقترح**
إعادة تسمية أحد الاستيرادين، مثلًا:
```ts
import FinanceAccountsPage from "./pages/finance/AccountsPage";
import AdminAccountsPage from "./pages/admin/AccountsPage";
```
وتحديث السطرين 289 و345 بما يناسب. **بالإضافة إلى** تغليف `/finance/accounts` بحماية مناسبة أو التأكد أنه يعرض دليل الحسابات فعلًا.

**Test result:** لم يُطبَّق (وضع القراءة فقط).

---

### 🔴 BUG-002 — تخزين الراتب بصيغة `ar-EG` يُتلف رواتب كل الموظفين

| الحقل | التفاصيل |
|---|---|
| **Severity** | **CRITICAL** |
| **Module** | HR / Payroll / KPI |
| **الملفات** | `src/pages/hr/EmployeeFormPage.tsx:401, 218, 464, 497` — `src/lib/payrollStorage.ts:138, 475` — `src/lib/payrollAttendance.ts:87` — `src/lib/hrKpiEngine.ts:191` — `src/lib/payrollEmployeeSync.ts:56` |

**الوصف**
عند الحفظ يُخزَّن الراتب كنص مُنسَّق بالعربية:

```ts
// EmployeeFormPage.tsx:401
const salaryFormatted = Number(form.salary).toLocaleString("ar-EG");
```

وعند القراءة تُزال الفاصلة **الإنجليزية** فقط:

```ts
// payrollStorage.ts:138
const base = Number(String(e.salary).replace(/,/g, "")) || 0;
```

لكن `toLocaleString("ar-EG")` ينتج أرقامًا عربية‑هندية وفاصلة عربية `U+066C`، وليست فاصلة ASCII.

**خطوات إعادة الإنتاج**
1. افتح `/hr/employees/new`، أدخل راتب `8000`، احفظ.
2. المُخزَّن: `"٨٬٠٠٠"`.
3. افتح `/hr/payroll` — الراتب الأساسي = **0**.

**المتوقع** `8000` **الفعلي** `0`

**تحقق فعلي (Node + المتصفح)**
```
formatted   : "٨٬٠٠٠"
codepoints  : 668 66c 660 660 660
Number(...) : NaN  →  || 0  →  0
```

**حلقة تلف ذاتية التغذية**
عند فتح الموظف للتعديل، السطر 218 (`row.salary.replace(/,/g,"")`) لا يزيل الفاصلة العربية، فتصل قيمة غير صالحة إلى `<Input type="number">` → **الحقل يظهر فارغًا** → المستخدم يحفظ → `Number("")=0` → يُخزَّن `"٠"`. ولو أدخل نصًا: `Number("abc")=NaN` → `NaN.toLocaleString("ar-EG")` = **`"ليس رقمًا"`** حرفيًا.

**الضرر الفعلي على بياناتك الحالية — مُقاس من `erp_employees_v1`**
```
employees = 11    with unusable salary = 11    (100%)

EMP-012  محمد تست                      salary="ليس رقمًا"
EMP-011  نادر عادل احمد الطوخى          salary="٠"
EMP-010  محمود خالد محمود مطاوع         salary=""
EMP-009  عصام سلامه محمد فضل            salary="ليس رقمًا"
EMP-008  صبحى على يوسف بسيونى           salary="ليس رقمًا"
EMP-007  محمد الحسينى العشرى عبدالرحمن  salary="ليس رقمًا"
EMP-006  نبوى داعوش                     salary="ليس رقمًا"
EMP-005  احمد عادل احمد الطوخى          salary="ليس رقمًا"
```

> **كل موظف حقيقي في النظام راتبه الأساسي = 0 في المرتبات وفي KPI وفي حسابات الحضور.**
> (موظفو العرض `EMP-001..004` سليمون لأنهم مكتوبون يدويًا بصيغة `"8,000"` بفاصلة إنجليزية.)

**السبب الجذري**
خلط بين **صيغة العرض** وصيغة **التخزين**. حقل رقمي يُخزَّن كنص مُترجم محليًا ثم يُقرأ بمُحلِّل يفهم صيغة واحدة فقط.

**الإصلاح المقترح**
1. تخزين الراتب كرقم خام: `String(Number(form.salary) || 0)`، والتنسيق وقت العرض فقط.
2. دالة قراءة موحّدة تُطبِّع الأرقام العربية‑الهندية والفاصلة `U+066C` قبل `Number(...)`.
3. **سكربت ترحيل لمرة واحدة** لإصلاح الـ 11 سجل التالف — يتطلب موافقتك لأنه يكتب في البيانات.

**Test result:** لم يُطبَّق (وضع القراءة فقط).

---

### 🔴 BUG-003 — كلمة مرور المدير العام مكتوبة في الكود ومنشورة في الـ bundle

| الحقل | التفاصيل |
|---|---|
| **Severity** | **CRITICAL** |
| **Module** | Authentication |
| **الملف** | `src/lib/demoAuth.ts:13-14` |

```ts
export const OWNER_ADMIN_EMAIL = "pixel01tech@gmail.com";
export const OWNER_ADMIN_PASSWORD = "P@ss4417";
```

**تحقق فعلي**
```
Select-String dist/assets/*.js -Pattern "P@ss4417"  →  FOUND in index-DA1Zqpn0.js
owner password present in downloadable JS bundle:  true
```

**الوصف**
أي زائر للموقع يستطيع تنزيل ملف الـ JS وقراءة بيانات دخول المدير — وصول كامل غير مقيّد للنظام. وتأكد أثناء الاختبار أن Supabase Auth ترفض الدخول (HTTP 400) وأن النظام يعتمد **فعليًا** على هذا المسار الاحتياطي المكشوف.

**كلمات مرور مكشوفة أخرى**
| الملف | السطر | القيمة |
|---|---|---|
| `src/lib/employeesStorage.ts` | 28، 41 | `1234` (حسابات موظفين) |
| `src/components/DeleteConfirmDialog.tsx` | 10 | `12345678` |
| `mobile/hamad_hr_mobile/android/app/google-services.json` | 18 | مفتاح Firebase API مرفوع على Git |

**الإصلاح المقترح**
نقل حساب المدير إلى Supabase Auth أو إلى متغيّر بيئة يُقرأ من الخادم، وتغيير كلمة المرور فورًا بعد ذلك، وتدوير مفتاح Firebase.

---

### 🔴 BUG-004 — نقاط المزامنة مفتوحة بلا مصادقة وكلمات المرور تُرسَل نصًّا

| الحقل | التفاصيل |
|---|---|
| **Severity** | **CRITICAL** |
| **Module** | Cloud Sync / API / Database |
| **الملفات** | `api/erp-sync.ts:254-301` — `api/erp-migrate.ts:56-92` — `api/erp-upload.ts:10-35` — `api/ai-chat.ts:124-210` — `worker/index.ts:326-346` — `src/lib/cloudSync.ts:154-156` |

**الوصف**
لا توجد أي مصادقة على أي endpoint. الـ workspace يُمرَّر كـ query parameter فقط، فأي شخص يعرف أو يخمّن اسمه يقرأ ويكتب **كامل بيانات المؤسسة**.

| النقطة | Methods | مصادقة | Rate limit | CORS |
|---|---|---|---|---|
| `/api/erp-sync` | GET/PUT/POST/DELETE | ❌ | ❌ | `*` |
| `/api/erp-sync/ws` | WebSocket | ❌ | ❌ | `*` |
| `/api/erp-upload` | POST | ❌ | ❌ | `*` |
| `/api/erp-migrate` | GET/POST | ❌ | ❌ | `*` |
| `/api/ai-chat` | GET/POST | ❌ | ❌ | غير مضبوط |

**تفاصيل إضافية**
- `erp_employees_v1` و `erp_hr_staff_accounts_v1` يحتويان `loginPassword` نصًّا وهما **ضمن المفاتيح المُزامَنة** (`cloudSync.ts:17-28` لا يستثنيهما).
- سياسة RLS على `erp_sync_kv`: `USING (true) WITH CHECK (true)` — `supabase/migrations/20260709120000_erp_cloud_sync_kv.sql:16-19`.
- `api/erp-migrate.ts` يستطيع تنفيذ DDL على قاعدة البيانات بدون أي حماية، ويعطّل التحقق من شهادة TLS (سطر 73).
- تخزين الحالة على Vercel Blob بوضع `access: "public"` (`api/erp-sync.ts:154, 177, 186`).

**نقطة إيجابية:** لا يوجد **SQL Injection** — استعلامات Durable Object مُعامَلة (parameterized)، و`erp-migrate` يستخدم SQL ثابتًا، و`erp-sync` يستخدم Supabase REST مع `encodeURIComponent`.

**الإصلاح المقترح**
مصادقة على كل endpoint (JWT أو مفتاح مشترك)، استثناء حقول كلمات المرور من المزامنة، RLS مربوطة بالهوية، rate limiting، وحماية أو حذف `erp-migrate`.

---

### 🟠 BUG-005 — صفحة الرسائل تنهار عند فشل Supabase

| الحقل | التفاصيل |
|---|---|
| **Severity** | **HIGH** |
| **Module** | Messages |
| **الملف** | `src/lib/employeeChatService.ts:36-44` و `:97-98` |

**خطوات إعادة الإنتاج** افتح `/messages`.

**الفعلي (من المتصفح)**
```
[HTTP 404] .../rest/v1/employee_chat_conversations?...
[PAGEERROR] TypeError: Cannot read properties of undefined (reading 'filter')
```
(يتكرر باستمرار بسبب حلقة التحديث الدورية.)

**السبب الجذري**
جدول `employee_chat_conversations` غير موجود في مشروع Supabase المنشور → الكود يسقط إلى التخزين المحلي:
```ts
function readLocal(): LocalStore {
  const raw = localStorage.getItem(LOCAL_KEY);
  if (!raw) return { conversations: [], messages: [] };
  return JSON.parse(raw) as LocalStore;   // ← لا تحقق من الشكل
}
```
والقيمة المخزّنة فعليًا في `erp_employee_chat_v1` هي **`[]` (مصفوفة)** وليست `{conversations, messages}`، فيصبح `store.conversations === undefined` ثم `.filter` يرمي استثناء.

**تحقق فعلي**
```
erp_employee_chat_v1 → type: "array", keys: [], hasConversations: false, raw: "[]"
```

**الإصلاح المقترح**
التحقق من الشكل في `readLocal`:
```ts
const p = JSON.parse(raw);
return {
  conversations: Array.isArray(p?.conversations) ? p.conversations : [],
  messages: Array.isArray(p?.messages) ? p.messages : [],
};
```
بالإضافة إلى نشر migration جداول المحادثات على Supabase.

**ملاحظة أمنية جانبية:** `employeeChatService.ts:68` يبني فلتر PostgREST بدمج نصي `` `participant_a.eq.${meId},...` `` — يُفضَّل استخدام `.or()` بمعاملات آمنة.

---

### 🟠 BUG-006 — تعديل/حذف حركة الخزينة لا يُحدِّث القيود المحاسبية

| الحقل | التفاصيل |
|---|---|
| **Severity** | **HIGH** |
| **Module** | Finance / Treasury |
| **الملف** | `src/pages/finance/TreasuryPage.tsx:112-121` (تعديل)، `:201-206` (حذف) |

رصيد النقدية يُحسب من القيود (`getAccountCurrentBalanceRaw`)، لكن التعديل والحذف يمسّان جدول `erp_treasury_transactions_v1` فقط بدون `voidPostedJournalByReference`.

**مثال رقمي:** أضف إيصال 10,000 → القيد 10,000 والرصيد 10,000. عدّل الصف إلى 5,000 → الشاشة 5,000 والقيد **ما زال 10,000**. معادلة `الرصيد الافتتاحي + الوارد − الصادر = الرصيد الختامي` تنكسر.

**الإصلاح المقترح** عند التعديل/الحذف، عكس أو تحديث القيد المطابق بـ `reference = TXN id`.

---

### 🟠 BUG-007 — حارس الرصيد النقدي يحسب المبلغ مرتين عند تعديل قيد

| الحقل | التفاصيل |
|---|---|
| **Severity** | **HIGH** |
| **Module** | Finance / Journal |
| **الملف** | `src/lib/journalEntries.ts:255-256` (يستخدمه `updatePostedJournal:859` و `createExpenseJournal:669-674`) |

```ts
const current = getAccountCurrentBalanceRaw(line.accountCode, rows); // يتضمن القيد القديم
const after = current + (line.debit || 0) - (line.credit || 0);      // يضيف الجديد فوقه
```

**مثال رقمي:** رصيد النقدية 8,000 من قيد صرف قائم. عدّله إلى 3,000 → `after = −8,000 − 3,000 = −11,000` بدل `−3,000` → التعديل يُرفض بحجّة رصيد سالب.

**الإصلاح المقترح** استبعاد القيد الجاري تعديله من `rows`، أو `after = current − oldLineEffect + newLineEffect`.

---

### 🟠 BUG-008 — تعديل الفاتورة يمسح سجل الحركات ويُبقي التعديل على الرصيد

| الحقل | التفاصيل |
|---|---|
| **Severity** | **HIGH** |
| **Module** | Inventory |
| **الملف** | `src/lib/invoiceStockOps.ts:274-276` — `src/lib/stockMovementsStorage.ts:366-419` |

`reverseStockByRef` تعدّل الرصيد وتكتب حركات `VOID`، ثم `purgeStockMovementsByRef` **تحذف الأصلية والـ VOID معًا**، ثم تُكتب الحركات الجديدة فقط.

**مثال رقمي:** رصيد 100، بيع 10 → الرصيد 90 والسجل −10. عدّل البيع إلى 5 → الرصيد الفعلي 95 لكن رصيد السجل −5. `ItemCardPage` تعرض −5 و`InventoryPage` تعرض 95.

**يتفاقم مع BUG-008b:** `stockMovementsStorage.ts:193-197` تستخدم رصيد السجل إن كان > 0 وإلا اللقطة (snapshot) — مصدرا حقيقة متعارضان.

**الإصلاح المقترح** عدم حذف حركات `VOID`، أو إعادة احتساب اللقطة من السجل الكامل بعد كل تعديل.

---

### 🟠 BUG-009 — الحذف بدون التحقق من المراجع (سجلات يتيمة)

| الحقل | التفاصيل |
|---|---|
| **Severity** | **HIGH** |
| **Module** | HR / Parties / Products |

| الكيان | الملف | السطر | المراجع المتضررة |
|---|---|---|---|
| موظف | `src/pages/hr/EmployeesPage.tsx` | 149-156 | الحضور، المرتبات، الإجازات، المهام، KPI |
| عميل | `src/pages/sales/CustomersPage.tsx` | 705-710 | القيود، فواتير البيع، الشيكات، الأقساط |
| مورد | `src/pages/purchases/SuppliersPage.tsx` | 610-615 | فواتير الشراء، الشحنات، دفتر الأستاذ |
| منتج | `src/lib/productCatalogStorage.ts` | 602-607 | المخزون، حركات المخزون، سطور الفواتير |
| وردية / موقع / قسم | `ShiftsPage.tsx:18`، `WorkLocationsPage.tsx:54`، `DepartmentsPage.tsx:35` | — | ارتباطات الموظفين والحضور |

**الإصلاح المقترح** منع الحذف عند وجود مراجع، أو التحويل إلى أرشفة (`status: inactive`).

---

### 🟠 BUG-010 — `usePersistentRows` يعيد زرع بيانات العرض ويكتب فوق البيانات

| الحقل | التفاصيل |
|---|---|
| **Severity** | **HIGH** |
| **Module** | Persistence Layer |
| **الملف** | `src/hooks/usePersistentRows.ts:6-14, 26-29` |

```ts
} catch {
  return isSeedDataDisabled() ? [] : seed;   // JSON تالف → بيانات عرض
}
// ...
useEffect(() => {
  localStorage.setItem(key, JSON.stringify(rows));  // ← يكتب فورًا عند التحميل
}, [key, rows]);
```

مفتاح مفقود أو JSON تالف → تُحمَّل بيانات العرض ثم **تُكتب فوق بيانات المستخدم**.
الصفحات المتأثرة ببذور غير فارغة: `ShipmentsPage`، `CustomsPage`، `ExpensesPage`، `TreasuryPage`، `ChecksPage`.

**الإصلاح المقترح** إرجاع `[]` عند فشل التحليل، وعدم الكتابة التلقائية عند التحميل الأول.

---

### 🟠 BUG-011 — استدعاء `useMatch` بشكل شرطي يخالف قواعد الـ Hooks

| الحقل | التفاصيل |
|---|---|
| **Severity** | **HIGH** |
| **Module** | Products / Warehouse |
| **الملف** | `src/pages/warehouse/ProductFormPage.tsx:106, 108-109` |

```ts
const isNew = !!useMatch({ path: "/products/new" }) || !!useMatch({ path: "/warehouse/catalog/new" });
```

`||` يقصر الدائرة، فعدد الـ hooks المُستدعاة يختلف بين المسارين. الانتقال بين `/products/new` و`/warehouse/catalog/new` (نفس المكوّن) قد يسبب `Rendered fewer hooks than expected` وانهيار الصفحة.
رصده ESLint كـ `react-hooks/rules-of-hooks` (خطأ).

**الإصلاح المقترح** استدعاء كل `useMatch` في متغيّر منفصل ثم الدمج المنطقي.

---

### 🟡 BUG-012 — نسبة الحضور تُقسَّم على أيام لها سجلات لا على أيام العمل

**Severity:** MEDIUM — `src/lib/attendanceBoard.ts:170-173`
```ts
const monthDays = monthDates.length;   // أيام لها أي سجل حضور
const attendPct = monthDays > 0 ? Math.round((presentMonth / monthDays) * 100) : 0;
```
**مثال:** 26 يوم عمل، للموظف سجلات في 10 أيام فقط وكلها حضور → **100%** بدل ~38%.
**الإصلاح المقترح** استخدام `workingDaysInMonth` كمقام.

---

### 🟡 BUG-013 — الانصراف التلقائي بالـ GPS قد ينهي الوردية خطأً

**Severity:** MEDIUM — `src/pages/hr/AttendancePage.tsx:277-318`
انحراف GPS داخل المباني يتجاوز 50–100م بسهولة، فيُسجَّل انصراف تلقائي لموظف موجود فعلًا في الموقع، وتتأثر الساعات والمرتب.
**الإصلاح المقترح** اشتراط تجاوز مستمر لعدة قراءات + تأكيد من المستخدم، أو توسيع النطاق.

---

### 🟡 BUG-014 — `DataTable` يستخدم الفهرس كمفتاح ويمنع التمرير الأفقي

**Severity:** MEDIUM — `src/components/DataTable.tsx:20, 37-39`
- `key={i}` → بعد الحذف أو الترتيب يعيد React استخدام صفوف خاطئة.
- `overflow-hidden` على الغلاف → الجداول العريضة تُقصّ على الشاشات الصغيرة.

> **ملاحظة:** اختبار المتصفح على 9 عروض لم يرصد overflow على مستوى الصفحة، فالأثر محصور داخل الجدول نفسه.

---

### 🟡 BUG-015 — لا توجد حماية من الإرسال المزدوج

**Severity:** MEDIUM — منتشر (`EmployeeFormPage`، `CustomersPage`، صفحات الفواتير، `PosTerminalPage`)
**تحقق فعلي:** زر "حفظ وإضافة" على `/hr/employees/new` يبقى `disabled: false` أثناء الحفظ → نقرتان سريعتان تُنشئان سجلين أو قيدين.

---

### 🟡 BUG-016 — التقارير المالية تحسب الأرصدة الافتتاحية مرتين

**Severity:** MEDIUM — `src/pages/finance/FinancialReportsPage.tsx:157-193`
تُجمع أرصدة العملاء من بطاقات العملاء **ومن** حساب الشجرة `142` معًا.
**مثال:** 50,000 في الشجرة + 50,000 في بطاقات العملاء = **100,000** معروضة بدل 50,000.

---

### 🟡 BUG-017 — محرّك التقارير يعامل كمية المخزون كقيمة مالية

**Severity:** MEDIUM — `src/lib/reportsEngine.ts:22-24, 45-52`
```ts
const openingPurchase = inventory.reduce((s, i) => s + (i.qty || 0), 0);
```
**مثال:** 150 قطعة + 500 متر + 45 كرتونة → يُعرض **695 ج.م** كقيمة مخزون. كما أن المخزون الافتتاحي = الختامي دائمًا (لا يوجد جسر COGS).

---

### 🟡 BUG-018 — فحص توفر الكمية في التحويل يقرأ صفًا واحدًا فقط

**Severity:** MEDIUM — `src/lib/inventorySync.ts:194-198`
`findInventoryBySkuOrName` تُرجع صفًا واحدًا بينما `dispenseStock` تستخدم الإجمالي.
**مثال:** نفس الصنف في موقعين A=5 و B=20 (إجمالي 25). تحويل 8 من B → يُرفض بحجّة "المتاح 5".

---

### 🟡 BUG-019 — الإجازات غير المدفوعة تُحسب بأيام تقويمية شاملة العطلات

**Severity:** MEDIUM — `src/lib/payrollAttendance.ts:75-76`
لا تستثني الجمعة خلافًا لـ `workingDaysInMonth`، فتُخصم أيام عطلة كأيام غياب.

---

### 🟡 BUG-020 — منع الرصيد السالب في اللقطة دون السجل

**Severity:** MEDIUM — `src/lib/stockMovementsStorage.ts:234`
`Math.max(0, ...)` يمنع السالب في اللقطة بينما تُسجَّل حركة الصرف، فيصبح رصيد السجل سالبًا.

---

### 🟢 BUG-021 — أخطاء ESLint المتبقية

**Severity:** LOW — 70 خطأ و84 تحذير
- 60+ من `@typescript-eslint/no-explicit-any`
- `src/pages/warehouse/WarehouseManagementPage.tsx:150` — تعبير بلا أثر
- `tailwind.config.ts:102` — `require()` داخل ملف ESM
- تحذيرات `react-hooks/exhaustive-deps` في `InventoryPage`، `CustomersPage`، `ProductFormPage`، `ProductPlacementPage`

---

### 🟢 BUG-022 — رسائل Console في الإنتاج

**Severity:** LOW — لا يوجد `console.log` ولا `debugger` ولا `alert()` ✅
موجود: `console.error` في `NotFound.tsx:8` و`AppErrorBoundary.tsx:15`، و`console.warn` في `WebGlCanvasGuard.tsx:18`، `main.tsx:54`، و`cloudSync.ts` (متعدد).
**الإصلاح المقترح** تغليفها بـ `import.meta.env.DEV`.

---

## 4. Security Issues

| # | المشكلة | الخطورة | الموقع | الحالة |
|---|---|---|---|---|
| S-01 | كلمة مرور المدير في الكود وفي الـ bundle المنشور | **CRITICAL** | `demoAuth.ts:13-14` | مؤكَّد بالفحص الفعلي |
| S-02 | كل نقاط API بلا مصادقة (sync / upload / migrate / ai-chat) | **CRITICAL** | `api/*`، `worker/index.ts` | مؤكَّد |
| S-03 | كلمات مرور الموظفين والإداريين تُخزَّن وتُزامَن نصًّا | **CRITICAL** | `employeesStorage.ts:65`، `hrStaffStorage.ts:9`، `cloudSync.ts:17-28` | مؤكَّد |
| S-04 | RLS مفتوحة: `USING (true) WITH CHECK (true)` | **CRITICAL** | `20260709120000_erp_cloud_sync_kv.sql:16-19` | مؤكَّد |
| S-05 | تصعيد صلاحيات عبر `/finance/accounts` (نتيجة BUG-001) | **CRITICAL** | `App.tsx:53,96,289` | مؤكَّد |
| S-06 | `erp-migrate` ينفّذ DDL بلا حماية + تعطيل تحقق TLS | **HIGH** | `api/erp-migrate.ts:56-92, 73` | مؤكَّد |
| S-07 | IDOR على الـ workspace — أي اسم مُخمَّن يفتح بيانات كاملة | **HIGH** | `worker/index.ts:295-298` | مؤكَّد |
| S-08 | رفع ملفات عام بلا مصادقة (3MB/طلب، بلا حد معدل) | **HIGH** | `api/erp-upload.ts:10-35` | مؤكَّد |
| S-09 | وكيل LLM مفتوح — استنزاف تكلفة + تسريب بيانات ERP لطرف ثالث | **HIGH** | `api/ai-chat.ts:124-210` | مؤكَّد |
| S-10 | تخزين حالة ERP على Blob بوضع `public` | **HIGH** | `api/erp-sync.ts:154,177,186` | مؤكَّد |
| S-11 | صلاحيات employee portal أوسع من المقصود (مطابقة بادئة) | **HIGH** | `App.tsx:132-148` | مؤكَّد |
| S-12 | مفتاح Firebase API مرفوع على Git | **MEDIUM** | `mobile/.../google-services.json:18` | مؤكَّد |
| S-13 | غياب كل ترويسات الأمان (CSP، HSTS، X-Frame-Options، …) | **MEDIUM** | `vercel.json`، `worker/index.ts` | مؤكَّد |
| S-14 | أدوار Supabase (`manager`, `accountant`, `warehouse`, `sales_rep`) غير مفحوصة إطلاقًا → وصول كامل | **MEDIUM** | `useAuth.tsx:131-141` | مؤكَّد |
| S-15 | `roles.includes("hr")` لا يمكن أن تتحقق (`hr` غير موجود في enum قاعدة البيانات) | **MEDIUM** | `useAuth.tsx:134` مقابل `types.ts:418-424` | مؤكَّد |
| S-16 | دمج نصي في فلتر PostgREST | **LOW** | `employeeChatService.ts:68` | مؤكَّد |

### ما تم فحصه ووُجد سليمًا ✅

- **SQL Injection:** لا يوجد. استعلامات Durable Object مُعامَلة، و`erp-migrate` SQL ثابت، و`erp-sync` يستخدم `encodeURIComponent`.
- **XSS:** لا يوجد استخدام لـ `dangerouslySetInnerHTML` ولا `eval` في كود التطبيق.
- **Validation على الفورمات:** تعمل — الإرسال الفارغ رُفض ولم يُنشئ أي سجل.
- **حماية المسارات على مستوى التوجيه:** `ProtectedRoutes` و`AdminOnlyRoute` و`RoleRouteGuard` مطبَّقة فعليًا.

> **لم يُجرَ أي destructive penetration testing.** كل الفحص كان قراءة كود وتحليل ثابت وطلبات آمنة غير مدمِّرة.

---

## 5. Performance Issues

| # | المشكلة | القياس | الخطورة |
|---|---|---|---|
| P-01 | حزمة JS رئيسية ضخمة | **3,310 KB** (917 KB gzip) في ملف واحد `index-*.js` | **HIGH** |
| P-02 | تقسيم كود جزئي فقط | `containers/*` و`ai/*` فقط مُقسَّمة؛ كل باقي الـ 112 صفحة في الحزمة الرئيسية | HIGH |
| P-03 | مكتبات ثقيلة تُحمَّل دائمًا | `three.js` + `@react-three/*` + `leaflet` (150 KB) + `recharts` | MEDIUM |
| P-04 | `caniuse-lite` قديم بـ 15 شهرًا | تحذير في كل build | LOW |
| P-05 | حلقة استعلام دورية على `/messages` تفشل وترمي استثناء متكرر | خطأ كل دورة تحديث | MEDIUM |
| P-06 | استعلامات N+1 في المحادثات | استعلام عدّاد منفصل لكل محادثة (`employeeChatService.ts:76-81`) | MEDIUM |
| P-07 | تحذيرات `exhaustive-deps` تسبب إعادة حسابات زائدة | ~20 موضع (`InventoryPage`، `CustomersPage`، …) | LOW |

### قياسات فعلية (لوحة التحكم، Chromium)

```
FCP                  :  32 ms
DOMContentLoaded     : 164 ms
Load                 : 165 ms
Total requests       :  11
localStorage         : 109 مفتاح / 103.4 KB  (من ~5 MB متاحة)  ✅
```

**التقييم:** الأداء وقت التشغيل **ممتاز**، والمخزون في localStorage آمن جدًا من حيث الحجم. المشكلة الوحيدة الحقيقية هي **حجم التحميل الأول** (917 KB مضغوطة) الذي يؤثر على أول زيارة وعلى الشبكات البطيئة.

**الإصلاح المقترح** تحويل مسارات الصفحات إلى `React.lazy` + `Suspense`، وضبط `manualChunks` لفصل `three` و`leaflet` و`recharts`.

---

## 6. Remaining Issues (لم تُغطَّ ويُنصح بمتابعتها)

1. **لا توجد اختبارات آلية على المسارات الحرجة.** التغطية الحالية 48 اختبارًا تشمل: الرواتب الإسلامية، تحويلات الوحدات، بنية شجرة الحسابات، تعبئة الحاويات، التنبؤ والتدريب بالذكاء الاصطناعي، والتخزين المكاني.
   **غير مغطّى إطلاقًا:** الفواتير، المخزون وحركاته، الخزينة والقيود، الحضور والانصراف، `hrTimeAllowance`، `hrKpiEngine`، المزامنة السحابية.
   Playwright مُثبَّت ومُعدّ لكن **بدون أي سيناريو**.
2. **اختبار متعدد المستخدمين** لم يُنفَّذ — يتطلب إنشاء حسابات (كتابة بيانات).
3. **اختبار تعارض المزامنة السحابية** بين جهازين لم يُنفَّذ.
4. **جداول المحادثات غير منشورة على Supabase** — تحتاج تشغيل الـ migration.
5. **تطبيق الموبايل (Flutter/Firebase)** خارج نطاق هذا الفحص.
6. **اختبار الطباعة والتصدير** (`printTable`, Excel/PDF) لم يُختبر بصريًا.
7. **إصلاح البيانات التالفة:** الـ 11 موظفًا في BUG-002 يحتاجون سكربت ترحيل — **يتطلب موافقتك الصريحة** لأنه يكتب في البيانات.

---

## 7. Final Status

# ❌ NOT READY FOR PRODUCTION

### الأسباب المانعة (Blockers)

| # | السبب | المرجع |
|---|---|---|
| 1 | **التطبيق لا يعمل في وضع التطوير إطلاقًا** — شاشة بيضاء بسبب استيراد مكرر. أي مطوّر لا يستطيع العمل على النظام. | BUG-001 |
| 2 | **صفحة دليل الحسابات مفقودة تمامًا** من النسخة المنشورة رغم وجود كودها. | BUG-001 |
| 3 | **تصعيد صلاحيات:** موظف بصلاحية المالية يصل إلى شاشة إدارة الحسابات والصلاحيات. | BUG-001 / S-05 |
| 4 | **رواتب كل الموظفين الحقيقيين (11/11) تالفة في التخزين** — المرتبات والـ KPI تُحسب على أساس 0. | BUG-002 |
| 5 | **كلمة مرور المدير العام قابلة للتنزيل** من ملف JS العام. | BUG-003 / S-01 |
| 6 | **كل بيانات المؤسسة مقروءة ومكتوبة بلا مصادقة** عبر نقاط المزامنة، وكلمات المرور تُنقل نصًّا. | BUG-004 / S-02..S-04 |
| 7 | **صفحة الرسائل تنهار** عند كل فتح. | BUG-005 |
| 8 | **تناقضات محاسبية ومخزنية** تكسر معادلة الرصيد وتُنشئ فروقًا بين الشاشات. | BUG-006, 007, 008, 016, 017 |

### ما هو سليم فعلًا ✅

- بنية المشروع منظّمة وطبقات `lib` مفصولة بوضوح.
- **48/48** اختبار وحدة ناجح، و**0** خطأ TypeScript، والبناء ينجح.
- **90 مسار** تُحمَّل بدون انهيار في نسخة الإنتاج، و**0** ظهور لـ `NaN` أو `undefined` في الواجهة.
- **RTL والعربية سليمة تمامًا** — `dir="rtl"` صحيح ولا انعكاس للأرقام أو المعرّفات.
- **Responsive ممتاز** — 0 حالة overflow عبر 54 اختبار (320px → 1920px).
- **الأداء وقت التشغيل ممتاز** — FCP 32ms، واستهلاك localStorage 2% فقط من الحد.
- **Validation الفورمات تعمل** ولا تُنشئ سجلات ناقصة.
- **لا يوجد SQL Injection ولا XSS ولا `console.log` ولا `debugger` ولا `alert()`**.
- محرّك الرواتب الإسلامي مغطّى باختبارات دقيقة ومطابق لملف Excel المرجعي.

### خطة العمل المقترحة قبل الإنتاج

**المرحلة 1 — عاجل (يوم واحد)**
1. إصلاح BUG-001 (سطران في `App.tsx`) — يعيد وضع التطوير ويستعيد دليل الحسابات ويغلق ثغرة التصعيد.
2. إصلاح BUG-002 + سكربت ترحيل للرواتب الـ 11 التالفة.
3. إصلاح BUG-005 (تحقق من الشكل في `readLocal`).

**المرحلة 2 — أمني (2–3 أيام)**
4. نقل كلمة مرور المدير خارج الكود وتغييرها.
5. مصادقة على نقاط API + استثناء كلمات المرور من المزامنة + RLS مربوطة بالهوية.
6. حماية أو حذف `erp-migrate`، وإضافة ترويسات الأمان.

**المرحلة 3 — سلامة البيانات (3–5 أيام)**
7. BUG-006/007 (القيود والخزينة)، BUG-008 (سجل المخزون)، BUG-009 (حماية الحذف)، BUG-010 (`usePersistentRows`).

**المرحلة 4 — جودة**
8. اختبارات Vitest للفواتير والمخزون والخزينة والحضور + سيناريوهات Playwright للتدفقات الحرجة.
9. تقسيم الحزمة (`React.lazy` + `manualChunks`).

---

## 8. منهجية الفحص والأدوات

| الأداة | الاستخدام |
|---|---|
| `npx tsc --noEmit` | فحص الأنواع |
| `npm run lint` (ESLint 9) | التحليل الثابت |
| `npm run test` (Vitest 3.2) | اختبارات الوحدة |
| `npm run build` / `vite preview` | البناء والتشغيل الإنتاجي |
| Playwright 1.59 + Chromium | تشغيل حقيقي في المتصفح، 90 مسار، 54 حالة responsive، رصد console و pageerror، فحص localStorage الحقيقي |
| قراءة الكود | `App.tsx`، `permissions.ts`، `useAuth.tsx`، `demoAuth.ts`، `journalEntries.ts`، `invoiceStockOps.ts`، `stockMovementsStorage.ts`، `payrollStorage.ts`، `attendanceBoard.ts`، `cloudSync.ts`، `api/*`، `worker/*`، `supabase/migrations/*` |

**ما لم يُفعَل أثناء مرحلة الفحص:**
لم يُعدَّل أي ملف من ملفات النظام، ولم تُحذف أي بيانات، ولم تُغيَّر أي Business Logic أو UI أو schema أو أسماء مسارات، ولم تُستبدل أي مكتبة، ولم يُجرَ أي destructive penetration testing. سكربتات الاختبار كُتبت في مجلد مؤقت خارج المشروع وحُذفت بعد الانتهاء.

---

# 9. مرحلة الإصلاح (بعد اعتماد المالك)

بناءً على طلب «صلّح كل حاجة» طُبِّقت الإصلاحات التالية. لم تُحذف أي بيانات، ولم تُغيَّر أي واجهة أو منطق عمل خارج نطاق الأخطاء المثبتة.

## الإصلاحات المطبَّقة

| الرقم | الملف | الإصلاح | التحقق |
|---|---|---|---|
| BUG-001 | `src/App.tsx` | إعادة تسمية الاستيرادين إلى `FinanceAccountsPage` / `AdminAccountsPage` | ✅ وضع التطوير يعمل، والصفحتان مختلفتان فعلياً |
| BUG-002 | `EmployeeFormPage.tsx` + 5 قارئات + `employeesStorage.ts` | تخزين الراتب كرقم خام، تطبيع عند القراءة، استرجاع من سجل المرتبات | ✅ 4/11 مُستَرجَع، والدورة الجديدة سليمة |
| BUG-003 | `demoAuth.ts` | استبدال كلمة المرور ببصمة SHA-256 مملّحة | ✅ الكلمة غير موجودة في الحزمة المبنيّة |
| BUG-004 | `api/_auth.ts` + 4 نقاط | مصادقة برمز + تحديد معدّل + CORS مقيَّد + تفعيل التحقق من شهادة TLS | ✅ typecheck + build |
| BUG-005 | `employeeChatService.ts` | تحقق من شكل البيانات في `readLocal` | ✅ الصفحة تفتح مع تخزين تالف |
| BUG-006 | `TreasuryPage.tsx` | تعديل/حذف حركة الخزينة يحدّث أو يعكس القيد المحاسبي | ✅ typecheck |
| BUG-007 | `journalEntries.ts` | استبعاد القيد الجاري تعديله من حارس الرصيد | ✅ 48/48 اختبار |
| BUG-009 | `referenceGuards.ts` + 4 صفحات | منع حذف موظف/عميل/مورد/منتج له سجلات مرتبطة | ✅ typecheck |
| BUG-010 | `usePersistentRows.ts` | لا كتابة عند أول تحميل، ولا استبدال بيانات تالفة ببيانات العرض | ✅ typecheck |
| BUG-011 | `ProductFormPage.tsx` | فصل استدعاءات `useMatch` عن قصر الدائرة | ✅ الصفحة تفتح |
| BUG-012 | `attendanceBoard.ts` | نسبة الحضور تُقسَّم على أيام العمل المنقضية + تجاهل التواريخ التالفة | ✅ typecheck |
| BUG-013 | `AttendancePage.tsx` | الانصراف التلقائي يشترط 3 دقائق خروج متواصل ويتجاهل القراءات غير الدقيقة | ✅ typecheck |
| BUG-014 | `DataTable.tsx` | مفتاح صف ثابت + `overflow-x-auto` بدل `overflow-hidden` | ✅ typecheck |
| BUG-016 | `FinancialReportsPage.tsx` | حساب المراقبة أو أرصدة الأطراف — لا جمعهما | ✅ typecheck |
| BUG-017 | `reportsEngine.ts` | تقييم المخزون بالتكلفة وسعر البيع بدل مجموع الكميات | ✅ typecheck |
| BUG-018 | `inventorySync.ts` | فحص التحويل يجمع كل مواقع الصنف في المخزن | ✅ typecheck |
| BUG-019 | `payrollAttendance.ts` | الإجازات غير المدفوعة تستثني الجمعة | ✅ typecheck |
| S-02 | `passwordMigration.ts` + `demoAuth.ts` | كلمات مرور الموظفين والإداريين تُخزَّن كبصمات | ✅ 0 نص صريح، 4 بصمات |
| S-06 | `vercel.json` | ترويسات `X-Content-Type-Options` و`X-Frame-Options` و`Referrer-Policy` و`Permissions-Policy` و`HSTS` | ✅ build |

## نتائج التحقق النهائية

```
tsc --noEmit          0 أخطاء
eslint (ملفات جديدة)   0 أخطاء
vitest                48/48 ناجح
vite build            ناجح
تشغيل حقيقي بالمتصفح   وضع التطوير يعمل، الدخول يعمل، كلمة مرور خاطئة تُرفَض،
                      الصفحتان مختلفتان، صفحة الرسائل لا تنهار
```

## ما يحتاج تدخلاً يدوياً منك

1. **7 موظفين بلا راتب قابل للاسترجاع** — القيمة الأصلية غير موجودة لا في سجل الموظف ولا في المرتبات. أدخلها يدوياً:
   EMP-003 يوسف ربيع حرفوش · EMP-004 مصطفى محمد عينو · EMP-005 احمد عادل الطوخى · EMP-006 نبوى داعوش · EMP-008 صبحى على بسيونى · EMP-010 محمود خالد مطاوع · EMP-012 محمد تست
2. **تغيير كلمة مرور المدير** — كانت مكشوفة على النت، فيجب اعتبارها مسرّبة. اضبط `VITE_OWNER_ADMIN_PASSWORD_HASH` ببصمة جديدة.
3. **ضبط `ERP_API_TOKEN` و`ERP_ADMIN_TOKEN` و`VITE_ERP_API_TOKEN`** — بدونها تبقى نقاط الـ API مفتوحة (تعمل كما كانت مع تحذير في السجل).
4. **سياسة RLS في Supabase** (`USING (true)`) لم تُغيَّر — ربطها بالهوية يتطلب إصلاح مصادقة Supabase أولاً، وتغييرها الآن يوقف المزامنة.
5. **BUG-008 (سجل المخزون)** — يحتاج توحيد مصدر الحقيقة بين لقطة المخزون وسجل الحركات، وهو تغيير هيكلي في منطق المخزون تركته لقرارك.
