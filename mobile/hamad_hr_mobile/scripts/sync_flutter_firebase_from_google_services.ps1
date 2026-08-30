# Reads android/app/google-services.json and writes assets/firebase/android.firebase.json for Dart.
$ErrorActionPreference = "Stop"
$root = Split-Path -Parent $PSScriptRoot
$gs = Join-Path $root "android\app\google-services.json"
$outDir = Join-Path $root "assets\firebase"
$out = Join-Path $outDir "android.firebase.json"
if (-not (Test-Path $gs)) {
    Write-Error "Missing google-services.json. Add Android app in Firebase and download the file."
}
$j = Get-Content $gs -Raw | ConvertFrom-Json
$client = $j.client[0]
$apiKey = $client.api_key[0].current_key
$appId = $client.client_info.mobilesdk_app_id
$sender = $j.project_info.project_number
$projectId = $j.project_info.project_id
$bucket = $j.project_info.storage_bucket
New-Item -ItemType Directory -Force -Path $outDir | Out-Null
$obj = [ordered]@{
    apiKey              = $apiKey
    appId               = $appId
    messagingSenderId   = "$sender"
    projectId           = $projectId
    storageBucket       = $bucket
}
($obj | ConvertTo-Json -Depth 5) | Set-Content -Encoding utf8 $out
Write-Host ('Wrote: ' + $out)
