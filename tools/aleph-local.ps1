# Aleph local launcher. Reuses only the current build on 127.0.0.1:3000-3199;
# otherwise starts one on the first free port. Never stops a running instance.
# -Root, -NoBrowser and -DryRun allow non-destructive launcher checks.
param([string]$Root, [switch]$NoBrowser, [switch]$DryRun)
$ErrorActionPreference = 'Stop'
$root = if ($Root) { $Root } else { [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..')) }
if (-not (Test-Path -LiteralPath (Join-Path $root 'package.json'))) { throw "Aleph AI project not found: $root" }
$serve = Join-Path $PSScriptRoot 'serve-local.mjs'
$first = 3000; $last = 3199

# Node 22+ from PATH, or the user's fnm default when Node is absent from PATH.
$node = (Get-Command node.exe -ErrorAction SilentlyContinue).Source
$nodeArgs = @()
if (-not $node) {
    $fnm = Join-Path $HOME 'scoop\shims\fnm.exe'
    if (-not (Test-Path -LiteralPath $fnm)) { throw 'Node.js 22+ is required in PATH (or fnm).' }
    $node = $fnm; $nodeArgs = @('exec', '--using=default', '--', 'node')
}
$major = [int](& $node @nodeArgs -p 'parseInt(process.versions.node, 10)')
if ($major -lt 22) { throw "Node.js 22+ is required; found $major." }

# A stale running build must not be confused with the code on disk.
$view = Get-Content -LiteralPath (Join-Path $root 'src\console-view.mjs') -Raw -Encoding UTF8
$match = [regex]::Match($view, 'data-aleph-build="([^"]+)"')
if (-not $match.Success) { throw 'Aleph build marker not found in src\console-view.mjs.' }
$marker = $match.Groups[1].Value

function Test-AlephPage([int]$Port) {
    try {
        $response = Invoke-WebRequest -UseBasicParsing -Uri "http://127.0.0.1:$Port/" -TimeoutSec 2
        $body = if ($response.Content -is [byte[]]) { [Text.Encoding]::UTF8.GetString($response.Content) } else { [string]$response.Content }
        return $response.StatusCode -eq 200 -and $body.Contains($marker)
    } catch { return $false }
}
function Test-PortFree([int]$Port) {
    if (Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue) { return $false }
    $listener = [System.Net.Sockets.TcpListener]::new([System.Net.IPAddress]::Loopback, $Port)
    try { $listener.Start(); return $true } catch { return $false } finally { $listener.Stop() }
}

$listening = Get-NetTCPConnection -LocalAddress '127.0.0.1' -State Listen -ErrorAction SilentlyContinue |
    Where-Object { $_.LocalPort -ge $first -and $_.LocalPort -le $last } | Select-Object -ExpandProperty LocalPort -Unique | Sort-Object
foreach ($port in $listening) {
    if (Test-AlephPage $port) {
        Write-Host "Aleph AI ($marker) already running on port $port; reusing this instance."
        if (-not $NoBrowser -and -not $DryRun) { Start-Process "http://127.0.0.1:$port/" }
        exit 0
    }
}

$port = $null
for ($candidate = $first; $candidate -le $last; $candidate++) { if (Test-PortFree $candidate) { $port = $candidate; break } }
if (-not $port) { throw "No free ports between $first and $last." }
if ($port -ne $first) { Write-Host "Port $first is in use; Aleph AI will use port $port." }
if ($DryRun) { Write-Host "Dry run: selected free port $port; no process was started."; exit 0 }

# Keep the app console open; closing it stops the local simulation.
$command = "title Aleph AI local - port $port && `"$node`" $($nodeArgs -join ' ') `"$serve`" `"$root`" $port"
Start-Process -FilePath "$env:SystemRoot\System32\cmd.exe" -ArgumentList @('/k', $command) -WorkingDirectory $root | Out-Null
for ($i = 0; $i -lt 60; $i++) {
    if (Test-AlephPage $port) { if (-not $NoBrowser) { Start-Process "http://127.0.0.1:$port/" }; exit 0 }
    Start-Sleep -Milliseconds 500
}
throw "Aleph AI did not respond on http://127.0.0.1:$port/. Check its app console."
