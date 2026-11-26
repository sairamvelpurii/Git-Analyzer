"""Internal service-to-service shared-secret verification dependency."""

from __future__ import annotations

import hmac
from fastapi import Header, HTTPException, status

from app.core.config import get_settings


def verify_internal_secret(
    x_internal_secret: str | None = Header(default=None),
) -> None:
    """Validate optional X-Internal-Secret header sent by the Express backend.

    When `AI_INTERNAL_SECRET` is configured in production, requests missing a
    matching secret are rejected with HTTP 403. When empty in local development,
    requests proceed normally on the trusted internal network.
    """
    expected = get_settings().ai_internal_secret
    if not expected:
        return
    if not x_internal_secret or not hmac.compare_digest(x_internal_secret, expected):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Invalid or missing internal service secret",
        )
