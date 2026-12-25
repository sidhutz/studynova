# Run only in a separate PowerShell process. Credentials never enter Vite.
$ErrorActionPreference='Stop'
Add-Type -AssemblyName System.Security
$root=Join-Path $env:LOCALAPPDATA 'StudyNovaAI'
$encoded=[IO.File]::ReadAllBytes((Join-Path $root 'oauth.bin'))
$bytes=[Security.Cryptography.ProtectedData]::Unprotect($encoded,$null,'CurrentUser')
$client=([Text.Encoding]::UTF8.GetString($bytes)|ConvertFrom-Json).web
$env:WEB_ORIGIN='http://127.0.0.1:5173'
if($client.redirect_uris -notcontains ($env:WEB_ORIGIN+'/api/v1/auth/google/callback')){throw 'Local callback not registered'}
$env:GOOGLE_CLIENT_ID=$client.client_id
$env:GOOGLE_CLIENT_SECRET=$client.client_secret
$env:GOOGLE_SIGN_IN_ENABLED='true'
$env:COOKIE_SECURE='false'
try {
    & "$PSScriptRoot\.venv\Scripts\python.exe" -B "$PSScriptRoot\dev_auth.py"
} finally {
    $env:GOOGLE_CLIENT_SECRET=$null
    $env:GOOGLE_CLIENT_ID=$null
}
