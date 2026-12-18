$ErrorActionPreference = 'Stop'
$testsDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = Split-Path -Parent $testsDir
Set-Location $root

$script:passCount = 0
$script:failCount = 0
$script:fails = @()

function Check($cond, $label, $detail) {
    if ($cond) {
        $script:passCount++
        Write-Host "PASS  $label"
    } else {
        $script:failCount++
        $script:fails += ($label + $(if ($detail) { " :: $detail" } else { "" }))
        Write-Host "FAIL  $label $(if ($detail) { ':: ' + $detail } else { '' })"
    }
}

Write-Host '=== Build dist/VocaTech I.html ==='
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $root 'build.ps1')
$built = Join-Path $root 'dist\VocaTech I.html'
Check (Test-Path -LiteralPath $built) 'dist/VocaTech I.html exists after build'

$outDir = Join-Path $root 'tests\out'
if (-not (Test-Path $outDir)) { New-Item -ItemType Directory -Path $outDir | Out-Null }

Write-Host ''
Write-Host '=== Core logic tests (cscript / JScript) ==='
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$poly = [System.IO.File]::ReadAllText((Join-Path $root 'tests\polyfills.js'))
$core = [System.IO.File]::ReadAllText((Join-Path $root 'src\core.js'))
$test = [System.IO.File]::ReadAllText((Join-Path $root 'tests\test_core.js'))
$runner = Join-Path $outDir '_runner.js'
[System.IO.File]::WriteAllText($runner, $poly + "`n" + $core + "`n" + $test, $utf8NoBom)

$coreLog = Join-Path $outDir 'core_test_output.txt'
& cscript //nologo $runner 2>&1 | Tee-Object -FilePath $coreLog
$coreExit = $LASTEXITCODE
if ($coreExit -ne 0) {
    Write-Host ''
    Write-Host "CORE TEST SUITE FAILED (exit code $coreExit). See $coreLog"
    exit 1
}

Write-Host ''
Write-Host '=== DOCX (.docx) archive validation (ZIP + XML parts, .NET) ==='
Add-Type -AssemblyName System.IO.Compression.FileSystem

function Convert-HexFileToBytes([string]$hexPath) {
    $hex = ([System.IO.File]::ReadAllText($hexPath)).Trim()
    if (($hex.Length % 2) -ne 0) { throw "Hex file has odd length: $hexPath" }
    $bytes = New-Object 'byte[]' ($hex.Length / 2)
    for ($i = 0; $i -lt $bytes.Length; $i++) {
        $bytes[$i] = [Convert]::ToByte($hex.Substring($i * 2, 2), 16)
    }
    return ,$bytes
}

function Read-ZipText($zip, [string]$name) {
    $entry = $zip.GetEntry($name)
    if ($null -eq $entry) { return $null }
    $stream = $entry.Open()
    $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::UTF8)
    $text = $reader.ReadToEnd()
    $reader.Close()
    $stream.Close()
    return $text
}

function Test-DocxArchive([string]$hexPath, [string]$docxPath) {
    $bytes = Convert-HexFileToBytes $hexPath
    Check ($bytes.Length -gt 1000) "docx bytes non-trivial ($($bytes.Length) bytes)" 
    Check ($bytes[0] -eq 0x50 -and $bytes[1] -eq 0x4B -and $bytes[2] -eq 0x03 -and $bytes[3] -eq 0x04) 'docx begins with ZIP signature PK\x03\x04'
    [System.IO.File]::WriteAllBytes($docxPath, $bytes)

    $zip = [System.IO.Compression.ZipFile]::OpenRead($docxPath)
    try {
        $required = @('[Content_Types].xml', '_rels/.rels', 'word/document.xml', 'word/styles.xml', 'word/_rels/document.xml.rels')
        foreach ($name in $required) {
            $entry = $zip.GetEntry($name)
            Check ($null -ne $entry) "docx contains required part: $name"
        }
        $contentTypes = Read-ZipText $zip '[Content_Types].xml'
        $rels = Read-ZipText $zip '_rels/.rels'
        $documentXml = Read-ZipText $zip 'word/document.xml'
        $stylesXml = Read-ZipText $zip 'word/styles.xml'
        $docRels = Read-ZipText $zip 'word/_rels/document.xml.rels'
        Check ($contentTypes -match 'wordprocessingml\.document\.main\+xml') 'Content_Types declares Word document content type'
        Check ($rels -match 'officeDocument' -and $rels -match 'word/document\.xml') 'package rels point to word/document.xml'
        Check ($stylesXml -match 'w:styles') 'styles.xml present'
        $allXmlParse = $true
        foreach ($xmlText in @($contentTypes, $rels, $documentXml, $stylesXml, $docRels)) {
            try { [void][xml]$xmlText } catch { $allXmlParse = $false }
        }
        Check $allXmlParse 'all DOCX XML parts are well-formed XML'
        $doc = [xml]$documentXml
        Check ($null -ne $doc.document) 'word/document.xml has w:document root'
    } finally {
        $zip.Dispose()
    }
}

$firstHex = Join-Path $outDir 'archive_hex.txt'
$afterHex = Join-Path $outDir 'archive_after_restore_hex.txt'
Check (Test-Path $firstHex) 'JS produced archive hex output'
Check (Test-Path $afterHex) 'JS produced post-restore archive hex output'

$docx1 = Join-Path $outDir 'archive.docx'
$docx2 = Join-Path $outDir 'archive_after_restore.docx'
$em = [char]0x2014
Test-DocxArchive $firstHex $docx1

$z1 = [System.IO.Compression.ZipFile]::OpenRead($docx1)
$docText1 = Read-ZipText $z1 'word/document.xml'
$z1.Dispose()
Check ($docText1 -match 'VocaTech I - Mastered Archive') 'docx document title present'
Check ($docText1 -match 'Quick Quiz 1 \(QZ1\)') 'docx group: Quick Quiz 1 (QZ1)'
Check ($docText1 -match 'Quick Quiz 2 \(QZ2\)') 'docx group: Quick Quiz 2 (QZ2)'
Check ($docText1 -match 'Quick Quiz 10 \(QZ10\)') 'docx group: Quick Quiz 10 (QZ10)'
$pQz1 = $docText1.IndexOf('Quick Quiz 1 (QZ1)')
$pQz2 = $docText1.IndexOf('Quick Quiz 2 (QZ2)')
$pQz10 = $docText1.IndexOf('Quick Quiz 10 (QZ10)')
Check ($pQz1 -ge 0 -and $pQz2 -gt $pQz1 -and $pQz10 -gt $pQz2) 'docx quiz groups sorted numerically (QZ1, QZ2, QZ10)'
$pItem2 = $docText1.IndexOf('QZ1- 2')
$pItem10 = $docText1.IndexOf('QZ1- 10')
Check ($pItem2 -ge 0 -and $pItem10 -gt $pItem2) 'docx QZ1 items sorted numerically (QZ1- 2 before QZ1- 10)'
Check ($docText1.Contains("QZ1- 2 $em abate")) 'docx includes QZ1- 2 em-dash abate'
Check ($docText1 -match 'Meaning: to lessen in force or intensity') 'docx includes meaning text'
Check ($docText1 -match 'By midnight the howling wind began to abate') 'docx includes example text'
Check ($docText1.Contains("QZ2- 1 $em zeta")) 'docx includes QZ2- 1 em-dash zeta'
Check ($docText1 -match 'A &lt;tag&gt; &amp; &quot;quoted&quot; example\.') 'docx includes escaped special characters'
Check ($docText1.Contains("QZ10- 1 $em kappa")) 'docx includes QZ10- 1 em-dash kappa'
Check (-not $docText1.Contains(" $em abash") -and -not $docText1.Contains("QZ1- 1 $em")) 'docx excludes active words (QZ1- 1 abash)'

Test-DocxArchive $afterHex $docx2
$z2 = [System.IO.Compression.ZipFile]::OpenRead($docx2)
$docText2 = Read-ZipText $z2 'word/document.xml'
$z2.Dispose()
Check (-not $docText2.Contains('QZ1- 2') -and -not $docText2.Contains('abate')) 'post-restore docx no longer contains restored word QZ1- 2 abate'
Check ($docText2.Contains('QZ1- 10') -and $docText2.Contains('QZ2- 1') -and $docText2.Contains('QZ10- 1')) 'post-restore docx still contains other archived words'

Write-Host ''
Write-Host '=== Static build checks on dist/VocaTech I.html ==='
$html = [System.IO.File]::ReadAllText($built)
Check ($html.Length -gt 100000) "standalone HTML has substantial inlined content ($($html.Length) chars)"
Check ($html.Contains('QUIZ_COUNT = 86')) 'standalone HTML embeds core logic (QUIZ_COUNT = 86)'
Check ($html.Contains('window.VocaCore')) 'standalone HTML embeds VocaCore module'
Check (-not $html.Contains('<script src')) 'no external script tags'
Check (-not $html.Contains('<link ')) 'no external stylesheet links'
Check ($html -notmatch '@import') 'no CSS @import'
Check ($html -notmatch '\bXMLHttpRequest\b') 'no XMLHttpRequest usage'
Check ($html -notmatch '\bWebSocket\b') 'no WebSocket usage'
Check ($html -notmatch '\bsendBeacon\b') 'no sendBeacon usage'
Check ($html -notmatch "\bfetch\s*\((?!url \+ '/(functions/v1/(delete-account|study-key)|rest/v1/rpc/)')") 'only approved account functions and RPCs use direct fetch'
Check ($html -notmatch 'sb_secret_|SUPABASE_SERVICE_ROLE_KEY') 'no Supabase server credentials in the HTML'
Check (Test-Path (Join-Path $root 'dist\auth-sdk.js')) 'local Supabase Auth client included'
$urls = [regex]::Matches($html, 'https?://[^\s"''<>)]+')
$nonNamespace = @()
foreach ($m in $urls) {
    if ($m.Value -notmatch '^http://schemas\.openxmlformats\.org/') { $nonNamespace += $m.Value }
}
Check ($nonNamespace.Count -eq 0) 'default guest build has no hardcoded remote endpoints' ($nonNamespace -join ', ')
$accPos = $html.IndexOf('<span class="stat-label">Accuracy</span>')
$wpmPos = $html.IndexOf('<span class="stat-label">WPM</span>')
Check ($accPos -ge 0 -and $wpmPos -gt $accPos) 'Accuracy stat appears before WPM in the Practice markup'
Check ($html.Contains('id="calendar-native-date"')) 'native date input present'
Check ($html.Contains('id="calendar-grid"')) 'activity calendar grid present'
Check ($html.Contains('id="clock-time"')) 'live clock present'
Check ($html.Contains('id="graph-words"') -and $html.Contains('id="graph-accuracy"')) 'graph canvases present'
Check ($html.Contains('id="btn-export-docx"')) 'archive .docx export button present'
Check ($html.Contains('buildArchiveDocxBytes')) 'DOCX builder wired into app'
Check ($html.Contains('masterySubmit')) 'mastery system wired into app'
Check ($html.Contains('localStorage')) 'browser storage used'
$styleTag = $html.IndexOf('<style>')
$scriptTag = $html.IndexOf('<script>')
Check ($styleTag -ge 0 -and $scriptTag -gt $styleTag -and $html.LastIndexOf('<script>') -eq $scriptTag) 'CSS and JS are inlined in standalone HTML (exactly one <script> block)'
Check (([regex]::Matches($html, '<script')).Count -eq 1) 'no nested or duplicate script tags'
Check (([regex]::Matches($html, '</script>')).Count -eq 1) 'exactly one closing script tag'
Check (([regex]::Matches($html, '<style')).Count -eq 1) 'exactly one inline style tag'
Check (-not ($html -match '<script>\s*<script>')) 'inline script does not contain a nested <script> literal'

Write-Host ''
Write-Host '=== UI element ID wiring check ==='
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $testsDir 'check_ids.ps1')
if ($LASTEXITCODE -ne 0) { Write-Host 'UI element ID wiring check FAILED'; exit 1 }

Write-Host ''
Write-Host '=== README checks ==='
$readmePath = Join-Path $root 'README.md'
Check (Test-Path $readmePath) 'README.md exists'
if (Test-Path $readmePath) {
    $readme = [System.IO.File]::ReadAllText($readmePath)
    Check ($readme.Contains('http://localhost:8765/VocaTech%20I.html')) 'README recommends stable localhost URL'
    Check ($readme.Contains('VocaTech I')) 'README uses the VocaTech I project name'
    Check ($readme.Contains('localStorage') -or $readme.Contains('vocatech_data_v2')) 'README documents storage location'
    Check ($readme -match 'Export JSON') 'README explains moving data via JSON backup'
}

Write-Host ''
Write-Host "TOTAL: $($script:passCount) passed, $($script:failCount) failed"
if ($script:failCount -gt 0) {
    Write-Host 'FAILURES:'
    foreach ($f in $script:fails) { Write-Host " - $f" }
    exit 1
}
exit 0
