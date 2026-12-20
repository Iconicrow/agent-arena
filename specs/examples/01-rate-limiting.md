---
title: Rate-limit the public API
acceptance_criteria:
  - Each API key may make at most 100 requests per rolling minute
  - Requests beyond the limit receive HTTP 429 with a Retry-After header
  - Limits are enforced per API key, so one noisy key never blocks another
  - Requests without an API key receive HTTP 401, unchanged from today
constraints:
  - No new infrastructure or external services
  - p95 added latency under 5ms per request
  - Existing API response shapes must not change
non_goals:
  - Billing, quota tiers or paid plans
  - IP-based rate limiting
  - Admin UI for viewing or resetting limits
---

# Rate-limit the public API

Protect the public API from a single noisy key without punishing everyone
else. Today one misbehaving client can saturate the service for all
customers; after this change, that client throttles itself.

Tests must prove per-key isolation, not just the happy path: key A hitting
its limit must not affect key B, and the `Retry-After` value must be a
positive number of seconds a client can actually wait.
