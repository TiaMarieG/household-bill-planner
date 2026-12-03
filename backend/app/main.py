from typing import Annotated

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import Settings, get_settings
from app.routers import auth, bills, debts, earners, household, savings, summary
from app.security import require_user


def create_app() -> FastAPI:
    """Build the FastAPI application with middleware and routes attached."""
    settings = get_settings()
    app = FastAPI(title="Household Bill Planner", version="0.1.0")

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.get("/api/health")
    def health(current: Annotated[Settings, Depends(get_settings)]) -> dict[str, str | bool]:
        """Report that the API is running, which environment it is, and whether it is the public demo."""
        return {"status": "ok", "env": current.app_env, "demo": current.demo_mode}

    app.include_router(auth.router)
    for private in (bills.router, debts.router, earners.router, household.router, savings.router, summary.router):
        app.include_router(private, dependencies=[Depends(require_user)])
    return app


app = create_app()
