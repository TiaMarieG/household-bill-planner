from typing import Annotated

from fastapi import Depends, FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import Settings, get_settings
from app.errors import Invalid, NotFound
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

    @app.exception_handler(NotFound)
    async def not_found(_: Request, error: NotFound) -> JSONResponse:
        """Answer 404 for any record a service couldn't find."""
        return JSONResponse({"detail": str(error)}, status_code=status.HTTP_404_NOT_FOUND)

    @app.exception_handler(Invalid)
    async def invalid(_: Request, error: Invalid) -> JSONResponse:
        """Answer 422 with the reason for any change a service refused."""
        return JSONResponse({"detail": str(error)}, status_code=status.HTTP_422_UNPROCESSABLE_CONTENT)

    app.include_router(auth.router)
    for private in (bills.router, debts.router, earners.router, household.router, savings.router, summary.router):
        app.include_router(private, dependencies=[Depends(require_user)])
    return app


app = create_app()
