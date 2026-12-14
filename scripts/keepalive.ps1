# Hält den Rechner wach und den FolienAI-Server am Laufen, bis zur angegebenen Uhrzeit (Standard 13:00 heute).
# Aufruf: powershell -File scripts\keepalive.ps1 [-Until "13:00"]
param([string]$Until = "13:00")

$deadline = [datetime]::Today.Add([timespan]::Parse($Until))
$root = Split-Path -Parent $PSScriptRoot
$log = Join-Path $root ".keepalive.log"

Add-Type -Namespace Win -Name Power -MemberDefinition '[DllImport("kernel32.dll")] public static extern uint SetThreadExecutionState(uint f);'
$ES_CONTINUOUS = [uint32]2147483648; $ES_SYSTEM_REQUIRED = [uint32]1

function Log($m) { "$(Get-Date -Format 'HH:mm:ss') $m" | Out-File -FilePath $log -Append -Encoding utf8 }
Log "Start, laeuft bis $deadline"

while ((Get-Date) -lt $deadline) {
  [void][Win.Power]::SetThreadExecutionState($ES_CONTINUOUS -bor $ES_SYSTEM_REQUIRED) # kein Standby
  try {
    Invoke-WebRequest -Uri "http://localhost:3000/" -UseBasicParsing -TimeoutSec 5 | Out-Null
  } catch {
    Log "Server antwortet nicht - starte neu"
    Start-Process -FilePath "node" -ArgumentList "server.js" -WorkingDirectory $root -WindowStyle Hidden
  }
  Start-Sleep -Seconds 30
}

[void][Win.Power]::SetThreadExecutionState($ES_CONTINUOUS) # Standby wieder erlaubt
Log "Ende erreicht, Wachhalten beendet (Server und Tunnel laufen weiter, bis du sie beendest)"
