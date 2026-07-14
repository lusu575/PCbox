from __future__ import annotations

import ipaddress
from collections.abc import Mapping

from starlette.requests import Request


_TRUSTED_NETWORKS = tuple(
    ipaddress.ip_network(value)
    for value in (
        "127.0.0.0/8",
        "10.0.0.0/8",
        "172.16.0.0/12",
        "192.168.0.0/16",
        "::1/128",
        "fc00::/7",
        "fe80::/10",
    )
)

_PROXY_HEADERS = (
    "cf-connecting-ip",
    "cf-ray",
    "cf-visitor",
    "forwarded",
    "x-forwarded-for",
    "x-forwarded-host",
    "x-real-ip",
)


def _is_trusted_address(value: str | None) -> bool:
    if not value:
        return False
    try:
        address = ipaddress.ip_address(value.split("%", 1)[0])
    except ValueError:
        return False
    return any(address in network for network in _TRUSTED_NETWORKS)


def _host_name(value: str | None) -> str:
    host = (value or "").strip().lower()
    if host.startswith("["):
        closing = host.find("]")
        return host[1:closing] if closing > 0 else ""
    if host.count(":") == 1:
        return host.rsplit(":", 1)[0]
    return host


def is_direct_lan_request(request: Request) -> bool:
    """Return true only for a direct loopback/RFC1918 request, never a proxy hop."""

    headers: Mapping[str, str] = request.headers
    if any(headers.get(name) for name in _PROXY_HEADERS):
        return False
    client_host = request.client.host if request.client is not None else None
    request_host = _host_name(headers.get("host"))
    return _is_trusted_address(client_host) and (
        request_host == "localhost" or _is_trusted_address(request_host)
    )
