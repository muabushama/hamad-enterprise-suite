# Deploy Firestore rules to the project in .firebaserc (default: gmarek-9b851).
# Requires: npm i -g firebase-tools  AND  firebase login  (Google account with access to the project).
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root
Write-Host "Deploying firestore.rules from: $root"
firebase deploy --only firestore:rules --project gmarek-9b851
if ($LASTEXITCODE -ne 0) {
    Write-Host ""
    Write-Host "If you see HTTP 403: the Google account used by 'firebase login' needs access to project gmarek-9b851."
    Write-Host "Fix: https://console.developers.google.com/iam-admin/iam?project=gmarek-9b851"
    Write-Host "Or publish rules manually: Firebase Console -> Firestore -> Rules -> paste firestore.rules -> Publish"
    exit $LASTEXITCODE
}
