import time
import pytest
from rate_limit import SlidingWindowRateLimiter, create_rate_limit_middleware

def dummy_app(environ):
    return 200, [("Content-Type", "text/plain")], b"OK"

def test_missing_key_returns_401():
    mw = create_rate_limit_middleware(dummy_app)
    status, headers, body = mw({"headers": {}})
    assert status == 401

def test_happy_path_under_limit():
    mw = create_rate_limit_middleware(dummy_app, max_requests=2, window_seconds=60)
    env = {"headers": {"Authorization": "Bearer key-A"}}
    
    status1, _, _ = mw(env)
    status2, _, _ = mw(env)
    assert status1 == 200
    assert status2 == 200

def test_rate_limit_exceeded_returns_429_and_retry_after():
    mw = create_rate_limit_middleware(dummy_app, max_requests=1, window_seconds=60)
    env = {"headers": {"X-API-Key": "key-A"}}
    
    status1, _, _ = mw(env)
    assert status1 == 200
    
    status2, headers, _ = mw(env)
    assert status2 == 429
    
    header_dict = dict(headers)
    assert "Retry-After" in header_dict
    assert int(header_dict["Retry-After"]) > 0

def test_per_key_isolation():
    mw = create_rate_limit_middleware(dummy_app, max_requests=1, window_seconds=60)
    
    env_a = {"headers": {"Authorization": "Bearer key-A"}}
    env_b = {"headers": {"Authorization": "Bearer key-B"}}
    
    # Exhaust key-A
    assert mw(env_a)[0] == 200
    assert mw(env_a)[0] == 429
    
    # Key-B should still be completely unaffected
    assert mw(env_b)[0] == 200

def test_sliding_window_expiration():
    limiter = SlidingWindowRateLimiter(max_requests=1, window_seconds=1)
    
    # Manual mock time check
    t0 = 1000.0
    allowed1, _ = limiter.check("key-A", now=t0)
    assert allowed1 is True
    
    # Immediate second request fails within window
    allowed2, _ = limiter.check("key-A", now=t0 + 0.5)
    assert allowed2 is False
    
    # Request after window slides passes again
    allowed3, _ = limiter.check("key-A", now=t0 + 1.1)
    assert allowed3 is True

def test_100_allowed_then_101st_rejected():
    mw = create_rate_limit_middleware(dummy_app, max_requests=100, window_seconds=60)
    env = {"headers": {"Authorization": "Bearer limit-key"}}
    for _ in range(100):
        status, _, _ = mw(env)
        assert status == 200
    
    status_101, headers, _ = mw(env)
    assert status_101 == 429
    header_dict = dict(headers)
    assert int(header_dict["Retry-After"]) > 0
