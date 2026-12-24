<#
.SYNOPSIS
  Zero-cost local-build -> EC2 production deployment for Social Imperialism.
  Builds apps/web locally (avoiding AWS Amplify / CodeBuild fees and t3.micro OOM),
  uploads lean bundle to S3, deploys to tsbr-prod-ec2 over AWS SSM, migrates the
  isolated `socialimperialism` database on shared tsbr-prod-postgres, and restarts
  systemd services (`si-api` on :4000 and `si-web` on :3000 behind Nginx :80).
#>
param(
  [string]$AwsProfile = "new-aws",
  [string]$Region = "us-east-1",
  [string]$InstanceId = "i-00e100431d0c38fce",
  [string]$Bucket = "tsbr-prod-web-072320589330",
  [switch]$SkipBuild,
  [switch]$SeedDb
)

$ErrorActionPreference = "Stop"
$RepoRoot = Split-Path $PSScriptRoot -Parent
$Staging = Join-Path $env:TEMP "si-ec2-staging"
$TarPath = Join-Path $env:TEMP "si-ec2-release.tar.gz"
$BuiltNextDir = Join-Path $RepoRoot "apps\web\.next-prod"

if (-not $SkipBuild) {
  Write-Host "1. Building production Next.js app into isolated .next-prod (zero dev lock conflicts & zero Amplify fees)..."
  if (Test-Path $BuiltNextDir) { Remove-Item $BuiltNextDir -Recurse -Force -ErrorAction SilentlyContinue }
  Push-Location (Join-Path $RepoRoot "apps\web")
  try {
    $env:NEXT_TELEMETRY_DISABLED = "1"
    $env:NEXT_DIST_DIR = ".next-prod"
    & (Join-Path $RepoRoot "node_modules\.bin\next.cmd") build
    if ($LASTEXITCODE -ne 0) { throw "Next.js production build failed" }
  } finally {
    Remove-Item Env:NEXT_DIST_DIR -ErrorAction SilentlyContinue
    Pop-Location
  }
} else {
  Write-Host "1. Skipping Next.js build (reusing existing .next-prod)..."
  if (-not (Test-Path (Join-Path $BuiltNextDir "BUILD_ID"))) {
    throw "No apps/web/.next-prod/BUILD_ID found. Run without -SkipBuild first."
  }
}

Write-Host "2. Staging lean production bundle..."
if (Test-Path $Staging) { Remove-Item $Staging -Recurse -Force }
if (Test-Path $TarPath) { Remove-Item $TarPath -Force }
New-Item -ItemType Directory -Path $Staging | Out-Null

# Root files
Copy-Item (Join-Path $RepoRoot "package.json") $Staging -Force
if (Test-Path (Join-Path $RepoRoot "SKILLS.md")) { Copy-Item (Join-Path $RepoRoot "SKILLS.md") $Staging -Force }

# Write a lean workspace package.json excluding worker/mobile for fast npm install on EC2 (--omit=dev skips Electron)
$rootPkg = Get-Content (Join-Path $RepoRoot "package.json") -Raw | ConvertFrom-Json
$rootPkg.workspaces = @("packages/*", "apps/api", "apps/web", "apps/desktop")
[System.IO.File]::WriteAllText((Join-Path $Staging "package.json"), ($rootPkg | ConvertTo-Json -Depth 10), (New-Object System.Text.UTF8Encoding $false))

# Copy packages (core, db, cli) excluding node_modules & legacy migrations (we use prisma db push)
foreach ($pkg in @("packages\core", "packages\db", "packages\cli")) {
  $src = Join-Path $RepoRoot $pkg
  $dst = Join-Path $Staging $pkg
  if (Test-Path $src) {
    New-Item -ItemType Directory -Path $dst -Force | Out-Null
    $rcOut = robocopy $src $dst /E /MT:8 /R:1 /W:1 /NP /NS /NC /NFL /NDL /XD node_modules .git tmp migrations /XF "*.log" "*.db" "*.db-journal" "*.db-wal" "*.db-shm" 2>&1
    if ($LASTEXITCODE -ge 8) { Write-Host ($rcOut | Out-String); throw "robocopy failed for $pkg (code $LASTEXITCODE)" }
  }
}

# Copy apps/api (excluding node_modules, .env, tmp)
$apiDst = Join-Path $Staging "apps\api"
New-Item -ItemType Directory -Path $apiDst -Force | Out-Null
robocopy (Join-Path $RepoRoot "apps\api") $apiDst /E /MT:16 /R:1 /W:1 /NP /NFL /NDL /XD node_modules .git tmp /XF .env *.log | Out-Null
if ($LASTEXITCODE -ge 8) { throw "robocopy failed for apps/api" }

# Copy apps/desktop runtime services needed by @si/core handlerRegistry
$deskDst = Join-Path $Staging "apps\desktop"
New-Item -ItemType Directory -Path $deskDst -Force | Out-Null
foreach ($f in @("package.json", "coreRequire.js", "saasAi.js")) {
  $fp = Join-Path $RepoRoot "apps\desktop\$f"
  if (Test-Path $fp) { Copy-Item $fp $deskDst -Force }
}
robocopy (Join-Path $RepoRoot "apps\desktop\services") (Join-Path $deskDst "services") /E /MT:16 /R:1 /W:1 /NP /NFL /NDL /XD node_modules .git /XF *.log | Out-Null
if ($LASTEXITCODE -ge 8) { throw "robocopy failed for apps/desktop/services" }

# Copy apps/web pre-built runtime (.next, public, package.json, next.config.js)
$webDst = Join-Path $Staging "apps\web"
New-Item -ItemType Directory -Path $webDst -Force | Out-Null
foreach ($f in @("package.json", "next.config.js")) {
  $fp = Join-Path $RepoRoot "apps\web\$f"
  if (Test-Path $fp) { Copy-Item $fp $webDst -Force }
}
robocopy $BuiltNextDir (Join-Path $webDst ".next") /E /MT:16 /R:1 /W:1 /NP /NFL /NDL /XD cache /XF *.log | Out-Null
if ($LASTEXITCODE -ge 8) { throw "robocopy failed for apps/web/.next" }
if (Test-Path (Join-Path $RepoRoot "apps\web\public")) {
  robocopy (Join-Path $RepoRoot "apps\web\public") (Join-Path $webDst "public") /E /MT:16 /R:1 /W:1 /NP /NFL /NDL /XD videos | Out-Null
}

# Copy brain docs for live Brain / Blueprint references
if (Test-Path (Join-Path $RepoRoot "brain")) {
  robocopy (Join-Path $RepoRoot "brain") (Join-Path $Staging "brain") /E /MT:16 /R:1 /W:1 /NP /NFL /NDL /XD .git | Out-Null
}

Write-Host "3. Creating release archive..."
tar -czf $TarPath -C $Staging .
if (-not (Test-Path $TarPath)) { throw "Failed to create $TarPath" }
$sizeMb = [Math]::Round((Get-Item $TarPath).Length / 1MB, 2)
Write-Host "   Release archive size: $sizeMb MB"

$stamp = Get-Date -Format "yyyyMMdd-HHmmss"
$s3Key = "releases/social-imperialism/release-$stamp.tar.gz"
Write-Host "4. Uploading release to s3://$Bucket/$s3Key..."
aws s3 cp $TarPath "s3://$Bucket/$s3Key" --region $Region --profile $AwsProfile --only-show-errors
$presigned = aws s3 presign "s3://$Bucket/$s3Key" --expires-in 900 --region $Region --profile $AwsProfile

$seedFlag = if ($SeedDb) { "1" } else { "0" }
$remoteSh = @"
#!/usr/bin/env bash
set -euo pipefail
APP_DIR=/opt/social-imperialism/current
SHARED_ENV=/opt/social-imperialism/shared/api.env
TMP_TAR=/opt/social-imperialism/si-release.tar.gz

# Reclaim any leftover /tmp tmpfs space from older deploys
rm -rf /tmp/si-nm-cache /tmp/si-release.tar.gz 2>/dev/null || true
mkdir -p /opt/social-imperialism

echo '--- Downloading release bundle ---'
curl -fsSL "$presigned" -o "`$TMP_TAR"

mkdir -p "`$APP_DIR"
rm -rf /tmp/si-nm-cache 2>/dev/null || true
NM_CACHE=/opt/social-imperialism/.nm-cache
rm -rf "`$NM_CACHE" 2>/dev/null || true
# Preserve installed node_modules on same EBS volume (zero /tmp tmpfs usage, instant O(1) rename)
if [ -d "`$APP_DIR/node_modules" ]; then
  mv "`$APP_DIR/node_modules" "`$NM_CACHE"
fi
rm -rf "`$APP_DIR"/* "`$APP_DIR"/.[!.]* 2>/dev/null || true
tar -xzf "`$TMP_TAR" -C "`$APP_DIR"
rm -f "`$TMP_TAR"
if [ -d "`$NM_CACHE" ]; then
  mv "`$NM_CACHE" "`$APP_DIR/node_modules"
fi

# Link production env file (including root & packages/db so Prisma CLI reads via dotenv safely)
ln -sf "`$SHARED_ENV" "`$APP_DIR/.env"
ln -sf "`$SHARED_ENV" "`$APP_DIR/packages/db/.env"
ln -sf "`$SHARED_ENV" "`$APP_DIR/apps/api/.env"
ln -sf "`$SHARED_ENV" "`$APP_DIR/apps/desktop/.env"

# Persist studio-renders across deploys so generated MP4s never disappear
mkdir -p /opt/social-imperialism/shared/studio-renders /opt/social-imperialism/shared/tmp
mkdir -p "`$APP_DIR/apps/api/tmp"
rm -rf "`$APP_DIR/apps/api/tmp/studio-renders"
ln -sfn /opt/social-imperialism/shared/studio-renders "`$APP_DIR/apps/api/tmp/studio-renders"

cd "`$APP_DIR"
echo '--- Syncing Node dependencies ---'
NODE_OPTIONS="--max-old-space-size=768" npm install --omit=dev --no-audit --no-fund --legacy-peer-deps

echo '--- Generating Prisma client & syncing schema to shared RDS ---'
while IFS='=' read -r k v; do
  [[ -z "`$k" || "`$k" =~ ^[[:space:]]*# ]] && continue
  export "`$k=`$v"
done < "`$SHARED_ENV"
./node_modules/.bin/prisma generate --schema=packages/db/prisma/schema.prisma
./node_modules/.bin/prisma db push --schema=packages/db/prisma/schema.prisma --skip-generate

if [ "$seedFlag" = "1" ]; then
  echo '--- Seeding initial Admin & Workspace ---'
  node packages/db/src/seed.js || true
fi

echo '--- Installing systemd units (si-api & si-web) ---'
cat <<'UNIT' > /etc/systemd/system/si-api.service
[Unit]
Description=Social Imperialism Express API
After=network.target

[Service]
Type=simple
WorkingDirectory=/opt/social-imperialism/current/apps/api
EnvironmentFile=/opt/social-imperialism/shared/api.env
Environment=PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
Environment=TMPDIR=/opt/social-imperialism/shared/tmp
Environment=NODE_OPTIONS=--max-old-space-size=384
ExecStart=/usr/bin/node src/server.js
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
UNIT

cat <<'UNIT' > /etc/systemd/system/si-web.service
[Unit]
Description=Social Imperialism Next.js SSR Web
After=network.target si-api.service

[Service]
Type=simple
WorkingDirectory=/opt/social-imperialism/current/apps/web
Environment=NODE_ENV=production
Environment=PORT=3000
Environment=API_URL=http://127.0.0.1:4000
Environment=NODE_OPTIONS=--max-old-space-size=384
ExecStart=/opt/social-imperialism/current/node_modules/.bin/next start -H 127.0.0.1 -p 3000
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
UNIT

systemctl daemon-reload
systemctl enable si-api.service si-web.service
systemctl restart si-api.service
sleep 4
systemctl restart si-web.service
sleep 4

echo '--- Local Health Verification on EC2 ---'
curl -fsS http://127.0.0.1:4000/health | head -c 300 && echo ""
curl -fsS -o /dev/null -w "WEB_HTTP=%{http_code}\n" http://127.0.0.1:3000/
curl -fsS -o /dev/null -w "NGINX_HTTP=%{http_code}\n" http://127.0.0.1/
echo 'DEPLOY_COMPLETE'
"@

$tmpDeploySh = Join-Path $env:TEMP "si-deploy-remote.sh"
[System.IO.File]::WriteAllText($tmpDeploySh, ($remoteSh -replace "`r`n", "`n"), (New-Object System.Text.UTF8Encoding $false))
$shKey = "tmp/si-deploy-$stamp.sh"
aws s3 cp $tmpDeploySh "s3://$Bucket/$shKey" --region $Region --profile $AwsProfile --only-show-errors
Remove-Item $tmpDeploySh -Force -ErrorAction SilentlyContinue

try {
  $shUrl = aws s3 presign "s3://$Bucket/$shKey" --expires-in 300 --region $Region --profile $AwsProfile
  $ssmJson = Join-Path $env:TEMP "ssm-deploy-ec2.json"
  $payload = @{ commands = @("curl -fsSL '$shUrl' -o /tmp/si-deploy.sh && chmod 700 /tmp/si-deploy.sh && bash /tmp/si-deploy.sh && rm -f /tmp/si-deploy.sh") } | ConvertTo-Json -Depth 4
  [System.IO.File]::WriteAllText($ssmJson, $payload, (New-Object System.Text.UTF8Encoding $false))

  Write-Host "5. Executing remote deploy on $InstanceId via AWS SSM..."
  $cmdId = aws ssm send-command --instance-ids $InstanceId --document-name "AWS-RunShellScript" --timeout-seconds 600 --parameters "file://$($ssmJson -replace '\\','/')" --region $Region --profile $AwsProfile --query "Command.CommandId" --output text
  Remove-Item $ssmJson -Force -ErrorAction SilentlyContinue
  Write-Host "   SSM CommandId: $cmdId"

  for ($i=0; $i -lt 90; $i++) {
    Start-Sleep -Seconds 5
    $st = aws ssm get-command-invocation --command-id $cmdId --instance-id $InstanceId --region $Region --profile $AwsProfile --query "Status" --output text 2>$null
    if ($st -in @('Success','Failed','TimedOut','Cancelled')) { break }
  }
  $res = aws ssm get-command-invocation --command-id $cmdId --instance-id $InstanceId --region $Region --profile $AwsProfile --query "{Status:Status,Out:StandardOutputContent,Err:StandardErrorContent}" --output json | ConvertFrom-Json
  Write-Host "   SSM Status: $($res.Status)"
  if ($res.Out) { Write-Host $res.Out }
  if ($res.Err) { Write-Host "STDERR:`n$($res.Err)" }
  if ($res.Status -ne "Success") { throw "EC2 deploy failed ($($res.Status))" }
} finally {
  aws s3 rm "s3://$Bucket/$shKey" --region $Region --profile $AwsProfile --only-show-errors 2>$null
  Remove-Item $Staging -Recurse -Force -ErrorAction SilentlyContinue
  Remove-Item $TarPath -Force -ErrorAction SilentlyContinue
}
Write-Host "Done! Social Imperialism is live on $InstanceId."
