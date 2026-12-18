$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$html = [System.IO.File]::ReadAllText((Join-Path $root 'src\index.html'))
$app = [System.IO.File]::ReadAllText((Join-Path $root 'src\app.js'))
$core = [System.IO.File]::ReadAllText((Join-Path $root 'src\core.js'))

$staticIds = @{}
foreach ($m in [regex]::Matches($html, 'id="([^"]+)"')) { $staticIds[$m.Groups[1].Value] = $true }

# IDs created dynamically by app.js markup
$dynamicIds = @{}
foreach ($m in [regex]::Matches($app, 'id="([^"\\]+)"')) { $dynamicIds[$m.Groups[1].Value] = $true }
foreach ($m in [regex]::Matches($app, "id='([^'\\]+)'")) { $dynamicIds[$m.Groups[1].Value] = $true }

$refs = @{}
foreach ($m in [regex]::Matches($app, '\$\(\s*[''"]([^''"]+)[''"]\s*\)')) { $refs[$m.Groups[1].Value] = $true }

$missing = @()
foreach ($id in ($refs.Keys | Sort-Object)) {
    if (-not $staticIds.ContainsKey($id) -and -not $dynamicIds.ContainsKey($id)) { $missing += $id }
}
Write-Host "Static IDs in index.html: $($staticIds.Count)"
Write-Host "IDs referenced by app.js: $($refs.Count)"
if ($missing.Count -gt 0) {
    Write-Host "MISSING IDS: $($missing -join ', ')"
    exit 1
}
Write-Host 'All IDs referenced by app.js exist in index.html or modal markup.'

# Dynamic modal IDs that are looked up after being inserted
$modalLookups = @('mastery-status', 'mastery-passes', 'mastery-target', 'mastery-input', 'mastery-reset', 'mastery-submit', 'mastery-close', 'edit-word', 'edit-meaning', 'edit-example', 'edit-msg', 'edit-cancel', 'edit-save')
foreach ($id in $modalLookups) {
    if (-not ($app.Contains("id=""$id""") -or $app.Contains("id='$id'"))) {
        Write-Host "MISSING DYNAMIC ID in markup: $id"
        exit 1
    }
}
Write-Host 'All modal IDs are created in modal markup.'

# Duplicate static IDs?
$seen = @{}
$dups = @()
foreach ($m in [regex]::Matches($html, 'id="([^"]+)"')) {
    $v = $m.Groups[1].Value
    if ($seen.ContainsKey($v)) { $dups += $v }
    $seen[$v] = $true
}
if ($dups.Count -gt 0) {
    Write-Host "DUPLICATE STATIC IDS: $($dups -join ', ')"
    exit 1
}
Write-Host 'No duplicate static IDs in index.html.'
