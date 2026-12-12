import os
import random
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
os.environ["QROUTE_OSRM"] = "0"  # tests never hit the public OSRM server; see test_osrm.py for stubs

from fastapi.testclient import TestClient  # noqa: E402

import optimizer as opt  # noqa: E402
from main import app  # noqa: E402

client = TestClient(app)


def test_health():
    r = client.get("/api/health")
    assert r.status_code == 200 and r.json()["status"] == "ok"


def test_presets_shape():
    data = client.get("/api/presets").json()
    assert data["depot"]["id"] == "depot"
    assert len(data["stops"]) == 10
    assert data["manual_order"] == [f"s{i}" for i in range(1, 11)]


def test_optimize_default_beats_baselines():
    r = client.post("/api/optimize", json={})
    assert r.status_code == 200
    data = r.json()
    routes = data["routes"]
    q, g, m = routes["quantum"], routes["greedy"], routes["manual"]
    for route in (q, g, m):
        assert route["order"][0] == "depot" and route["order"][-1] == "depot"
        assert sorted(route["order"][1:-1]) == sorted(s["id"] for s in opt.PRESET_STOPS)
        assert len(route["coords"]) == len(route["order"])
        assert len(route["legs"]) == len(route["order"]) - 1
    assert data["road_data"]["distance_source"] == "haversine"
    assert data["road_data"]["geometry_source"] == "straight"
    assert len(q["leg_geometry"]) == len(q["legs"])
    assert data["optimized_geometry"][0] == q["coords"][0]
    assert data["manual_geometry"][-1] == m["coords"][-1]
    assert q["cost"] <= g["cost"] + 1e-6
    assert q["cost"] <= m["cost"] + 1e-6
    assert data["savings"]["vs_manual"]["distance_km"] > 0
    conv = data["convergence"]
    assert conv[0]["iter"] == 0 and conv[-1]["iter"] == data["params"]["mc_steps"]
    assert all(conv[i]["best"] >= conv[i + 1]["best"] - 1e-6 for i in range(len(conv) - 1))


def test_sqa_matches_ortools_on_preset():
    data = client.post("/api/optimize", json={"params": {"mc_steps": 300}}).json()
    assert data["ortools"]["available"]
    assert data["ortools"]["gap_pct"] <= 0.5


def test_custom_stops_and_manual_order():
    rng = random.Random(7)
    stops = [
        {"id": f"c{i}", "name": f"Custom {i}", "lat": 12.90 + rng.random() * 0.05, "lng": 77.48 + rng.random() * 0.1}
        for i in range(14)
    ]
    manual = [s["id"] for s in reversed(stops)]
    r = client.post(
        "/api/optimize",
        json={"stops": stops, "manual_order": manual, "peak_traffic": False,
              "params": {"mc_steps": 150, "traffic_weight": 0}},
    )
    assert r.status_code == 200
    data = r.json()
    assert data["routes"]["manual"]["order"][1:-1] == manual
    assert data["routes"]["quantum"]["cost"] <= data["routes"]["manual"]["cost"]


def test_peak_mode_increases_travel_time():
    off = client.post("/api/optimize", json={"peak_traffic": False}).json()
    on = client.post("/api/optimize", json={"peak_traffic": True}).json()
    assert on["routes"]["manual"]["time_min"] > off["routes"]["manual"]["time_min"]


def test_validation_errors():
    assert client.post("/api/optimize", json={"stops": [opt.PRESET_STOPS[0]]}).status_code == 422
    dup = [opt.PRESET_STOPS[0], opt.PRESET_STOPS[0]]
    assert client.post("/api/optimize", json={"stops": dup}).status_code == 422
    assert client.post("/api/optimize", json={"params": {"mc_steps": 1}}).status_code == 422
