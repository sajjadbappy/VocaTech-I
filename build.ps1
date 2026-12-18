$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$src = Join-Path $root 'src'
$dist = Join-Path $root 'dist'
if (-not (Test-Path $dist)) { New-Item -ItemType Directory -Path $dist | Out-Null }

$html = [System.IO.File]::ReadAllText((Join-Path $src 'index.html'))
$css = [System.IO.File]::ReadAllText((Join-Path $src 'style.css'))
$core = [System.IO.File]::ReadAllText((Join-Path $src 'core.js'))
$app = [System.IO.File]::ReadAllText((Join-Path $src 'app.js'))

$book = [System.IO.File]::ReadAllText((Join-Path $src 'book.js')).Replace('https://', 'https:\/\/')
$html = $html.Replace('<script src="book.js"></script>', '')
$js = $book + "`n" + $core + "`n" + $app
# Guard against a literal closing script tag inside JS breaking the inline script block.
$js = $js -replace '(?i)</script', '<\/script'
$styleBlock = "<style>`n$css`n</style>"
$scriptBlock = "<script>`n$js`n</script>"

$html = $html.Replace('<link rel="stylesheet" href="style.css">', $styleBlock)
$html = $html.Replace('<script src="core.js"></script>', $scriptBlock)
$html = $html.Replace('<script src="app.js"></script>', '')

$outFile = Join-Path $dist 'VocaTech I.html'
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($outFile, $html, $utf8NoBom)
Write-Host "Built $outFile ($((Get-Item $outFile).Length) bytes)"

# Copy optional PWA assets next to the standalone app. The HTML still works by itself (including file://).
foreach ($asset in @('manifest.webmanifest', 'sw.js', 'icon.svg')) {
    $assetSrc = Join-Path $src $asset
    if (Test-Path -LiteralPath $assetSrc) {
        Copy-Item -LiteralPath $assetSrc -Destination (Join-Path $dist $asset) -Force
    }
}
$iconsSrc = Join-Path $src 'icons'
if (Test-Path -LiteralPath $iconsSrc) {
    $iconsDest = Join-Path $dist 'icons'
    if (-not (Test-Path -LiteralPath $iconsDest)) { New-Item -ItemType Directory -Path $iconsDest | Out-Null }
    Copy-Item -Path (Join-Path $iconsSrc '*') -Destination $iconsDest -Force
    Write-Host "Copied PWA icons to $iconsDest"
}
