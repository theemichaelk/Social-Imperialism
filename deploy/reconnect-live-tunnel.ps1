# Updates CloudFront EYM54BSVW4GFP origin to the active local cloudflared tunnel for port 3000.
param(
  [string]$AwsProfile = "new-aws",
  [string]$DistributionId = "EYM54BSVW4GFP",
  [string]$OriginHostname = ""
)

$ErrorActionPreference = "Stop"

if (-not $OriginHostname) {
  $proc = Get-CimInstance Win32_Process -Filter "Name='cloudflared.exe'" |
    Where-Object { $_.CommandLine -match '127\.0\.0\.1:3000|localhost:3000' } |
    Select-Object -First 1
  if (-not $proc) { throw "No cloudflared process found for port 3000." }
  $conn = Get-NetTCPConnection -OwningProcess $proc.ProcessId -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if (-not $conn) { throw "Could not find cloudflared metrics port for PID $($proc.ProcessId)." }
  $qt = Invoke-RestMethod "http://127.0.0.1:$($conn.LocalPort)/quicktunnel" -TimeoutSec 5
  $OriginHostname = $qt.hostname
}

if (-not $OriginHostname) { throw "OriginHostname could not be resolved." }
Write-Host "Updating CloudFront $DistributionId origin to: $OriginHostname"

$raw = aws cloudfront get-distribution-config --id $DistributionId --profile $AwsProfile --output json | ConvertFrom-Json
$etag = $raw.ETag
$cfg = $raw.DistributionConfig
$cfg.Origins.Items[0].DomainName = $OriginHostname

$tmpFile = Join-Path $env:TEMP "cf-si-update.json"
$cfg | ConvertTo-Json -Depth 20 | Set-Content -Path $tmpFile -Encoding Ascii
aws cloudfront update-distribution --id $DistributionId --if-match $etag --distribution-config "file://$($tmpFile -replace '\\','/')" --profile $AwsProfile --query "Distribution.{Id:Id,Status:Status,DomainName:DomainName}" --output json
Write-Host "Done! CloudFront origin updated to $OriginHostname."
