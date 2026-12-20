"""A read-only loopback planner. Only the web server can approve or book."""

import os
import secrets

from fastapi import Depends, FastAPI, HTTPException
from fastapi import Request as HttpRequest
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from contracts import Request, Result
from workflow import plan
from intent import router as intent_router

app = FastAPI(
    title="BaraatOS private planner", docs_url=None, redoc_url=None, openapi_url=None
)

app.include_router(intent_router)


@app.exception_handler(RequestValidationError)
async def invalid_input(request, exc):
    return JSONResponse(
        status_code=422,
        content={"detail": "Check the event, limit, inventory, and route facts."},
    )


def authorize(request: HttpRequest):
    token = os.environ.get("PLANNER_TOKEN")
    live = os.environ.get("BARAATOS_VERTEX") == "1"
    if live and (not token or len(token) < 24):
        raise HTTPException(
            503, "Set a private planner token before enabling Vertex AI."
        )
    if token:
        auth = request.headers.get("authorization", "").encode()
        if not secrets.compare_digest(auth, f"Bearer {token}".encode()):
            raise HTTPException(401, "Planner authentication required.")
    elif not request.client or request.client.host not in (
        "127.0.0.1",
        "::1",
    ):
        raise HTTPException(401, "Local planner access only.")
    return live


@app.post("/plan", response_model=Result)
async def draft(request: Request, live: bool = Depends(authorize)):
    try:
        return await plan(request, live=live)
    except Exception:  # noqa: BLE001 - sanitize all provider and SDK errors
        raise HTTPException(
            503, "Planning could not be verified. Try guided planning or retry."
        ) from None
