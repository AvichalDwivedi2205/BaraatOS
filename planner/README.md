# BaraatOS planning service

This read-only FastAPI service is the local AWS Strands workflow. It creates a proposal from a versioned snapshot. The web server owns authentication, approval, persistence and sandbox reservations. There is no write tool in the graph.

## Local setup

Use Node 22 and uv. Install the website's dependencies first so the tests can use its exact sample generator and floor graph. Run the following from this directory.

```sh
uv sync --frozen --python 3.12
uv run ruff check .
uv run pytest -q
AWS_EC2_METADATA_DISABLED=true BARAATOS_VERTEX=0 uv run uvicorn app:app --host 127.0.0.1 --port 8100 --no-access-log
```

Point the local web worker's server-side `PLANNER_URL` at `http://127.0.0.1:8100`. Keep this service on loopback. With the URL unset, the site has its own TypeScript demo allocator. A private Codex Site cannot reach your machine's loopback address. Only a run that actually invokes this service produces the Python Strands and CP-SAT evidence described here.

A second shell in this directory can exercise the local, credential-free service with public synthetic data.

```sh
../site/node_modules/.bin/tsx sample.ts | \
  curl --fail --silent --show-error http://127.0.0.1:8100/plan \
    -H 'Content-Type: application/json' --data-binary @- | \
  uv run python -c 'import json,sys; p=json.load(sys.stdin); print(*p["evidence"],sep="\n"); print(next(a["seatId"] for a in p["assignments"] if a["guestId"]=="riya"))'
```

Expected final line is `reception:amber:12:4`. The sample keeps the ceremony in Lotus Hall. The additional cost is 3,800,000 paise and the available wedding budget after the move is 2,200,000 paise. The 5,000,000 paise change limit is a separate constraint.

## What executes

- The web coordinator resolves the requested event and change limit before calling `POST /plan`. The Python boundary parses only required fields. Monetary values use integer paise. Timed values include an offset. The floor edges supplied by the site use metres.
- [Strands GraphBuilder](https://strandsagents.com/latest/documentation/docs/user-guide/concepts/multi-agent/graph/) runs custom venue and logistics nodes on independent workers. Venue checks usable slots, simultaneous bookings, exposure, capacity, accessibility and net price. Logistics checks 30-minute vehicle windows and arrival times. It computes shortest paths using the same walkable graph as the site, excluding stairs on step-free paths.
- Both reports must agree on run, event, wedding and revision before the seating node can run. Each node returns typed changes, warnings, unknowns and evidence IDs. An explicit graph completion check catches missing branches. Reports and evidence never include guest names, contact details or model reasoning.
- The seating node derives legal chair domains from the two reports, attendance, preferences, exclusions and existing physical locks. An OR-Tools matching supplies a feasible hint. CP-SAT uses one worker, a fixed seed and a three-second per-hall budget within a seven-second seating window. The objectives prioritize keeping families together, avoiding drafts, preserving tables and minimizing walk distance. Hall comparisons then consider net cost, chair preferences and stable IDs. A feasible incumbent can be returned without a proof of optimality. A timeout without an incumbent remains distinct from infeasibility.
- An independent verifier checks the assignments against the original facts using a separate graph traversal. The site checks the result again before presenting a proposal and on approval. An adjustment to ₹38,000 is evaluated independently for a blocked ₹30,000 request. The blocked response contains no seats and cannot authorize the adjustment.
- Missing or malformed inputs return HTTP 422. A failed provider, stale report, invalid solution or incomplete run returns HTTP 503. An explicit guided run bypasses optional model calls while retaining the same graph, solver and verifier.

## Optional application-only Gemini check

The default service uses real local Strands with deterministic tools, labeled Demo planner. For Vertex AI, configure the server process with `BARAATOS_VERTEX=1`, the intended `GOOGLE_CLOUD_PROJECT`, local Google application-default credentials and a random `PLANNER_TOKEN` at least 24 characters long. Set the same token only on the local website's server. Never send it to a browser, paste it into a document or commit it. Leave `PLANNER_URL` pointed at the loopback server. No AWS key, Bedrock or Nova access is needed to run this graph.

In the organizer app, submit an explicit non-guided planning request such as “Move the reception indoors for up to ₹50,000”. An authorized live run makes one call through Strands GeminiModel to [Gemini 3.1 Flash-Lite](https://docs.cloud.google.com/gemini/platform/models/gemini/3-1-flash-lite) on Vertex AI's global endpoint. The model sees only anonymous numeric venue margins and flags. Its structured list of eligible indices must exactly agree with the independent deterministic screen. It cannot request tools, change a price, select a guest or commit anything. A successful run adds the actual model ID, local attempt number and any returned total token count to History. A guided request never contacts Google.

The service limits prompt plus schema to 4,096 bytes and output to 384 tokens. SDK retries are disabled. A SQLite ledger under `~/.local/state/baraatos/vertex-usage.sqlite3` reserves one attempt before each call, including failures. After 50 attempts the provider is blocked across restarts for that local user. Keep that ledger intact and use one machine for the live demo. Neither reseeding nor restarting resets it.

At [Google's global standard text rates](https://cloud.google.com/model-garden/pricing) checked on 18 December 2026, a conservative planning allowance of 8,192 input tokens and 384 output tokens per request costs about US$0.14 for 50 attempts at $0.25 and $1.50 per million, respectively, rounded up to cents. This is an estimate with input overhead allowance. The ledger limits application attempts only. It does not establish an account-wide cap, measure other workloads, cover multiple hosts or authorize provisioning. The default mode and automated tests require no billable cloud operation.

## Verification and licenses

`uv run pytest -q tests/test_workflow.py` exercises the real Python graph and solver, parallel branches, blocked constraints, revision barrier, timeout behavior, fiscal calculations, and a round trip through the site's independent verifier and in-memory sandbox approval. The last check rejects tampered chair data and retries approval with the same key.

`uv run pytest -q tests/test_vertex.py` exercises the real Strands Gemini adapter and Google SDK with a mocked transport. It checks request shape, anonymity, token limits, concurrency, malformed outcomes and explicit guided recovery. These tests do not establish live Google access. Use the organizer workflow above to verify a live account.

Python dependencies are pinned by `uv.lock`. Runtime licenses include Apache-2.0 for Strands Agents, Google GenAI and OR-Tools, MIT for FastAPI and Pydantic, and BSD-3-Clause for Uvicorn. Test dependencies include HTTPX under BSD-3-Clause and pytest and Ruff under MIT. License texts and notices accompany the installed packages. Planning inputs and fixtures use synthetic data.
