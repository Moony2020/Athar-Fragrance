param()

$ErrorActionPreference = 'Stop'

function Assert-ApprovedMongoUri {
  param(
    [Parameter(Mandatory = $true)][string]$Value,
    [Parameter(Mandatory = $true)][string]$ExpectedUser
  )

  try { $parsed = [Uri]$Value } catch { throw 'A required authenticated Stage 10.4 Mongo URI is invalid.' }
  $userInfo = $parsed.UserInfo.Split(':', 2)
  $query = @($parsed.Query.TrimStart('?').Split('&') | Sort-Object)
  $expectedQuery = @('authSource=athar_stage104_test', 'directConnection=true', 'replicaSet=rs0' | Sort-Object)

  if ($parsed.Scheme -ne 'mongodb' -or $parsed.Host -ne '127.0.0.1' -or $parsed.Port -ne 37873 -or
      $parsed.AbsolutePath -ne '/' -or $userInfo.Count -ne 2 -or
      [Uri]::UnescapeDataString($userInfo[0]) -ne $ExpectedUser -or [string]::IsNullOrWhiteSpace($userInfo[1]) -or
      ($query -join '&') -ne ($expectedQuery -join '&')) {
    throw 'Mongo target did not match the explicitly approved Stage 10.4 local identity and database.'
  }
}

function Set-ProcessEnvironmentValue {
  param([string]$Name, [AllowNull()][string]$Value)
  if ($null -eq $Value) { Remove-Item -Path ("Env:" + $Name) -ErrorAction SilentlyContinue }
  else { Set-Item -Path ("Env:" + $Name) -Value $Value }
}

function New-RandomSecret {
  return ((1..4 | ForEach-Object { [Guid]::NewGuid().ToString('N') }) -join '')
}

$workspaceRoot = (Resolve-Path (Join-Path $PSScriptRoot '..')).Path
$runtimeUri = $env:ATHAR_STAGE104_V2_RUNTIME_URI
$cleanupUri = $env:ATHAR_STAGE104_V2_CLEANUP_URI
if ([string]::IsNullOrWhiteSpace($runtimeUri) -or [string]::IsNullOrWhiteSpace($cleanupUri)) {
  throw 'Source the authorized Stage 10.4 test Mongo environment before running this script.'
}
Assert-ApprovedMongoUri -Value $runtimeUri -ExpectedUser 'athar_stage104_runtime'
Assert-ApprovedMongoUri -Value $cleanupUri -ExpectedUser 'athar_stage104_fixture_cleanup'

$node = (Get-Command node.exe -ErrorAction Stop).Source
$chrome = 'C:\Program Files\Google\Chrome\Application\chrome.exe'
if (!(Test-Path -LiteralPath $chrome)) { throw 'The verified local Chrome executable is unavailable.' }
if (Get-NetTCPConnection -LocalPort 3104 -State Listen -ErrorAction SilentlyContinue) {
  throw 'Port 3104 is already occupied. No server was started and no existing process was touched.'
}

$tempRoot = Join-Path ([IO.Path]::GetTempPath()) ("athar-stage104-http-{0}" -f [Guid]::NewGuid().ToString('N'))
$resolvedTemp = [IO.Path]::GetFullPath($tempRoot)
$systemTemp = [IO.Path]::GetFullPath([IO.Path]::GetTempPath())
if (!$resolvedTemp.StartsWith($systemTemp, [StringComparison]::OrdinalIgnoreCase) -or
    $resolvedTemp.StartsWith($workspaceRoot, [StringComparison]::OrdinalIgnoreCase)) {
  throw 'Temporary checkout path failed its isolation check.'
}

$environmentNames = @(
  'NODE_ENV', 'AUTH_URL', 'NEXT_PUBLIC_SITE_URL', 'NEXTAUTH_URL', 'BASE_URL',
  'MONGODB_URI', 'MONGODB_DB_NAME', 'ATHAR_STAGE104_MONGO_URI', 'ATHAR_STAGE104_CLEANUP_URI',
  'ATHAR_STAGE104_DRAFT_CREATION', 'ATHAR_STAGE104_HTTP_RUNNER',
  'ADMIN_LOGIN_RATE_LIMIT_HMAC_SECRET', 'AUTH_SECRET', 'NEXTAUTH_SECRET',
  'ADMIN_ACTIVATION_RATE_LIMIT_HMAC_SECRET', 'ATHAR_STAGE104_V2_INDEX_ADMIN_URI',
  'ATHAR_STAGE104_V2_USER_ADMIN_URI'
)
$previousEnvironment = @{}
foreach ($name in $environmentNames) { $previousEnvironment[$name] = [Environment]::GetEnvironmentVariable($name, 'Process') }

$server = $null
$testExitCode = $null
$serverStopped = $false
$testLog = Join-Path $tempRoot 'stage104-http-test.stdout.log'
$testErrorLog = Join-Path $tempRoot 'stage104-http-test.stderr.log'
$serverLog = Join-Path $tempRoot 'stage104-http-next.stdout.log'
$serverErrorLog = Join-Path $tempRoot 'stage104-http-next.stderr.log'

try {
  $null = New-Item -ItemType Directory -Path $tempRoot
  $excludedDirectories = @(
    (Join-Path $workspaceRoot '.git'), (Join-Path $workspaceRoot '.next'),
    (Join-Path $workspaceRoot '.codex'), (Join-Path $workspaceRoot '.aws'),
    (Join-Path $workspaceRoot '.agents'), (Join-Path $workspaceRoot '.playwright-mcp'),
    (Join-Path $workspaceRoot '.codex-remote-attachments'), (Join-Path $workspaceRoot '.kilo'),
    (Join-Path $workspaceRoot 'coverage'), (Join-Path $workspaceRoot 'playwright-report'),
    (Join-Path $workspaceRoot 'test-results')
  )
  & robocopy.exe $workspaceRoot $tempRoot /E /COPY:DAT /DCOPY:DAT /R:1 /W:1 /NFL /NDL /NJH /NJS /NP `
    /XD $excludedDirectories /XF '.env*' '*.env*' '.npmrc' '.npmrc.*' '*.pem' '*.key' '*.pfx' '*.p12' '*.crt' '*.cer' `
      'debug.log' '*.log' '*.pdf' 'credentials.json' 'service-account*.json' | Out-Null
  $copyExitCode = $LASTEXITCODE
  if ($copyExitCode -ge 8) { throw "Isolated checkout copy failed with robocopy exit code $copyExitCode." }

  if ((Test-Path -LiteralPath (Join-Path $tempRoot '.git')) -or (Test-Path -LiteralPath (Join-Path $tempRoot '.next'))) {
    throw 'The isolated checkout unexpectedly contains Git metadata or a Next build directory.'
  }
  $envFiles = Get-ChildItem -LiteralPath $tempRoot -Recurse -Force -File | Where-Object { $_.Name -like '.env*' }
  if ($envFiles) { throw 'An environment file was found in the isolated checkout; stopped before server startup.' }
  if (!(Test-Path -LiteralPath (Join-Path $tempRoot 'node_modules\next\dist\bin\next')) -or
      !(Test-Path -LiteralPath (Join-Path $tempRoot 'node_modules\@playwright\test\cli.js'))) {
    throw 'The isolated checkout is missing its installed Next.js or Playwright runtime.'
  }

  $testRuntimeUri = $runtimeUri
  $testCleanupUri = $cleanupUri
  Set-ProcessEnvironmentValue 'NODE_ENV' 'development'
  Set-ProcessEnvironmentValue 'AUTH_URL' 'http://localhost:3104'
  Set-ProcessEnvironmentValue 'NEXT_PUBLIC_SITE_URL' 'http://localhost:3104'
  Set-ProcessEnvironmentValue 'NEXTAUTH_URL' 'http://localhost:3104'
  Set-ProcessEnvironmentValue 'BASE_URL' 'http://localhost:3104'
  Set-ProcessEnvironmentValue 'MONGODB_URI' $testRuntimeUri
  Set-ProcessEnvironmentValue 'MONGODB_DB_NAME' 'athar_stage104_test'
  Set-ProcessEnvironmentValue 'ATHAR_STAGE104_MONGO_URI' $testRuntimeUri
  Set-ProcessEnvironmentValue 'ATHAR_STAGE104_CLEANUP_URI' $testCleanupUri
  Set-ProcessEnvironmentValue 'ATHAR_STAGE104_DRAFT_CREATION' '1'
  Set-ProcessEnvironmentValue 'ATHAR_STAGE104_HTTP_RUNNER' '1'
  Set-ProcessEnvironmentValue 'ADMIN_LOGIN_RATE_LIMIT_HMAC_SECRET' (New-RandomSecret)
  Set-ProcessEnvironmentValue 'AUTH_SECRET' (New-RandomSecret)
  Set-ProcessEnvironmentValue 'NEXTAUTH_SECRET' $null
  Set-ProcessEnvironmentValue 'ADMIN_ACTIVATION_RATE_LIMIT_HMAC_SECRET' $null
  Set-ProcessEnvironmentValue 'ATHAR_STAGE104_V2_INDEX_ADMIN_URI' $null
  Set-ProcessEnvironmentValue 'ATHAR_STAGE104_V2_USER_ADMIN_URI' $null

  $server = Start-Process -FilePath $node -ArgumentList @(
    'node_modules/next/dist/bin/next', 'dev', '--hostname', 'localhost', '--port', '3104'
  ) -WorkingDirectory $tempRoot -WindowStyle Hidden -PassThru `
    -RedirectStandardOutput $serverLog -RedirectStandardError $serverErrorLog

  $ready = $false
  for ($attempt = 0; $attempt -lt 90; $attempt++) {
    Start-Sleep -Seconds 1
    if ($server.HasExited) { throw "Isolated Next server exited with code $($server.ExitCode)." }
    try {
      $null = Invoke-RestMethod -Uri 'http://localhost:3104/api/auth/csrf' -TimeoutSec 2
      $ready = $true
      break
    } catch { }
  }
  if (!$ready) { throw 'Isolated Next server did not become ready on localhost:3104.' }

  $listeners = Get-NetTCPConnection -LocalPort 3104 -State Listen -ErrorAction SilentlyContinue
  $loopbackAddresses = @('127.0.0.1', '::1')
  if (!$listeners -or ($listeners | Where-Object { $_.LocalAddress -notin $loopbackAddresses })) {
    throw 'The test server did not bind exclusively to loopback addresses.'
  }

  $processTable = Get-CimInstance Win32_Process
  foreach ($listener in $listeners) {
    $processId = [int]$listener.OwningProcess
    $belongsToServer = $false
    for ($depth = 0; $depth -lt 24 -and $processId -gt 0; $depth++) {
      if ($processId -eq $server.Id) { $belongsToServer = $true; break }
      $process = $processTable | Where-Object { [int]$_.ProcessId -eq $processId } | Select-Object -First 1
      if (!$process) { break }
      $processId = [int]$process.ParentProcessId
    }
    if (!$belongsToServer) { throw 'Port 3104 listener ownership did not match the isolated server process tree.' }
  }

  $testProcess = Start-Process -FilePath $node -ArgumentList @(
    'node_modules/@playwright/test/cli.js', 'test', '--config=playwright.stage104.config.ts', '--trace=off'
  ) -WorkingDirectory $tempRoot -WindowStyle Hidden -Wait -PassThru `
    -RedirectStandardOutput $testLog -RedirectStandardError $testErrorLog
  $testExitCode = $testProcess.ExitCode
  if ($testExitCode -ne 0) {
    throw "Stage 10.4 HTTP regression failed with exit code $testExitCode. Sanitized details are not emitted; logs remain in the isolated temporary checkout."
  }

  Write-Output 'Stage 10.4 real Auth.js HTTP regression: PASS (1/1; exit 0).'
  Write-Output 'The test server used an isolated checkout and loopback port 3104.'
  Write-Output 'MongoDB target was the authenticated local Stage 10.4 database only; credentials were not printed.'
  Write-Output ("Isolated logs and test artifacts: " + $tempRoot)
}
finally {
  if ($server -and !$server.HasExited) {
    & taskkill.exe /PID $server.Id /T /F *> $null
    $serverStopped = $true
  } elseif ($server) { $serverStopped = $true }

  $remaining = Get-NetTCPConnection -LocalPort 3104 -State Listen -ErrorAction SilentlyContinue
  if ($remaining) {
    if ($server -and !$server.HasExited) {
      & taskkill.exe /PID $server.Id /T /F *> $null
    }
    $remaining = Get-NetTCPConnection -LocalPort 3104 -State Listen -ErrorAction SilentlyContinue
    if ($remaining) { Write-Warning 'Port 3104 still has a listener; it was not terminated unless owned by this script.' }
  }

  foreach ($name in $environmentNames) {
    Set-ProcessEnvironmentValue $name $previousEnvironment[$name]
  }
  if ($server) {
    Write-Output ("Temporary server stopped: " + $serverStopped + '; port 3104 still listening: ' + [bool](Get-NetTCPConnection -LocalPort 3104 -State Listen -ErrorAction SilentlyContinue))
  }
}
