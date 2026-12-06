param(
    [Parameter(Mandatory = $true)][string]$InputPath,
    [string]$Server = 'https://blog.bluemaiding.workers.dev',
    [string]$ReportPath = '',
    [switch]$AllowEnvironmentPasswordForTests,
    [switch]$NoPause
)

$ErrorActionPreference = 'Stop'
$root = Join-Path $PSScriptRoot '..'
Set-Location $root
Add-Type -AssemblyName System.Net.Http

function Read-Secret([string]$Prompt) {
    $secure = Read-Host $Prompt -AsSecureString
    $pointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try {
        return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($pointer)
    } finally {
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($pointer)
    }
}

function Get-NoteKey([string]$Content, [string]$Date, [string]$Time) {
    $encoded = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes($Content))
    return "$encoded|$Date|$Time"
}

function Invoke-Api($Client, [string]$Method, [string]$Url, $Payload, [string]$Origin) {
    $request = New-Object System.Net.Http.HttpRequestMessage
    if ($Method -eq 'Post') { $request.Method = [System.Net.Http.HttpMethod]::Post }
    else { $request.Method = [System.Net.Http.HttpMethod]::Get }
    $request.RequestUri = [Uri]$Url
    if ($Method -eq 'Post') {
        $json = $Payload | ConvertTo-Json -Compress -Depth 6
        $request.Content = New-Object System.Net.Http.StringContent($json, [Text.Encoding]::UTF8, 'application/json')
        $request.Headers.Add('Origin', $Origin)
    }
    $response = $Client.SendAsync($request).GetAwaiter().GetResult()
    $body = $response.Content.ReadAsStringAsync().GetAwaiter().GetResult()
    if (-not $response.IsSuccessStatusCode) {
        $shortBody = $body
        if ($shortBody.Length -gt 500) { $shortBody = $shortBody.Substring(0, 500) }
        throw "HTTP $([int]$response.StatusCode): $shortBody"
    }
    if ([string]::IsNullOrWhiteSpace($body)) { return $null }
    return $body | ConvertFrom-Json
}

function Save-Report([string]$Path, $Report) {
    $directory = Split-Path -Parent $Path
    if (-not [IO.Directory]::Exists($directory)) { [IO.Directory]::CreateDirectory($directory) | Out-Null }
    $json = $Report | ConvertTo-Json -Depth 7
    [IO.File]::WriteAllText($Path, $json, (New-Object System.Text.UTF8Encoding($false)))
}

$exitCode = 0
$password = $null
$client = $null
try {
    if (-not [IO.File]::Exists($InputPath)) { throw "Input file not found: $InputPath" }
    $data = [IO.File]::ReadAllText($InputPath, [Text.Encoding]::UTF8) | ConvertFrom-Json
    $notes = @($data.notes)
    if ($notes.Count -eq 0 -or [int]$data.count -ne $notes.Count) {
        throw 'The input count is empty or inconsistent.'
    }
    $Server = $Server.TrimEnd('/')
    if (-not $ReportPath) { $ReportPath = Join-Path $root '.publisher-state/netease-import-report.json' }
    $ReportPath = [IO.Path]::GetFullPath($ReportPath)

    if ($AllowEnvironmentPasswordForTests) {
        if ($Server -notmatch '^http://(127\.0\.0\.1|localhost)(:\d+)?$') {
            throw 'Environment passwords are allowed only for local tests.'
        }
        $password = $env:TEST_ADMIN_TOKEN
    } else {
        Write-Output "$($notes.Count) confirmed notes will be imported without moods."
        Write-Output 'Existing matching notes will be skipped. Your password is hidden and not saved.'
        $password = Read-Secret 'Admin password'
    }
    if ([string]::IsNullOrWhiteSpace($password)) { throw 'The admin password is empty.' }

    $client = New-Object System.Net.Http.HttpClient
    $client.Timeout = [TimeSpan]::FromSeconds(30)
    $client.DefaultRequestHeaders.UserAgent.ParseAdd('BluemaidingNotesImporter/1.0')
    $client.DefaultRequestHeaders.Authorization = New-Object System.Net.Http.Headers.AuthenticationHeaderValue('Bearer', $password)

    $existing = @{}
    $offset = 0
    do {
        $page = Invoke-Api $client 'Get' "$Server/api/notes?limit=100&offset=$offset" $null $Server
        $items = @($page.notes)
        foreach ($item in $items) {
            $key = Get-NoteKey ([string]$item.content) ([string]$item.notedOn) ([string]$item.notedTime)
            $existing[$key] = $true
        }
        if ($items.Count -eq 0 -or -not $page.hasMore) { break }
        $offset += $items.Count
    } while ($true)
    Write-Output "Found $($existing.Count) existing note keys on the server."

    $report = [ordered]@{
        startedAt = (Get-Date).ToString('o')
        server = $Server
        inputCount = $notes.Count
        published = @()
        skippedExisting = @()
        skippedDuplicateInput = @()
        failed = $null
        completed = $false
    }
    $inputKeys = @{}
    $processed = 0
    foreach ($note in $notes) {
        $date = [string]$note.notedOn
        $time = [string]$note.notedTime
        $content = [string]$note.content
        if ($date -notmatch '^\d{4}-\d{2}-\d{2}$' -or $time -notmatch '^(?:[01]\d|2[0-3]):[0-5]\d$') {
            throw "Invalid date/time in $($note.sourceReviewId)."
        }
        if ([string]::IsNullOrWhiteSpace($content) -or $content.Length -gt 500) {
            throw "Invalid content length in $($note.sourceReviewId)."
        }
        $key = Get-NoteKey $content $date $time
        if ($inputKeys.ContainsKey($key)) {
            $report.skippedDuplicateInput += @($note.sourceReviewId)
            continue
        }
        $inputKeys[$key] = $true
        if ($existing.ContainsKey($key)) {
            $report.skippedExisting += @($note.sourceReviewId)
            continue
        }
        $payload = [ordered]@{ content = $content; mood = ''; notedOn = $date; notedTime = $time }
        $created = Invoke-Api $client 'Post' "$Server/api/admin/notes" $payload $Server
        $existing[$key] = $true
        $report.published += @([ordered]@{
            reviewId = [string]$note.sourceReviewId
            commentId = [string]$note.sourceCommentId
            noteId = [string]$created.note.id
            notedOn = $date
            notedTime = $time
        })
        $processed += 1
        if ($processed % 10 -eq 0) {
            Write-Output "Published $processed / $($notes.Count)"
            Save-Report $ReportPath $report
        }
    }
    $report.completed = $true
    $report.finishedAt = (Get-Date).ToString('o')
    Save-Report $ReportPath $report
    Write-Output "Import complete. Published: $($report.published.Count); already present: $($report.skippedExisting.Count); duplicate input: $($report.skippedDuplicateInput.Count)."
    Write-Output "Local report: $ReportPath"
} catch {
    $exitCode = 1
    if ($report) {
        $report.failed = $_.Exception.Message
        $report.finishedAt = (Get-Date).ToString('o')
        Save-Report $ReportPath $report
    }
    Write-Error $_
    Write-Output 'Stopped without retrying an uncertain request. Run the same command again to resume after checking the cause.'
} finally {
    if ($client) { $client.Dispose() }
    $password = $null
}

if (-not $NoPause) { Read-Host 'Press Enter to close this window' | Out-Null }
exit $exitCode
