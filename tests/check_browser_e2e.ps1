# Runs tests/reader_e2e.js inside real headless Chrome and/or Edge.# The built standalone app is served from a temporary local HTTP origin with a
# fresh browser profile per run, so localStorage starts empty and no existing
# browser data is touched. ASCII-only for Windows PowerShell 5.1.
param(
    [string[]]$Browsers = @('chrome', 'edge'),
    [switch]$VerboseDom
)
$ErrorActionPreference = 'Stop'
$testsDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$root = Split-Path -Parent $testsDir
$outDir = Join-Path $testsDir 'out'
if (-not (Test-Path -LiteralPath $outDir)) { New-Item -ItemType Directory -Path $outDir | Out-Null }
$distHtml = Join-Path $root 'dist\VocaTech I.html'
$e2eJs = Join-Path $testsDir 'reader_e2e.js'
if (-not (Test-Path -LiteralPath $distHtml)) { Write-Host "FAIL  missing $distHtml (run build.ps1 first)"; exit 1 }
if (-not (Test-Path -LiteralPath $e2eJs)) { Write-Host "FAIL  missing $e2eJs"; exit 1 }

$browserPaths = @{
    'chrome' = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
    'edge'   = 'C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe'
}

# ---------- Build the temporary test site ----------
$siteDir = Join-Path $outDir 'e2e_site'
if (Test-Path -LiteralPath $siteDir) { Remove-Item -LiteralPath $siteDir -Recurse -Force }
New-Item -ItemType Directory -Path $siteDir | Out-Null
$html = [System.IO.File]::ReadAllText($distHtml)
$inject = '<script src="browser_e2e.js"></script>' + "`n" + '</body>'
$idx = $html.LastIndexOf('</body>')
if ($idx -lt 0) { Write-Host 'FAIL  dist/VocaTech I.html has no </body>'; exit 1 }
$html = $html.Substring(0, $idx) + $inject + $html.Substring($idx + '</body>'.Length)
$utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText((Join-Path $siteDir 'e2e.html'), $html, $utf8NoBom)
Copy-Item -LiteralPath $e2eJs -Destination (Join-Path $siteDir 'browser_e2e.js') -Force
# Also serve the unmodified standalone app so the reload probe can load it fresh.
Copy-Item -LiteralPath $distHtml -Destination (Join-Path $siteDir 'app.html') -Force

# ---------- Start a temporary local HTTP server ----------
$probe = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, 0)
$probe.Start()
$port = $probe.LocalEndpoint.Port
$probe.Stop()

$serverJob = Start-Job -ArgumentList $siteDir, $port -ScriptBlock {
    param($dir, $port)
    $listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $port)
    $listener.Start()
    try {
        while ($true) {
            $client = $listener.AcceptTcpClient()
            try {
                $stream = $client.GetStream()
                $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::ASCII, $false, 4096, $true)
                $requestLine = $reader.ReadLine()
                while ($true) {
                    $line = $reader.ReadLine()
                    if ([string]::IsNullOrEmpty($line)) { break }
                }
                if ($requestLine -and ($requestLine -match '^(GET|HEAD)\s+(\S+)\s+HTTP/')) {
                    $method = $Matches[1]
                    $rawPath = $Matches[2]
                    $pathPart = $rawPath.Split('?')[0]
                    $decoded = [System.Uri]::UnescapeDataString($pathPart).TrimStart('/')
                    $full = [System.IO.Path]::GetFullPath((Join-Path $dir $decoded))
                    $prefix = [System.IO.Path]::GetFullPath($dir) + [System.IO.Path]::DirectorySeparatorChar
                    if ($full.StartsWith($prefix, [System.StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $full -PathType Leaf)) {
                        $status = '200 OK'
                        $body = [System.IO.File]::ReadAllBytes($full)
                        $ext = [System.IO.Path]::GetExtension($full).ToLowerInvariant()
                        $ctype = if ($ext -eq '.html') { 'text/html; charset=utf-8' } elseif ($ext -eq '.js') { 'application/javascript; charset=utf-8' } else { 'application/octet-stream' }
                    } else {
                        $status = '404 Not Found'
                        $body = [System.Text.Encoding]::ASCII.GetBytes('Not found')
                        $ctype = 'text/plain; charset=utf-8'
                    }
                    $crlf = [string][char]13 + [string][char]10
                    $head = 'HTTP/1.1 ' + $status + $crlf + 'Content-Type: ' + $ctype + $crlf + 'Content-Length: ' + $body.Length + $crlf + 'Cache-Control: no-store' + $crlf + 'Connection: close' + $crlf + $crlf
                    $hb = [System.Text.Encoding]::ASCII.GetBytes($head)
                    $stream.Write($hb, 0, $hb.Length)
                    if ($method -ne 'HEAD' -and $body.Length -gt 0) { $stream.Write($body, 0, $body.Length) }
                    $stream.Flush()
                }
            } catch {
                # Ignore aborted connections (favicon, etc.) and keep serving.
            } finally {
                $client.Close()
            }
        }
    } finally {
        $listener.Stop()
    }
}

$ready = $false
for ($i = 0; $i -lt 50; $i++) {
    try {
        $tc = New-Object System.Net.Sockets.TcpClient
        $tc.Connect('127.0.0.1', $port)
        $tc.Close()
        $ready = $true
        break
    } catch {
        Start-Sleep -Milliseconds 100
    }
}
if (-not $ready) {
    Stop-Job $serverJob -ErrorAction SilentlyContinue
    Remove-Job $serverJob -Force -ErrorAction SilentlyContinue
    Write-Host 'FAIL  temporary E2E HTTP server did not start'
    exit 1
}
$url = "http://127.0.0.1:$port/e2e.html"
Write-Host "Temporary E2E site: $url"

$totalFailed = 0
$ranAny = $false
try {
    foreach ($name in $Browsers) {
        $exe = $browserPaths[$name]
        if (-not $exe -or -not (Test-Path -LiteralPath $exe)) {
            Write-Host "SKIP  $name not installed at $exe"
            continue
        }
        $ranAny = $true
        $profileDir = Join-Path $outDir ("e2e_profile_" + $name)
        if (Test-Path -LiteralPath $profileDir) {
            for ($try = 0; $try -lt 5; $try++) {
                try { Remove-Item -LiteralPath $profileDir -Recurse -Force -ErrorAction Stop; break } catch { Start-Sleep -Milliseconds 400 }
            }
        }
        $domFile = Join-Path $outDir ("e2e_dom_" + $name + ".html")
        $errFile = Join-Path $outDir ("e2e_stderr_" + $name + ".txt")
        if (Test-Path -LiteralPath $domFile) { Remove-Item -LiteralPath $domFile -Force }
        if (Test-Path -LiteralPath $errFile) { Remove-Item -LiteralPath $errFile -Force }

        $ver = (Get-Item -LiteralPath $exe).VersionInfo.ProductVersion
        Write-Host ''
        Write-Host "=== Real browser E2E: $name $ver (headless) ==="
        $browserArgs = @(
            '--headless=new',
            '--disable-gpu',
            '--no-first-run',
            '--no-default-browser-check',
            '--disable-extensions',
            '--disable-sync',
            '--disable-background-networking',
            '--window-size=1400,1000',
            "--user-data-dir=$profileDir",
            '--virtual-time-budget=20000',
            '--dump-dom',
            $url
        )
        $sw = [System.Diagnostics.Stopwatch]::StartNew()
        $proc = Start-Process -FilePath $exe -ArgumentList $browserArgs -RedirectStandardOutput $domFile -RedirectStandardError $errFile -NoNewWindow -PassThru -Wait
        $exit = $proc.ExitCode
        $sw.Stop()
        $dom = ''
        if (Test-Path -LiteralPath $domFile) { $dom = [System.IO.File]::ReadAllText($domFile) }
        $m = [regex]::Match($dom, '<pre id="e2e-result">(.*?)</pre>', [System.Text.RegularExpressions.RegexOptions]::Singleline)
        if (-not $m.Success) {
            Write-Host "FAIL  $name did not produce an E2E result (exit $exit, $([int]$sw.Elapsed.TotalSeconds)s, dom $($dom.Length) chars)"
            if (Test-Path -LiteralPath $errFile) {
                $errText = [System.IO.File]::ReadAllText($errFile)
                if ($errText) { Write-Host ('stderr: ' + $errText.Substring(0, [Math]::Min(1200, $errText.Length))) }
            }
            if ($VerboseDom) { Write-Host ($dom.Substring(0, [Math]::Min(1500, $dom.Length))) }
            $totalFailed++
            continue
        }
        $json = [System.Net.WebUtility]::HtmlDecode($m.Groups[1].Value)
        try {
            $res = $json | ConvertFrom-Json
        } catch {
            Write-Host "FAIL  $name E2E result JSON could not be parsed: $($_.Exception.Message)"
            $totalFailed++
            continue
        }
        $passed = [int]$res.passed
        $failed = [int]$res.failed
        foreach ($r in $res.results) {
            if ($r.ok) {
                Write-Host ("PASS  [" + $name + "] " + $r.label)
            } else {
                Write-Host ("FAIL  [" + $name + "] " + $r.label + " :: " + $r.detail)
            }
        }
        if ($res.failures -and $res.failures.Count -gt 0 -and $res.failures[0] -like 'EXCEPTION:*') {
            Write-Host ("EXCEPTION detail: " + $res.failures[0])
        }
        if ($res.errors -and $res.errors.Count -gt 0) {
            Write-Host ("Uncaught page errors: " + ($res.errors -join '; '))
        }
        Write-Host "$name result: $passed passed, $failed failed ($exit exit, $([int]$sw.Elapsed.TotalSeconds)s)"
        if ($failed -gt 0 -or $exit -ne 0) { $totalFailed += [Math]::Max(1, $failed) }
        if (Test-Path -LiteralPath $errFile) {
            $errText = [System.IO.File]::ReadAllText($errFile)
            $interesting = @($errText -split "`r?`n" | Where-Object { $_ -match 'CONSOLE|Uncaught|SyntaxError|ReferenceError|TypeError' })
            if ($interesting.Count -gt 0) { Write-Host ("Browser stderr notes: " + ($interesting -join ' | ')) }
        }
    }
} finally {
    Stop-Job $serverJob -ErrorAction SilentlyContinue
    Remove-Job $serverJob -Force -ErrorAction SilentlyContinue
    foreach ($name in @('chrome', 'edge')) {
        $profileDir = Join-Path $outDir ("e2e_profile_" + $name)
        if (Test-Path -LiteralPath $profileDir) {
            for ($try = 0; $try -lt 6; $try++) {
                try { Remove-Item -LiteralPath $profileDir -Recurse -Force -ErrorAction Stop; break } catch { Start-Sleep -Milliseconds 500 }
            }
        }
    }
}

if (-not $ranAny) { Write-Host 'FAIL  no supported browser found (Chrome/Edge)'; exit 1 }
if ($totalFailed -gt 0) { Write-Host ''; Write-Host "REAL BROWSER E2E FAILED: $totalFailed failure(s)"; exit 1 }
Write-Host ''
Write-Host 'REAL BROWSER E2E PASSED'
exit 0
