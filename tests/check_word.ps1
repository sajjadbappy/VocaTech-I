$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)
$outDir = Join-Path $root 'tests\out'
$source = Join-Path $outDir 'archive.docx'

$failed = 0
function Check($cond, $label, $detail) {
    if ($cond) { Write-Host "PASS  $label" }
    else { Write-Host "FAIL  $label $(if ($detail) { ':: ' + $detail } else { '' })"; $script:failed++ }
}

if (-not (Test-Path -LiteralPath $source)) { Write-Host "FAIL  missing $source (run tests/run_tests.ps1 first)"; exit 1 }
$hashBefore = (Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash

$word = $null
$doc = $null
try {
    $word = New-Object -ComObject Word.Application
    $word.Visible = $false
    $word.DisplayAlerts = 0
    Write-Host "Microsoft Word COM version: $($word.Version)"

    # Open the generated .docx directly in real Microsoft Word (read/write).
    $doc = $word.Documents.Open($source, $false, $false, $false)
    Check ($null -ne $doc) 'Microsoft Word opens generated archive.docx'
    Check ($doc.ReadOnly -eq $false) 'Word opened the archive as a normal editable document'
    Check ($doc.ProtectionType -eq -1) 'Word reports no document protection (wdNoProtection)'
    $text = $doc.Content.Text
    Check ($doc.Paragraphs.Count -ge 10) 'Word sees expected paragraphs' "count=$($doc.Paragraphs.Count)"
    Check ($text.Contains('VocaTech I - Mastered Archive')) 'Word text has document title'
    Check ($text.Contains('Quick Quiz 1 (QZ1)')) 'Word text has Quick Quiz 1 group heading'
    Check ($text.Contains('Quick Quiz 2 (QZ2)')) 'Word text has Quick Quiz 2 group heading'
    Check ($text.Contains('Quick Quiz 10 (QZ10)')) 'Word text has Quick Quiz 10 group heading'
    $p1 = $text.IndexOf('Quick Quiz 1 (QZ1)')
    $p2 = $text.IndexOf('Quick Quiz 2 (QZ2)')
    $p10 = $text.IndexOf('Quick Quiz 10 (QZ10)')
    Check ($p1 -ge 0 -and $p2 -gt $p1 -and $p10 -gt $p2) 'Word text has quiz groups in numeric order (QZ1, QZ2, QZ10)'
    $w2 = $text.IndexOf('QZ1- 2')
    $w10 = $text.IndexOf('QZ1- 10')
    Check ($w2 -ge 0 -and $w10 -gt $w2) 'Word text has QZ1- 2 before QZ1- 10'
    Check ($text.Contains('abate')) 'Word text has archived word abate'
    Check ($text.ToLowerInvariant().Contains('to lessen in force or intensity')) 'Word text has meaning content'
    Check ($text.Contains('the howling wind began to abate')) 'Word text has example sentence'
    Check ($text.Contains('A <tag> & "quoted" example.')) 'Word text unescapes special characters correctly'
    Check (-not $text.Contains('abash') -and -not $text.Contains('QZ1- 1 ')) 'Word text excludes active word QZ1- 1 abash'
    Check ($text.Contains('QZ2- 1') -and $text.Contains('zeta')) 'Word text has QZ2- 1 zeta'
    Check ($text.Contains('QZ10- 1') -and $text.Contains('kappa')) 'Word text has QZ10- 1 kappa'

    # Editability: edit the document in memory and confirm Word accepts the edit.
    $end = $doc.Content
    $end.Collapse(0)
    $end.InsertAfter("`r`nEditability check marker")
    Check ($doc.Content.Text.Contains('Editability check marker')) 'Word accepts edits to the generated document in memory'
    [void]$doc.Undo()

    # Close without saving so the generated file is not modified.
    $doc.Close(0)
    $doc = $null
} catch {
    Write-Host "FAIL  Microsoft Word COM validation threw: $($_.Exception.Message)"
    $failed++
} finally {
    if ($null -ne $doc) { try { $doc.Close(0) } catch {} }
    if ($null -ne $word) { try { $word.Quit(0) } catch {} }
    $word = $null
    $doc = $null
    [GC]::Collect()
    [GC]::WaitForPendingFinalizers()
}

$hashAfter = (Get-FileHash -LiteralPath $source -Algorithm SHA256).Hash
Check ($hashBefore -eq $hashAfter) 'Opening/editing in memory did not modify generated archive.docx on disk'

if ($failed -gt 0) { Write-Host "WORD VALIDATION FAILED: $failed"; exit 1 }
Write-Host 'MICROSOFT WORD VALIDATION PASSED'
