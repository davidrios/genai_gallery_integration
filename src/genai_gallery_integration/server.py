import json
import os
from aiohttp import web
from server import PromptServer

_SERVERS_FILE = os.path.join(os.path.dirname(__file__), "servers.json")
_DEFAULT_SERVERS = [{"name": "Local", "host": "http://localhost:5775", "api_key": ""}]


def load_servers() -> list[dict]:
    try:
        with open(_SERVERS_FILE) as f:
            data = json.load(f)
            return data if data else _DEFAULT_SERVERS
    except (FileNotFoundError, json.JSONDecodeError):
        return _DEFAULT_SERVERS


def save_servers(servers: list[dict]) -> None:
    with open(_SERVERS_FILE, "w") as f:
        json.dump(servers, f, indent=2)


def get_server(name: str) -> dict:
    """Resolve a server name to its full config dict."""
    for s in load_servers():
        if s.get("name") == name:
            return s
    # Fallback: treat the name as a raw host URL with no key
    return {"name": name, "host": name, "api_key": ""}


routes = PromptServer.instance.routes


@routes.get("/genai_gallery/servers")
async def api_get_servers(request):
    return web.json_response(load_servers())


@routes.post("/genai_gallery/servers")
async def api_post_servers(request):
    data = await request.json()
    if not isinstance(data, list):
        return web.json_response({"error": "Expected a list"}, status=400)
    for item in data:
        if not isinstance(item, dict) or "name" not in item or "host" not in item:
            return web.json_response({"error": "Each server must have 'name' and 'host'"}, status=400)
    save_servers(data)
    return web.json_response({"ok": True})
