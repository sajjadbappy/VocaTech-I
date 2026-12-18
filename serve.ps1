param([int]$Port = 8765)
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$dist = [System.IO.Path]::GetFullPath((Join-Path $root 'dist'))

$listener = New-Object System.Net.Sockets.TcpListener([System.Net.IPAddress]::Loopback, $Port)
$listener.Start()
Write-Host "VocaTech I local server running at http://localhost:$Port/VocaTech%20I.html"
Write-Host "Serving files from $dist - press Ctrl+C to stop."

$mime = @{
    '.html' = 'text/html; charset=utf-8'
    '.css'  = 'text/css; charset=utf-8'
    '.js'   = 'application/javascript; charset=utf-8'
    '.json' = 'application/json; charset=utf-8'
    '.webmanifest' = 'application/manifest+json; charset=utf-8'
    '.svg'  = 'image/svg+xml'
    '.png'  = 'image/png'
    '.docx' = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
}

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
                if ($pathPart -eq '/') { $pathPart = '/VocaTech%20I.html' }
                $decoded = [System.Uri]::UnescapeDataString($pathPart).TrimStart('/')
                $full = [System.IO.Path]::GetFullPath((Join-Path $dist $decoded))
                $prefix = $dist + [System.IO.Path]::DirectorySeparatorChar
                if ($full.StartsWith($prefix, [System.StringComparison]::OrdinalIgnoreCase) -and (Test-Path -LiteralPath $full -PathType Leaf)) {
                    $status = '200 OK'
                    $body = [System.IO.File]::ReadAllBytes($full)
                    $ext = [System.IO.Path]::GetExtension($full).ToLowerInvariant()
                    $ctype = if ($mime.ContainsKey($ext)) { $mime[$ext] } else { 'application/octet-stream' }
                } else {
                    $status = '404 Not Found'
                    $body = [System.Text.Encoding]::UTF8.GetBytes('Not found')
                    $ctype = 'text/plain; charset=utf-8'
                }
                $crlf = [string][char]13 + [string][char]10
                $head = 'HTTP/1.1 ' + $status + $crlf + 'Content-Type: ' + $ctype + $crlf + 'Content-Length: ' + $body.Length + $crlf + 'Cache-Control: no-store' + $crlf + 'Connection: close' + $crlf + $crlf
                $headBytes = [System.Text.Encoding]::ASCII.GetBytes($head)
                $stream.Write($headBytes, 0, $headBytes.Length)
                if ($method -ne 'HEAD' -and $body.Length -gt 0) {
                    $stream.Write($body, 0, $body.Length)
                }
                $stream.Flush()
            }
        } catch {
            # Ignore malformed/aborted connections and keep serving.
        } finally {
            $client.Close()
        }
    }
} finally {
    $listener.Stop()
}
