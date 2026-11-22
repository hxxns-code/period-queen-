from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import current_user, require_consent
from app.core import clock
from app.database.session import get_db
from app.models import HealthProfile, User
from app.schemas import HealthProfileIn, PreferencesOut, PreferencesPatch, ProfileIn, ProfileOut

router = APIRouter(tags=["profile"])


@router.get("/profile", response_model=ProfileOut)
def get_profile(user: User = Depends(current_user)):
    return user.profile


@router.put("/profile", response_model=ProfileOut)
def put_profile(body: ProfileIn, user: User = Depends(current_user), db: Session = Depends(get_db)):
    for k, v in body.model_dump().items():
        setattr(user.profile, k, v)
    db.commit()
    return user.profile


@router.post("/onboarding/complete")
def complete_onboarding(user: User = Depends(current_user), db: Session = Depends(get_db)):
    user.profile.onboarding_completed_at = clock.now()
    db.commit()
    return {"ok": True}


@router.get("/preferences", response_model=PreferencesOut)
def get_prefs(user: User = Depends(current_user)):
    return user.preferences


@router.patch("/preferences", response_model=PreferencesOut)
def patch_prefs(body: PreferencesPatch, user: User = Depends(current_user), db: Session = Depends(get_db)):
    for k in body.model_fields_set:
        v = getattr(body, k)
        if v is not None:
            setattr(user.preferences, k, v)
    db.commit()
    return user.preferences


def _health(db: Session, user: User) -> HealthProfile:
    hp = db.scalar(select(HealthProfile).where(HealthProfile.user_id == user.id))
    if not hp:
        hp = HealthProfile(user_id=user.id)
        db.add(hp); db.flush()
    return hp


@router.get("/health-profile", response_model=HealthProfileIn)
def get_health(user: User = Depends(current_user), db: Session = Depends(get_db)):
    hp = _health(db, user); db.commit()
    return hp


@router.put("/health-profile", response_model=HealthProfileIn)
def put_health(body: HealthProfileIn, user: User = Depends(require_consent), db: Session = Depends(get_db)):
    hp = _health(db, user)
    for k, v in body.model_dump().items():
        setattr(hp, k, v)
    db.commit()
    return hp
