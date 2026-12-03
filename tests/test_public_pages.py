from fastapi.testclient import TestClient

from app.main import create_app
from app.settings import Settings


def test_showcase_auth_and_privacy_pages(tmp_path):
    origin = "https://example.test"
    settings = Settings(
        str(tmp_path / "public.sqlite3"), origin, accounts_enabled=True,
        privacy_operator="Тест <оператор>", privacy_contact="privacy@example.test",
    )
    with TestClient(create_app(settings), base_url=origin) as client:
        start = client.get("/start")
        assert start.status_code == 200
        assert "set-cookie" not in start.headers
        for link in ("/s/coffee", "/demo", "/account", "/privacy"):
            assert f'href="{link}"' in start.text
        assert client.get("/demo").status_code == 200
        assert client.get("/account").status_code == 200
        policy = client.get("/privacy")
        assert "Тест &lt;оператор&gt;" in policy.text
        assert "privacy@example.test" in policy.text
        assert "Сессия витрины" in policy.text
        assert "offline-toggle" in policy.text
        assert "set-cookie" not in policy.headers


def test_offline_assets_and_frame_policy(tmp_path):
    origin = "https://example.test"
    with TestClient(create_app(Settings(str(tmp_path / "public.sqlite3"), origin)), base_url=origin) as client:
        worker = client.get("/navigation-worker.js")
        assert worker.status_code == 200
        assert worker.headers["content-type"].startswith("text/javascript")
        assert worker.headers["cache-control"] == "no-store"
        assert "credentials: \"omit\"" in worker.text

        game = client.get("/static/offline.html")
        assert game.status_code == 200
        assert "frame-ancestors 'self'" in game.headers["content-security-policy"]
        storefront = client.get("/s/coffee")
        assert '<a class="brand" href="/s/coffee">' in storefront.text
        assert 'id="order-receipt" class="receipt" tabindex="-1"' in storefront.text
        assert storefront.text.index('src="/static/site.js"') < storefront.text.index('src="/static/order.js"')
        for route in ("/s/coffee", "/merchant/login", "/privacy"):
            assert "frame-ancestors 'none'" in client.get(route).headers["content-security-policy"]


def test_private_profile_requires_authorization_before_offline_or_demo_access(tmp_path):
    origin = "https://work.example.test"
    settings = Settings(
        str(tmp_path / "private.sqlite3"), origin, access="private",
        oidc_issuer="https://id.example.test", oidc_jwks="https://id.example.test/jwks",
        oidc_client_id="client", oidc_email_domain="example.test",
    )
    with TestClient(create_app(settings), base_url=origin) as client:
        for route in ("/start", "/demo", "/privacy", "/navigation-worker.js", "/static/offline.html"):
            assert client.get(route).status_code == 401
