"""Top-level package for genai_gallery_integration."""

__all__ = [
    "NODE_CLASS_MAPPINGS",
    "NODE_DISPLAY_NAME_MAPPINGS",
    "WEB_DIRECTORY",
]

__author__ = """David Rios"""
__email__ = "david.rios.gomes@gmail.com"
__version__ = "0.0.1"

from .src.genai_gallery_integration import server as _genai_server  # registers API routes
from .src.genai_gallery_integration.nodes import NODE_CLASS_MAPPINGS
from .src.genai_gallery_integration.nodes import NODE_DISPLAY_NAME_MAPPINGS

WEB_DIRECTORY = "./web"
