"""`python -m app` — chay dich vu voi cau hinh tu bien moi truong (xem config.py)."""
import uvicorn

from .config import get_settings

if __name__ == "__main__":
    s = get_settings()
    uvicorn.run("app.main:create_app", factory=True, host=s.host, port=s.port, log_level="info")
