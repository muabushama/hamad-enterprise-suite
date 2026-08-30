# توليد بيانات شجرة الحسابات v3 لـ Firestore (مجلد seed-data في جذر المشروع)
# التشغيل من جذر الويب: npm run export:chart
# ثم استيراد المجلد seed-data/chart_of_accounts إلى مجموعة chart_of_accounts في Firebase Console
# أو استخدم أداة Firebase Admin لرفع الدفعات.

$ErrorActionPreference = "Stop"
$webRoot = Resolve-Path (Join-Path $PSScriptRoot "..\..\..")
Set-Location $webRoot
Write-Host "Exporting chart of accounts from TypeScript seed..."
npm run export:chart
$seedDir = Join-Path $webRoot "seed-data\chart_of_accounts"
$count = (Get-ChildItem $seedDir -Filter "*.json").Count
Write-Host ""
Write-Host "Ready: $count documents in $seedDir"
Write-Host "Firestore collection: chart_of_accounts (document ID = account code, e.g. 1461.json -> doc 1461)"
Write-Host "Rules deployed: chart_of_accounts readable by signed-in users, writable by manageFinance."
Write-Host ""
Write-Host "Next: Firebase Console -> Firestore -> Import data (or batch write via Admin SDK)."
