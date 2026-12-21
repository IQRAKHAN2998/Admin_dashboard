import time
from datetime import timedelta

import jwt
import pytest
from pydantic import ValidationError

from app.core.config import Settings, get_settings
from app.core.security import (
    ACCESS_TOKEN_TYPE,
    JWT_ALGORITHM,
    TokenError,
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)


def test_hash_is_bcrypt_and_not_plaintext() -> None:
    hashed = hash_password("Correct-horse-1")
    assert hashed != "Correct-horse-1"
    assert hashed.startswith("$2")


def test_hashes_use_a_fresh_salt() -> None:
    assert hash_password("Correct-horse-1") != hash_password("Correct-horse-1")


def test_verify_password_accepts_correct_and_rejects_wrong() -> None:
    hashed = hash_password("Correct-horse-1")
    assert verify_password("Correct-horse-1", hashed) is True
    assert verify_password("wrong-password-1", hashed) is False


def test_verify_password_returns_false_for_malformed_hash() -> None:
    assert verify_password("Correct-horse-1", "not-a-bcrypt-hash") is False


def test_access_token_round_trip() -> None:
    token = create_access_token(subject="42", role="admin")
    payload = decode_access_token(token)
    assert payload["sub"] == "42"
    assert payload["role"] == "admin"
    assert payload["type"] == ACCESS_TOKEN_TYPE


def test_expired_token_is_rejected() -> None:
    token = create_access_token(subject="1", role="admin", expires_delta=timedelta(seconds=-60))
    with pytest.raises(TokenError):
        decode_access_token(token)


def test_token_signed_with_another_key_is_rejected() -> None:
    now = int(time.time())
    forged = jwt.encode(
        {"sub": "1", "role": "super_admin", "type": ACCESS_TOKEN_TYPE, "iat": now, "exp": now + 600},
        "another-key-that-is-long-enough-for-hs256",
        algorithm=JWT_ALGORITHM,
    )
    with pytest.raises(TokenError):
        decode_access_token(forged)


def test_unsigned_token_is_rejected() -> None:
    now = int(time.time())
    unsigned = jwt.encode(
        {"sub": "1", "role": "super_admin", "type": ACCESS_TOKEN_TYPE, "iat": now, "exp": now + 600},
        None,
        algorithm="none",
    )
    with pytest.raises(TokenError):
        decode_access_token(unsigned)


def test_token_of_wrong_type_is_rejected() -> None:
    now = int(time.time())
    key = get_settings().jwt_secret_key.get_secret_value()
    other_type = jwt.encode(
        {"sub": "1", "role": "admin", "type": "refresh", "iat": now, "exp": now + 600},
        key,
        algorithm=JWT_ALGORITHM,
    )
    with pytest.raises(TokenError):
        decode_access_token(other_type)


def test_short_jwt_secret_is_rejected(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("DB_PASSWORD", "test-only")
    monkeypatch.setenv("JWT_SECRET_KEY", "too-short")
    with pytest.raises(ValidationError):
        Settings(_env_file=None)
