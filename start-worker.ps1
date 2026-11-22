# Runs the reminder worker (delivers due reminders as push notifications). Keep it open next to the backend.
Set-Location "$PSScriptRoot\backend"
& ".\.venv\Scripts\python.exe" -m app.tools.reminder_worker
