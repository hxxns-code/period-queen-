# Period Queen setup (Windows PowerShell). What this does:
#  1. creates backend\.venv and installs Python packages
#  2. creates backend\.env (random keys, your DB password) if it does not exist. It never overwrites an existing .env
#  3. installs frontend packages with npm
# It does NOT create the PostgreSQL database or change anything outside this folder. See README step 2.
$ErrorActionPreference = "Stop"
$root = $PSScriptRoot

function Find-Python {
  foreach ($c in @("python", "py")) { if (Get-Command $c -ErrorAction SilentlyContinue) { return $c } }
  throw "Python was not found. Install Python 3.11+ from python.org and tick 'Add python.exe to PATH'."
}
$py = Find-Python
$pyArgs = if ($py -eq "py") { @("-3") } else { @() }

Write-Host "==> Backend: virtual environment and packages"
Set-Location "$root\backend"
if (-not (Test-Path ".venv")) { & $py @pyArgs -m venv .venv }
$vpy = ".\.venv\Scripts\python.exe"
& $vpy -m pip install --upgrade pip
& $vpy -m pip install -r requirements.txt

if (-not (Test-Path ".env")) {
  Write-Host "==> Creating backend\.env"
  $secure = Read-Host "Password for the PostgreSQL user 'periodqueen' (letters and digits are safest)" -AsSecureString
  $plain = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
  $enc = [uri]::EscapeDataString($plain)
  $secret = & $vpy -c "import secrets;print(secrets.token_urlsafe(48))"
  $notes = & $vpy -c "from cryptography.fernet import Fernet;print(Fernet.generate_key().decode())"
  $backup = & $vpy -c "from cryptography.fernet import Fernet;print(Fernet.generate_key().decode())"
  $text = Get-Content ".env.example" -Raw
  $text = $text.Replace("CHANGE_ME", $enc)
  $text = [regex]::Replace($text, "(?m)^SECRET_KEY=.*$", { "SECRET_KEY=$secret" })
  $text = [regex]::Replace($text, "(?m)^NOTES_ENCRYPTION_KEY=.*$", { "NOTES_ENCRYPTION_KEY=$notes" })
  $text = [regex]::Replace($text, "(?m)^BACKUP_KEY=.*$", { "BACKUP_KEY=$backup" })
  # write UTF-8 WITHOUT a byte-order mark (Windows PowerShell 5.1 would add one with Set-Content -Encoding UTF8)
  [System.IO.File]::WriteAllText("$PWD\.env", $text, (New-Object System.Text.UTF8Encoding($false)))
  Write-Host "IMPORTANT: copy NOTES_ENCRYPTION_KEY and BACKUP_KEY from backend\.env into a password manager NOW."
  Write-Host "           Without NOTES_ENCRYPTION_KEY your encrypted notes cannot be recovered, even from a backup."
} else { Write-Host "==> backend\.env already exists, leaving it alone" }

Write-Host "==> Frontend: npm install"
Set-Location "$root\frontend"
npm install
Write-Host "`nDone. Next (README step 3): create the database, then:"
Write-Host "  cd backend; .\.venv\Scripts\alembic upgrade head"
Write-Host "  .\.venv\Scripts\python -m app.cli create-user you@example.com `"Eman`""
Write-Host "Then run .\start-backend.ps1 and .\start-frontend.ps1 in two windows."
Set-Location $root
