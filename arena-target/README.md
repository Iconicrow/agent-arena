# arena-target — sandbox the agents build in

A real Agent Arena match writes only inside this directory
(`rate_limit.py` + `test_rate_limit.py`, enforced by an allowlist in
`arena_agent/graph.py`) and opens a pull request from its branch.
Nothing here is hand-written implementation: if these files exist on a
branch, an agent run produced them and a human has not merged them yet.
