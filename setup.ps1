# Period Queen setup (Windows PowerShell). What this does:
#  1. creates backend\.venv and installs Python packages
#  2. creates backend\.env (random SECRET_KEY, your DB password) if it does not exist
#  3. installs frontend packages with npm
# It does NOT create the PostgreSQL database or touch anything outside this folder. See README step 3.
$ErrorActionPreference = "Stop"
$root = $PSScriptRoot

Write-Host "==> Backend: virtual environment and packages"
Set-Location "$root\backend"
if (-not (Test-Path ".venv")) { python -m venv .venv }
& ".\.venv\Scripts\python.exe" -m pip install --upgrade pip
& ".\.venv\Scripts\python.exe" -m pip install -r requirements.txt

if (-not (Test-Path ".env")) {
  Write-Host "==> Creating backend\.env"
  $secure = Read-Host "Choose the password you used (or will use) for the PostgreSQL user 'periodqueen'" -AsSecureString
  $plain = [Runtime.InteropServices.Marshal]::PtrToStringAuto([Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure))
  $enc = [uri]::EscapeDataString($plain)
  $key = & ".\.venv\Scripts\python.exe" -c "import secrets;print(secrets.token_urlsafe(48))"
  $content = (Get-Content ".env.example" -Raw) -replace "CHANGE_ME", $enc -replace "(?m)^SECRET_KEY=.*$", "SECRET_KEY=$key"
  Set-Content -Path ".env" -Value $content -Encoding UTF8
} else { Write-Host "==> backend\.env already exists, leaving it alone" }

Write-Host "==> Frontend: npm install"
Set-Location "$root\frontend"
npm install
Write-Host "`nDone. Next: create the database (README step 3), then run:"
Write-Host "  cd backend; .\.venv\Scripts\alembic upgrade head"
Write-Host "  .\.venv\Scripts\python -m app.cli create-user you@example.com `"Eman`""
Write-Host "  .\start-backend.ps1   (in one window)   and   .\start-frontend.ps1   (in another)"
Set-Location $root
