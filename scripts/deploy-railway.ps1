param(
  [string]$Domain = "https://guardian-production-d0fc.up.railway.app"
)

$ErrorActionPreference = "Stop"
$workspace = Split-Path -Parent $PSScriptRoot
$envPath = Join-Path $workspace ".env"

if (-not (Test-Path -LiteralPath $envPath)) {
  throw "Fichier .env absent. Copiez .env.example puis renseignez les secrets."
}

$values = @{}
Get-Content -LiteralPath $envPath | ForEach-Object {
  if ($_ -match '^([A-Z][A-Z0-9_]*)=(.*)$') {
    $values[$Matches[1]] = $Matches[2]
  }
}

$secret = if ($values["SUPABASE_SECRET_KEY"]) {
  $values["SUPABASE_SECRET_KEY"]
} else {
  $values["SUPABASE_SERVICE_ROLE_KEY"]
}

if (-not $secret) {
  throw "SUPABASE_SECRET_KEY est vide. Créez/copiez une clé sb_secret_ depuis Supabase avant le passage en production."
}

$values["NODE_ENV"] = "production"
$values["APP_URL"] = $Domain.TrimEnd("/")
$values["SERVER_URL"] = $Domain.TrimEnd("/")
$values["SUPABASE_SECRET_KEY"] = $secret

$required = @(
  "NODE_ENV", "PORT", "APP_URL", "SERVER_URL", "OWNER_ID",
  "OWNER_ACCESS_CODE_HASH", "SUPABASE_URL", "SUPABASE_PUBLISHABLE_KEY", "SUPABASE_SECRET_KEY",
  "VAPID_SUBJECT", "VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "CATALOG_PROVIDER",
  "VINTED_AUTHORIZATION_CONFIRMED", "VINTED_HEADLESS", "VINTED_MIN_INTERVAL_SECONDS",
  "VINTED_NAVIGATION_TIMEOUT_SECONDS", "VINTED_MAX_ITEMS", "PROVIDER_TIMEOUT_SECONDS",
  "POLL_INTERVAL_SECONDS", "LOG_LEVEL"
)

foreach ($key in $required) {
  if (-not $values[$key]) { throw "Variable obligatoire absente : $key" }
}

if ($values["OWNER_ID"] -notmatch '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[1-8][0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12}$') {
  throw "OWNER_ID doit être un UUID valide."
}
if ($values["OWNER_ACCESS_CODE_HASH"] -notmatch '^[0-9a-fA-F]{64}$') {
  throw "OWNER_ACCESS_CODE_HASH doit être le SHA-256 produit par bun run access:generate."
}

$arguments = @("variable", "set")
foreach ($key in $required) { $arguments += "$key=$($values[$key])" }
$arguments += "--skip-deploys"

Push-Location $workspace
try {
  & npx -y "@railway/cli@latest" @arguments | Out-Null
  if ($LASTEXITCODE -ne 0) { throw "Échec de l’injection des variables Railway." }

  & npx -y "@railway/cli@latest" up --service guardian --ci
  if ($LASTEXITCODE -ne 0) { throw "Le déploiement Railway a échoué. Consultez les logs de build Railway." }
} finally {
  Pop-Location
}

Write-Host "Déploiement terminé : $Domain"
