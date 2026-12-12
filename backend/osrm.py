"""
Thin, cached client for the public OSRM demo server (router.project-osrm.org).

* table()  -> pairwise road distance (m) and duration (s) matrices
* route()  -> turn-by-turn road geometry for an ordered list of stops, split per leg

Every call is memoised in-process (LRU), so re-solving with different slider values
never re-hits the network. Any failure (offline, timeout, rate-limit, bad response)
returns None and the caller falls back to Haversine / straight lines.

Set QROUTE_OSRM=0 to disable network access entirely (used by the test-suite).
Set QROUTE_OSRM_URL to point at a self-hosted OSRM instance.
"""

from __future__ import annotations

import json
import os
import threading
import urllib.error
import urllib.request
from collections import OrderedDict

BASE_URL = os.environ.get("QROUTE_OSRM_URL", "https://router.project-osrm.org").rstrip("/")
TIMEOUT_S = float(os.environ.get("QROUTE_OSRM_TIMEOUT", "6"))
USER_AGENT = "q-route-demo/1.0"
MAX_TABLE_POINTS = 100  # public server limit

LatLng = tuple[float, float]


def enabled() -> bool:
    return os.environ.get("QROUTE_OSRM", "1").lower() not in ("0", "false", "no", "off")


class _LRU:
    def __init__(self, size: int) -> None:
        self.size = size
        self.data: OrderedDict = OrderedDict()
        self.lock = threading.Lock()

    def get(self, key):
        with self.lock:
            if key in self.data:
                self.data.move_to_end(key)
                return self.data[key]
        return None

    def put(self, key, value) -> None:
        with self.lock:
            self.data[key] = value
            self.data.move_to_end(key)
            while len(self.data) > self.size:
                self.data.popitem(last=False)


_table_cache = _LRU(128)
_route_cache = _LRU(512)
_leg_cache = _LRU(4096)  # directed (from, to) -> polyline; lets new tours reuse known legs


def _key(points: list[LatLng]) -> tuple:
    return tuple((round(lat, 5), round(lng, 5)) for lat, lng in points)


def _coord_str(points: list[LatLng]) -> str:
    return ";".join(f"{lng:.6f},{lat:.6f}" for lat, lng in points)  # OSRM wants lon,lat


def _get_json(url: str) -> dict | None:
    req = urllib.request.Request(url, headers={"User-Agent": USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT_S) as resp:
            data = json.loads(resp.read().decode("utf-8"))
    except (urllib.error.URLError, TimeoutError, OSError, ValueError):
        return None
    if not isinstance(data, dict) or data.get("code") != "Ok":
        return None
    return data


def table(points: list[LatLng]) -> tuple[list[list[float]], list[list[float]]] | None:
    """Returns (distance_m, duration_s) n x n matrices, or None on failure."""
    if not enabled() or len(points) < 2 or len(points) > MAX_TABLE_POINTS:
        return None
    key = _key(points)
    cached = _table_cache.get(key)
    if cached is not None:
        return cached
    url = f"{BASE_URL}/table/v1/driving/{_coord_str(points)}?annotations=distance,duration"
    data = _get_json(url)
    if not data:
        return None
    dist, dur = data.get("distances"), data.get("durations")
    n = len(points)
    if (
        not dist
        or not dur
        or len(dist) != n
        or any(len(r) != n for r in dist)
        or any(v is None for r in dist for v in r)
        or any(v is None for r in dur for v in r)
    ):
        return None
    result = ([list(map(float, r)) for r in dist], [list(map(float, r)) for r in dur])
    _table_cache.put(key, result)
    return result


def route(points: list[LatLng]) -> list[list[list[float]]] | None:
    """
    Road geometry for visiting `points` in order. Returns one polyline per leg
    (list of [lat, lng]); leg k runs from points[k] to points[k+1]. None on failure.
    """
    if not enabled() or len(points) < 2:
        return None
    key = _key(points)
    cached = _route_cache.get(key)
    if cached is not None:
        return cached
    # A re-ordered tour often consists only of legs we have already fetched.
    known = [_leg_cache.get((key[k], key[k + 1])) for k in range(len(key) - 1)]
    if all(leg is not None for leg in known):
        _route_cache.put(key, known)
        return known  # type: ignore[return-value]
    url = (
        f"{BASE_URL}/route/v1/driving/{_coord_str(points)}"
        "?overview=full&geometries=geojson&steps=true&continue_straight=false"
    )
    data = _get_json(url)
    if not data or not data.get("routes"):
        return None
    legs = data["routes"][0].get("legs") or []
    if len(legs) != len(points) - 1:
        return None
    out: list[list[list[float]]] = []
    for k, leg in enumerate(legs):
        pts: list[list[float]] = []
        for step in leg.get("steps", []):
            for lng, lat in step.get("geometry", {}).get("coordinates", []):
                p = [round(lat, 6), round(lng, 6)]
                if not pts or pts[-1] != p:
                    pts.append(p)
        if len(pts) < 2:  # two stops snapped to the same road point
            pts = [[points[k][0], points[k][1]], [points[k + 1][0], points[k + 1][1]]]
        out.append(pts)
        _leg_cache.put((key[k], key[k + 1]), pts)
    _route_cache.put(key, out)
    return out


def clear_cache() -> None:
    _table_cache.data.clear()
    _route_cache.data.clear()
    _leg_cache.data.clear()
