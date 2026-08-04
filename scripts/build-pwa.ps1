<#
.SYNOPSIS
  Builds the Flutter app as an installable PWA pointed at a deployed API.

.DESCRIPTION
  The API origin is compile-time constant (String.fromEnvironment in
  app/lib/core/api_config.dart), so it must be passed at build time — there is
  no runtime env var to change afterwards. Forgetting --dart-define produces a
  build that silently talks to 127.0.0.1:3000 and fails on every request.

.PARAMETER ApiBaseUrl
  Origin of the deployed API, no trailing slash.
  e.g. https://silicon-api.onrender.com

.EXAMPLE
  ./scripts/build-pwa.ps1 -ApiBaseUrl https://silicon-api.onrender.com
#>
param(
    [Parameter(Mandatory = $true)]
    [string]$ApiBaseUrl
)

$ErrorActionPreference = 'Stop'

if ($ApiBaseUrl -notmatch '^https?://') {
    throw "ApiBaseUrl must start with http:// or https:// — got '$ApiBaseUrl'"
}
if ($ApiBaseUrl.EndsWith('/')) {
    $ApiBaseUrl = $ApiBaseUrl.TrimEnd('/')
    Write-Host "Trimmed trailing slash -> $ApiBaseUrl"
}
if ($ApiBaseUrl -match '^http://' -and $ApiBaseUrl -notmatch 'localhost|127\.0\.0\.1') {
    Write-Warning "Origin is plain http://. A PWA served over HTTPS cannot call it (mixed content) and the camera/QR scanner will be blocked."
}

$appDir = Join-Path $PSScriptRoot '..\app' | Resolve-Path

Push-Location $appDir
try {
    Write-Host "Building PWA against $ApiBaseUrl ..." -ForegroundColor Cyan

    & flutter build web `
        --release `
        --pwa-strategy=offline-first `
        --dart-define=API_BASE_URL=$ApiBaseUrl

    if ($LASTEXITCODE -ne 0) { throw "flutter build web failed with exit code $LASTEXITCODE" }

    $out = Join-Path $appDir 'build\web'
    Write-Host ""
    Write-Host "Built: $out" -ForegroundColor Green
    Write-Host "Deploy with:  cd `"$out`" ; vercel deploy --prod" -ForegroundColor Green
}
finally {
    Pop-Location
}
