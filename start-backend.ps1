# Starts the API on http://127.0.0.1:8000 (reload mode, development only).
Set-Location "$PSScriptRoot\backend"
& ".\.venv\Scripts\python.exe" -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
