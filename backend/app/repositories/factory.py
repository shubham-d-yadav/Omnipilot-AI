from __future__ import annotations

import os
from functools import lru_cache

from app.config import get_settings
from app.repositories.base import BaseRepository, RepositoryError
from app.repositories.sqlite_repository import LocalSQLiteRepository


def _has_firestore_config() -> bool:
    settings = get_settings()
    return bool(
        settings.firestore_emulator_host
        or os.environ.get("FIRESTORE_EMULATOR_HOST")
        or os.environ.get("GOOGLE_APPLICATION_CREDENTIALS")
        or settings.google_cloud_project
    )


@lru_cache
def get_repository() -> BaseRepository:
    settings = get_settings()
    mode = settings.data_backend

    if mode == "sqlite":
        return LocalSQLiteRepository(settings.sqlite_path)

    if mode == "firestore":
        from app.repositories.firestore_repository import FirestoreRepository

        repo = FirestoreRepository(project_id=settings.google_cloud_project or None)
        ok, detail = repo.health_check()
        if not ok:
            raise RepositoryError(detail)
        return repo

    # mode == "auto"
    if _has_firestore_config():
        try:
            from app.repositories.firestore_repository import FirestoreRepository

            repo = FirestoreRepository(project_id=settings.google_cloud_project or None)
            ok, _ = repo.health_check()
            if ok:
                return repo
        except Exception:
            pass

    return LocalSQLiteRepository(settings.sqlite_path)
