from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import CONSENT_VERSION, PURPOSES, current_user, latest_consents
from app.database.session import get_db
from app.models import ConsentRecord, User
from app.schemas import ConsentIn

router = APIRouter(prefix="/consent", tags=["consent"])


@router.get("")
def get_consent(user: User = Depends(current_user), db: Session = Depends(get_db)):
    cur = latest_consents(db, user.id)
    hist = db.scalars(select(ConsentRecord).where(ConsentRecord.user_id == user.id).order_by(ConsentRecord.created_at.desc())).all()
    return {
        "version": CONSENT_VERSION,
        "purposes": [{"purpose": p, "required": req, "granted": bool(cur.get(p) and cur[p].granted),
                      "current_version": bool(cur.get(p) and cur[p].version == CONSENT_VERSION),
                      "recorded_at": cur[p].created_at.isoformat() if cur.get(p) else None} for p, req in PURPOSES.items()],
        "history": [{"purpose": h.purpose, "granted": h.granted, "version": h.version, "at": h.created_at.isoformat()} for h in hist],
    }


@router.post("")
def set_consent(body: ConsentIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    db.add(ConsentRecord(user_id=user.id, purpose=body.purpose, granted=body.granted, version=CONSENT_VERSION))
    db.commit()
    return get_consent(user, db)
