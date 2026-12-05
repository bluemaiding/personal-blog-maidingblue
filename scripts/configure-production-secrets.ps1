$ErrorActionPreference = 'Stop'
Set-Location (Join-Path $PSScriptRoot '..')

function Read-Secret([string]$Prompt) {
    $secure = Read-Host $Prompt -AsSecureString
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try {
        return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    } finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
    }
}

function Set-WorkerSecret([string]$WorkerName, [string]$Name, [string]$Value) {
    if ([string]::IsNullOrWhiteSpace($Value)) {
        throw "The value for $Name is empty."
    }
    $Value | & npx.cmd wrangler secret put $Name --name $WorkerName | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw "Failed to configure $Name for $WorkerName."
    }
    Write-Output "Configured $Name for $WorkerName"
}

try {
    & npx.cmd wrangler whoami | Out-Null
    if ($LASTEXITCODE -ne 0) {
        throw 'Cloudflare is not authenticated. Run npx wrangler login first.'
    }

    $config = Get-Content -Raw -LiteralPath 'wrangler.jsonc' | ConvertFrom-Json
    $siteKey = $config.vars.TURNSTILE_SITE_KEY
    if ([string]::IsNullOrWhiteSpace($siteKey)) {
        throw 'TURNSTILE_SITE_KEY is missing from wrangler.jsonc.'
    }

    Write-Output 'Choose the password you will use at /admin.html.'
    Write-Output 'Input is hidden. Use at least 12 characters and store it in your password manager.'
    $admin = Read-Secret 'Admin password'
    $confirmation = Read-Secret 'Admin password again'
    if ($admin.Length -lt 12) {
        throw 'The admin password must contain at least 12 characters.'
    }
    if ($admin -cne $confirmation) {
        throw 'The two passwords do not match.'
    }

    $bytes = New-Object byte[] 48
    $random = [Security.Cryptography.RandomNumberGenerator]::Create()
    try {
        $random.GetBytes($bytes)
    } finally {
        $random.Dispose()
    }
    $salt = ($bytes | ForEach-Object { $_.ToString('x2') }) -join ''

    $widgetJson = & npx.cmd wrangler turnstile widget get $siteKey --json
    if ($LASTEXITCODE -ne 0) {
        throw 'Could not read the Turnstile widget.'
    }
    $widget = $widgetJson | Out-String | ConvertFrom-Json
    if ([string]::IsNullOrWhiteSpace($widget.secret)) {
        throw 'The Turnstile secret was not returned.'
    }

    foreach ($workerName in @('website-latest', 'blog')) {
        Set-WorkerSecret $workerName 'ADMIN_TOKEN' $admin
        Set-WorkerSecret $workerName 'IP_HASH_SALT' $salt
        Set-WorkerSecret $workerName 'TURNSTILE_SECRET_KEY' $widget.secret
    }
    Write-Output 'All production secrets are configured for both Workers. No secret was written to the repository.'
} catch {
    Write-Error $_
    Write-Output 'No further changes were made. Fix the issue and run this script again.'
}

Read-Host 'Press Enter to close this window'
