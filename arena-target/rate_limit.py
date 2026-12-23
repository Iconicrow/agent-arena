import time
from collections import defaultdict, deque
from typing import Callable, Tuple, Dict, Any, Optional

class SlidingWindowRateLimiter:
    def __init__(self, max_requests: int = 100, window_seconds: int = 60):
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self.windows: Dict[str, deque] = defaultdict(deque)

    def check(self, key: str, now: Optional[float] = None) -> Tuple[bool, int]:
        """Returns (is_allowed, retry_after_seconds)"""
        if now is None:
            now = time.time()
            
        q = self.windows[key]
        cutoff = now - self.window_seconds

        # Prune expired timestamps
        while q and q[0] <= cutoff:
            q.popleft()

        if len(q) >= self.max_requests:
            # Retry-After is the time until the oldest request falls out of the window
            retry_after = int(q[0] - cutoff) + 1
            return False, max(1, retry_after)

        q.append(now)
        return True, 0

def create_rate_limit_middleware(
    app: Callable[[Dict[str, Any]], Tuple[int, list, bytes]],
    max_requests: int = 100,
    window_seconds: int = 60
) -> Callable[[Dict[str, Any]], Tuple[int, list, bytes]]:
    limiter = SlidingWindowRateLimiter(max_requests, window_seconds)

    def middleware(environ: Dict[str, Any]) -> Tuple[int, list, bytes]:
        # Extract API key from headers (standard Authorization: Bearer <key> or X-API-Key)
        headers = environ.get("headers", {})
        auth = headers.get("Authorization", "")
        
        api_key = None
        if auth.startswith("Bearer "):
            api_key = auth[7:].strip()
        elif "X-API-Key" in headers:
            api_key = headers["X-API-Key"].strip()

        if not api_key:
            return 401, [("Content-Type", "text/plain")], b"Unauthorized: Missing API Key"

        allowed, retry_after = limiter.check(api_key)
        if not allowed:
            return 429, [
                ("Content-Type", "text/plain"),
                ("Retry-After", str(retry_after))
            ], b"Too Many Requests"

        return app(environ)

    return middleware
