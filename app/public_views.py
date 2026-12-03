from pathlib import Path

from fastapi import APIRouter, Request
from fastapi.responses import FileResponse

STATIC = Path(__file__).resolve().parent / "static"


def public_routes(settings, templates, catalog, merchants, store):
    router = APIRouter(include_in_schema=False)

    if settings.access == "local":
        @router.get("/start")
        def start(request: Request):
            return templates.TemplateResponse(
                request, "start.html", {"shop": catalog.merchant_id, "mode": settings.mode},
            )

        @router.get("/demo")
        def demo(request: Request):
            with store.read() as db:
                cleaning = merchants.catalog(db, "cleaning") or merchants.catalog(db, "demo-cleaning")
            return templates.TemplateResponse(
                request, "demo.html", {"shop": catalog.merchant_id, "cleaning": cleaning, "mode": settings.mode},
            )

        @router.get("/navigation-worker.js")
        def navigation_worker():
            return FileResponse(STATIC / "navigation-worker.js", media_type="text/javascript")

    @router.get("/privacy")
    def privacy(request: Request):
        return templates.TemplateResponse(request, "privacy.html", {
            "mode": settings.mode,
            "operator": settings.privacy_operator,
            "contact": settings.privacy_contact,
            "account_enabled": settings.accounts_enabled,
            "model_oauth": settings.openrouter_oauth,
            "receipt_email": settings.mail_ready,
        })

    return router
