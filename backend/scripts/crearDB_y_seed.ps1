# Crear base de datos y seed para PapeleriaCentral
# Uso: PowerShell -ExecutionPolicy Bypass -File .\crearDB_y_seed.ps1 -EnvFile ..\.env
param(
  [string]$EnvFile = "..\.env"
)

function Parse-DatabaseUrl($url) {
  $result = @{ server = $null; database = $null; user = $null; password = $null }
  if (-not $url) { return $result }
  $clean = $url -replace '^sqlserver:\/\/', ''
  $parts = $clean -split ';' | Where-Object { $_ -ne '' }
  $first = $parts[0]
  $result.server = $first
  foreach ($p in $parts) {
    if ($p -match '^database=(.+)') { $result.database = $Matches[1] }
    if ($p -match '^user(?: id)?=(.+)') { $result.user = $Matches[1] }
    if ($p -match '^password=(.+)') { $result.password = $Matches[1] }
  }
  return $result
}

# Leer DATABASE_URL desde .env o variable de entorno
$raw = $null
$envPath = Join-Path $PSScriptRoot $EnvFile
if (Test-Path $envPath) {
  $content = Get-Content $envPath -Raw
  $m = [regex]::Match($content, 'DATABASE_URL=(.+)')
  if ($m.Success) { $raw = $m.Groups[1].Value.Trim() }
}
if (-not $raw) { $raw = $env:DATABASE_URL }
if (-not $raw) {
  Write-Error "No se encontró DATABASE_URL en $envPath ni en las variables de entorno. Ajusta y vuelve a intentar."
  exit 1
}

$config = Parse-DatabaseUrl $raw
if (-not $config.server) { Write-Error "No pude parsear el servidor desde DATABASE_URL: $raw"; exit 1 }

$initPath = Join-Path $PSScriptRoot "..\sqlserver\init.sql"
if (-not (Test-Path $initPath)) { Write-Error "No se encontró init.sql en $initPath"; exit 1 }

try {
  Write-Host "Ejecutando script de creación en servidor: $($config.server)"

  # Preferir Invoke-Sqlcmd si está disponible
  if (Get-Command Invoke-Sqlcmd -ErrorAction SilentlyContinue) {
    Write-Host "Usando Invoke-Sqlcmd..."
    Invoke-Sqlcmd -ServerInstance $config.server -Username $config.user -Password $config.password -InputFile $initPath
  } else {
    # Fallback a sqlcmd
    $sqlcmd = "sqlcmd -S $($config.server)"
    if ($config.user) { $sqlcmd += " -U $($config.user) -P `"$($config.password)`"" }
    $sqlcmd += " -i `"$initPath`""
    Write-Host "Ejecutando: $sqlcmd"
    $proc = Start-Process -FilePath sqlcmd -ArgumentList @('-S', $config.server, '-U', $config.user, '-P', $config.password, '-i', $initPath) -NoNewWindow -Wait -PassThru
    if ($proc.ExitCode -ne 0) { throw "sqlcmd falló con código $($proc.ExitCode)" }
  }

  Write-Host "Inicialización completada. Ejecutando seed..."
  Push-Location (Join-Path $PSScriptRoot "..")
  npm run seed
  Pop-Location
  Write-Host "Seed completado. Listo."
} catch {
  Write-Error "Error al crear la base o al seed: $_"
  exit 1
}
