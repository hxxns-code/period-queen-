"""python -m app.tools.generate_vapid  ->  prints a fresh VAPID key pair for backend/.env (keep the private key secret)."""
from app.modules.reminders.webpush import generate_keys

priv, pub = generate_keys()
print(f"VAPID_PRIVATE_KEY={priv}\nVAPID_PUBLIC_KEY={pub}\nVAPID_SUBJECT=mailto:you@example.com   # change to a real contact address")
