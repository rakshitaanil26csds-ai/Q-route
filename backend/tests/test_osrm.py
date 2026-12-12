"""OSRM integration tests with a stubbed HTTP layer (no network)."""

import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

import optimizer as opt  # noqa: E402
import osrm  # noqa: E402


def _fake_server(calls: list):
    """Builds a stub for osrm._get_json that fabricates a consistent road network."""

    def fake(url: str):
        calls.append(url)
        coords = url.split("/driving/")[1].split("?")[0].split(";")
        pts = [tuple(map(float, c.split(","))) for c in coords]  # (lng, lat)
        if "/table/" in url:
            n = len(pts)
            dist = [[0.0] * n for _ in range(n)]
            dur = [[0.0] * n for _ in range(n)]
            for i in range(n):
                for j in range(n):
                    if i != j:
                        km = opt.haversine_km(pts[i][1], pts[i][0], pts[j][1], pts[j][0]) * 1.3
                        one_way = 1.1 if i < j else 1.0  # asymmetric, like real one-ways
                        dist[i][j] = km * 1000 * one_way
                        dur[i][j] = km / 40 * 3600 * one_way
            return {"code": "Ok", "distances": dist, "durations": dur}
        legs = []
        for a, b in zip(pts, pts[1:]):
            mid = ((a[0] + b[0]) / 2 + 0.001, (a[1] + b[1]) / 2)
            legs.append({"steps": [{"geometry": {"coordinates": [list(a), list(mid)]}},
                                   {"geometry": {"coordinates": [list(mid), list(b)]}}]})
        return {"code": "Ok", "routes": [{"legs": legs}]}

    return fake


@pytest.fixture
def osrm_stub(monkeypatch):
    calls: list = []
    monkeypatch.setenv("QROUTE_OSRM", "1")
    monkeypatch.setattr(osrm, "_get_json", _fake_server(calls))
    osrm.clear_cache()
    yield calls
    osrm.clear_cache()


def test_osrm_matrix_and_geometry(osrm_stub):
    r = opt.optimize(opt.DEPOT, opt.PRESET_STOPS, None, True, {"mc_steps": 100})
    rd = r["road_data"]
    assert rd["distance_source"] == "osrm" and rd["geometry_source"] == "osrm"
    q = r["routes"]["quantum"]
    assert len(q["leg_geometry"]) == len(q["legs"])
    assert all(len(leg) == 3 for leg in q["leg_geometry"])  # start, road mid-point, end
    # flattened polyline: shared endpoints are not duplicated
    assert len(r["optimized_geometry"]) == 2 * len(q["legs"]) + 1
    assert r["optimized_geometry"][0] == pytest.approx(q["coords"][0])
    # asymmetric OSRM matrix is symmetrised: leg km = mean of both directions
    leg = q["legs"][0]
    a, b = q["coords"][0], q["coords"][1]
    km = opt.haversine_km(a[0], a[1], b[0], b[1]) * 1.3
    assert leg["distance_km"] == pytest.approx(km * 1.05, rel=1e-3)


def test_osrm_responses_are_cached(osrm_stub):
    opt.optimize(opt.DEPOT, opt.PRESET_STOPS, None, True, {"mc_steps": 60})
    n_first = len(osrm_stub)
    assert n_first == 3  # 1 table + 2 routes
    r = opt.optimize(opt.DEPOT, opt.PRESET_STOPS, None, True, {"mc_steps": 80, "gamma0": 6})
    assert len(osrm_stub) == n_first
    assert r["road_data"]["matrix_ms"] < 50 and r["road_data"]["geometry_ms"] < 50


def test_reordered_tour_reuses_leg_cache(osrm_stub):
    p0 = (opt.DEPOT["lat"], opt.DEPOT["lng"])
    p1, p2 = [(s["lat"], s["lng"]) for s in opt.PRESET_STOPS[:2]]
    osrm.route([p0, p1, p2, p0])  # legs 0->1, 1->2, 2->0
    before = len(osrm_stub)
    legs = osrm.route([p1, p2, p0, p1])  # never requested, but every leg is known
    assert legs is not None and len(legs) == 3
    assert len(osrm_stub) == before
    osrm.route([p0, p2, p1, p0])  # needs new legs -> one network call
    assert len(osrm_stub) == before + 1


def test_falls_back_to_haversine_when_osrm_fails(monkeypatch):
    monkeypatch.setenv("QROUTE_OSRM", "1")
    monkeypatch.setattr(osrm, "_get_json", lambda url: None)
    osrm.clear_cache()
    r = opt.optimize(opt.DEPOT, opt.PRESET_STOPS, None, True, {"mc_steps": 60})
    assert r["road_data"]["distance_source"] == "haversine"
    assert r["road_data"]["geometry_source"] == "straight"
    assert len(r["optimized_geometry"]) == len(r["routes"]["quantum"]["coords"])
