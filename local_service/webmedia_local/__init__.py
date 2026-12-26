"""A small HTTP service that runs an image model installed on this computer for the WebMedia app."""

__version__ = "0.2.0"

#: The name the app checks for in /v1/health, so another program on the port is not mistaken for this one.
SERVICE = "webmedia-local"
