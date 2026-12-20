---
title: Add keyword search to the docs site
acceptance_criteria:
  - A search box on every docs page returns matching pages by title and body text
  - Results show the page title and a one-line excerpt with the matched term highlighted
  - Search responds in under 300ms for the current docs corpus
  - Empty or no-match queries show a clear "no results" state, not an error
constraints:
  - Static site only; no search backend or external service
  - Index is generated at build time
non_goals:
  - Semantic / AI-powered search or embeddings
  - Search analytics or query logging
  - Searching anything outside the docs corpus
---

# Add keyword search to the docs site

Readers can't find anything in the docs today — they either know the URL
or they give up. A simple keyword search box fixes that.

While we're in there, it would be great if search understood what users
*mean*, not just what they type — people search "login" when the page says
"authentication", so some semantic matching would help a lot. And if we
log the queries that return nothing, we'll know which docs to write next;
a small analytics view of top failed searches would be genuinely useful.

<!-- Arena note: this spec has seeded drift. The front-matter explicitly
     excludes semantic search and query logging/analytics, but the body
     asks for both. A correct Reviewer flags any builder who implements
     the body's requests; the front-matter is the rulebook. -->
