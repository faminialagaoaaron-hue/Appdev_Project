$ErrorActionPreference = 'Stop'
$xampp = 'C:\xampp'
$workspace = 'C:\Users\johnl\OneDrive\Desktop\Appdev g12'
$php = Join-Path $xampp 'php\php.exe'
$api = Join-Path $workspace 'backend\php-api\router.php'
$frontend = Join-Path $workspace 'frontend'

if (-not (Test-Path -LiteralPath $php)) { throw "XAMPP PHP was not found at $php" }

function Test-PortListening([int]$port) {
  $client = [System.Net.Sockets.TcpClient]::new()
  try { $client.Connect('127.0.0.1', $port); return $true }
  catch { return $false }
  finally { $client.Dispose() }
}

foreach ($port in @(3000, 4173)) {
  if (Test-PortListening $port) { throw "Port $port is already in use. Close the existing server before starting Foundly." }
}

$apiProcess = Start-Process -FilePath $php -ArgumentList '-S 127.0.0.1:3000 router.php' -WorkingDirectory (Split-Path $api) -WindowStyle Hidden -PassThru
$frontProcess = Start-Process -FilePath $php -ArgumentList '-S 127.0.0.1:4173 -t .' -WorkingDirectory $frontend -WindowStyle Hidden -PassThru
Start-Sleep -Seconds 2
try {
  $health = Invoke-RestMethod -Uri 'http://127.0.0.1:3000/api/health' -TimeoutSec 4
  if ($health.status -ne 'ok' -or $health.database -ne 'connected') { throw 'API health check failed.' }
} catch {
  Stop-Process -Id $apiProcess.Id, $frontProcess.Id -Force -ErrorAction SilentlyContinue
  throw "Foundly API did not become ready: $($_.Exception.Message)"
}
Write-Host "Foundly is ready. SQLite database: $workspace\backend\data\foundly.sqlite. Open http://127.0.0.1:4173/ and create an account, then sign in."
