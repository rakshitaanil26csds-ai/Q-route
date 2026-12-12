"""
Quantum-inspired traffic-aware route optimizer.

Core pieces
-----------
1. Traffic-aware cost model   : real road distance/duration from the OSRM Table API (cached;
                                Haversine x road circuity as offline fallback) x peak-hour
                                congestion multipliers from known Bengaluru choke points.
2. Manual route               : the driver's own sequence (baseline).
3. Greedy nearest neighbour   : classic constructive heuristic (baseline).
4. Simulated Quantum Annealing: Path-Integral Monte Carlo (Suzuki-Trotter) metaheuristic
                                with 2-opt / Or-opt (3-opt segment) moves and a decaying
                                transverse field, followed by Google OR-Tools validation.
5. Road geometry              : OSRM Route API turn-by-turn polylines for the manual and the
                                optimised sequence (straight legs if OSRM is unreachable).

All solvers optimise the *traffic-weighted* cost matrix, so they are compared on equal terms.
"""

from __future__ import annotations

import math
import random
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass, field

import numpy as np

import osrm

try:  # OR-Tools is a hard requirement in requirements.txt, but keep the API alive without it.
    from ortools.constraint_solver import pywrapcp, routing_enums_pb2

    ORTOOLS_AVAILABLE = True
except Exception:  # pragma: no cover
    ORTOOLS_AVAILABLE = False


# --------------------------------------------------------------------------------------
# Bengaluru preset dataset
# --------------------------------------------------------------------------------------

DEPOT = {"id": "depot", "name": "Depot - RNSIT, Channasandra", "lat": 12.9021, "lng": 77.5187}

# Numbered in the order the driver habitually runs them (the "manual" sequence).
# It is a plausible "by familiarity" order that crosses the city twice (Jayanagar -> Kengeri,
# Hosakerehalli -> JP Nagar), which is exactly what the optimizer should fix.
PRESET_STOPS = [
    {"id": "s1", "name": "Uttarahalli", "lat": 12.9050, "lng": 77.5440},
    {"id": "s2", "name": "Banashankari 2nd Stage", "lat": 12.9255, "lng": 77.5468},
    {"id": "s3", "name": "Jayanagar 4th Block", "lat": 12.9250, "lng": 77.5838},
    {"id": "s4", "name": "Kengeri Satellite Town", "lat": 12.9135, "lng": 77.4870},
    {"id": "s5", "name": "RR Nagar (Rajarajeshwari Nagar)", "lat": 12.9274, "lng": 77.5155},
    {"id": "s6", "name": "Nayandahalli (Mysore Rd)", "lat": 12.9442, "lng": 77.5249},
    {"id": "s7", "name": "Hosakerehalli", "lat": 12.9330, "lng": 77.5430},
    {"id": "s8", "name": "JP Nagar 6th Phase", "lat": 12.9063, "lng": 77.5857},
    {"id": "s9", "name": "Padmanabhanagar", "lat": 12.9165, "lng": 77.5590},
    {"id": "s10", "name": "Chikkalasandra", "lat": 12.9126, "lng": 77.5530},
]

# Recurring peak-hour choke points (lat, lng, intensity, radius_km).
HOTSPOTS = [
    {"name": "Banashankari TTMC Junction", "lat": 12.9183, "lng": 77.5738, "intensity": 1.0, "radius_km": 1.3},
    {"name": "Kathriguppe ORR / Hosakerehalli", "lat": 12.9300, "lng": 77.5450, "intensity": 0.8, "radius_km": 1.1},
    {"name": "Nayandahalli Junction (Mysore Rd)", "lat": 12.9460, "lng": 77.5260, "intensity": 1.0, "radius_km": 1.2},
    {"name": "South End Circle, Jayanagar", "lat": 12.9370, "lng": 77.5800, "intensity": 0.7, "radius_km": 1.0},
    {"name": "Kengeri TTMC (Mysore Rd)", "lat": 12.9140, "lng": 77.4840, "intensity": 0.6, "radius_km": 1.0},
    {"name": "Kanakapura Rd / JP Nagar", "lat": 12.9060, "lng": 77.5730, "intensity": 0.8, "radius_km": 1.2},
    {"name": "Uttarahalli Main Rd", "lat": 12.9080, "lng": 77.5390, "intensity": 0.5, "radius_km": 0.9},
    {"name": "Basavanagudi (Bull Temple Rd circles)", "lat": 12.9425, "lng": 77.5700, "intensity": 0.8, "radius_km": 1.0},
    {"name": "Central Silk Board Junction", "lat": 12.9177, "lng": 77.6238, "intensity": 1.0, "radius_km": 1.6},
]

# Physical model constants
ROAD_CIRCUITY = 1.35          # Haversine fallback: road distance / great-circle distance
FREE_FLOW_KMPH = 30.0         # Haversine fallback: LCV average city speed with no congestion
OSRM_LCV_CALIBRATION = 1.6    # OSRM car profile assumes posted speeds (~45-50 km/h here);
                              # a loaded delivery van in Bengaluru averages ~60% of that.
BASE_URBAN_CONGESTION = 0.12  # always-on friction (signals, crossings)
PEAK_SEVERITY = 1.6           # how much a hotspot slows traffic at peak hour
VAN_KMPL = 11.0               # light commercial diesel van, free-flow economy
IDLE_FUEL_FACTOR = 0.55       # extra fuel per unit of congestion (stop-go driving)
CO2_KG_PER_L = 2.68           # diesel combustion emission factor

DEFAULT_PARAMS = {
    "mc_steps": 400,
    "gamma0": 3.0,
    "traffic_weight": 1.0,
    "trotter_slices": 12,
    "temperature": 0.02,
    "seed": 42,
    "ortools_time_ms": 200,
}


# --------------------------------------------------------------------------------------
# Cost model
# --------------------------------------------------------------------------------------

def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    r = 6371.0088
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lng2 - lng1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return 2 * r * math.asin(math.sqrt(a))


def _hotspot_score(lat1: float, lng1: float, lat2: float, lng2: float, samples: int = 7) -> float:
    """Average Gaussian hotspot exposure along the straight segment."""
    total = 0.0
    for s in range(samples):
        t = s / (samples - 1)
        la, ln = lat1 + t * (lat2 - lat1), lng1 + t * (lng2 - lng1)
        for h in HOTSPOTS:
            d = haversine_km(la, ln, h["lat"], h["lng"])
            total += h["intensity"] * math.exp(-(d * d) / (2 * h["radius_km"] ** 2))
    return total / samples


@dataclass
class CostModel:
    nodes: list[dict]
    peak: bool
    traffic_weight: float
    use_osrm: bool = True
    source: str = field(init=False)             # "osrm" | "haversine"
    osrm_ms: float = field(init=False)
    dist: np.ndarray = field(init=False)        # road km
    congestion: np.ndarray = field(init=False)  # real-world slowdown factor (>= 1)
    time_min: np.ndarray = field(init=False)    # real travel minutes
    cost: np.ndarray = field(init=False)        # objective (traffic-weighted minutes)

    def __post_init__(self) -> None:
        n = len(self.nodes)
        self.dist = np.zeros((n, n))
        self.congestion = np.ones((n, n))
        free_min = np.zeros((n, n))

        t0 = time.perf_counter()
        road = osrm.table([(p["lat"], p["lng"]) for p in self.nodes]) if self.use_osrm else None
        self.osrm_ms = (time.perf_counter() - t0) * 1000
        self.source = "osrm" if road else "haversine"
        if road:
            # OSRM is directional (one-ways); the SQA/2-opt moves assume a symmetric
            # instance, so each pair uses the mean of both directions.
            d_m, t_s = np.array(road[0]), np.array(road[1])
            self.dist = (d_m + d_m.T) / 2000.0
            free_min = (t_s + t_s.T) / 120.0 * OSRM_LCV_CALIBRATION

        for i in range(n):
            for j in range(i + 1, n):
                a, b = self.nodes[i], self.nodes[j]
                if not road:
                    d = haversine_km(a["lat"], a["lng"], b["lat"], b["lng"]) * ROAD_CIRCUITY
                    self.dist[i, j] = self.dist[j, i] = d
                    free_min[i, j] = free_min[j, i] = d / FREE_FLOW_KMPH * 60.0
                c = 1.0 + BASE_URBAN_CONGESTION
                if self.peak:
                    c += PEAK_SEVERITY * _hotspot_score(a["lat"], a["lng"], b["lat"], b["lng"])
                self.congestion[i, j] = self.congestion[j, i] = c
        self.time_min = free_min * self.congestion
        # The penalty weight lets the planner say "avoid congestion more/less than reality".
        self.cost = free_min * (1.0 + self.traffic_weight * (self.congestion - 1.0))

    def route_cost(self, tour: list[int]) -> float:
        return float(sum(self.cost[tour[k], tour[k + 1]] for k in range(len(tour) - 1)))


# --------------------------------------------------------------------------------------
# Baseline solvers
# --------------------------------------------------------------------------------------

def greedy_nearest_neighbour(cost: np.ndarray) -> list[int]:
    n = len(cost)
    tour, unvisited = [0], set(range(1, n))
    while unvisited:
        last = tour[-1]
        nxt = min(unvisited, key=lambda j: cost[last, j])
        tour.append(nxt)
        unvisited.remove(nxt)
    return tour + [0]


def two_opt_polish(tour: list[int], cost: np.ndarray) -> list[int]:
    """Deterministic 2-opt descent on a closed tour (index 0 and -1 are the depot)."""
    t = tour[:]
    improved = True
    while improved:
        improved = False
        for i in range(1, len(t) - 2):
            for j in range(i + 1, len(t) - 1):
                a, b, c, d = t[i - 1], t[i], t[j], t[j + 1]
                if cost[a, c] + cost[b, d] < cost[a, b] + cost[c, d] - 1e-9:
                    t[i : j + 1] = reversed(t[i : j + 1])
                    improved = True
    return t


# --------------------------------------------------------------------------------------
# Simulated Quantum Annealing (Path-Integral Monte Carlo)
# --------------------------------------------------------------------------------------

def _edge_key(a: int, b: int) -> tuple[int, int]:
    return (a, b) if a < b else (b, a)


def _edges(tour: list[int]) -> set[tuple[int, int]]:
    return {_edge_key(tour[k], tour[k + 1]) for k in range(len(tour) - 1)}


def simulated_quantum_annealing(
    cost: np.ndarray,
    init_tour: list[int],
    mc_steps: int = 400,
    gamma0: float = 3.0,
    trotter_slices: int = 12,
    temperature: float = 0.02,
    seed: int = 42,
) -> tuple[list[int], list[dict]]:
    """
    Martonak-Santoro-Tosatti style SQA for the symmetric TSP.

    Effective (classical) Hamiltonian of P coupled Trotter replicas:

        H_eff = sum_k C(tour_k)  -  J_perp(Gamma) * sum_k |E(tour_k) n E(tour_{k+1})|

        J_perp = -(P*T/2) * ln tanh( Gamma / (P*T) )

    C is the traffic-weighted tour cost, E(.) the edge set, and the overlap term is the
    "kinetic" coupling that the transverse field induces between imaginary-time slices.
    At large Gamma, J_perp ~ 0: replicas wander independently (quantum delocalisation),
    which lets the search tunnel through tall-but-thin barriers in the traffic landscape.
    As Gamma -> 0, J_perp grows and the replicas condense onto one classical tour.

    Moves are accepted with the Metropolis rule exp(-dH_eff / (P*T)).
    Gamma and T are expressed in units of the mean edge cost so the schedule is scale-free.
    """
    rng = random.Random(seed)
    n_nodes = len(cost)
    inner = n_nodes - 1  # number of positions between depot visits
    P = max(2, int(trotter_slices))
    mc_steps = max(1, int(mc_steps))

    off_diag = cost[~np.eye(n_nodes, dtype=bool)]
    scale = float(off_diag.mean()) if off_diag.size else 1.0
    PT = max(1e-6, temperature * scale * P)
    gamma_start = max(1e-6, gamma0 * scale)
    gamma_end = 1e-3 * scale

    C = cost.tolist()  # python floats are faster than numpy scalars in tight loops

    def tour_cost(t: list[int]) -> float:
        return sum(C[t[k]][t[k + 1]] for k in range(len(t) - 1))

    # Initialise replicas from the seed tour with independent random shuffles of a few segments
    replicas: list[list[int]] = []
    for k in range(P):
        t = init_tour[:]
        if k > 0 and inner > 2:
            for _ in range(max(1, inner // 2)):
                i, j = sorted(rng.sample(range(1, inner + 1), 2))
                t[i : j + 1] = reversed(t[i : j + 1])
        replicas.append(t)
    edge_sets = [_edges(t) for t in replicas]
    costs = [tour_cost(t) for t in replicas]

    best_idx = min(range(P), key=lambda k: costs[k])
    best_tour, best_cost = replicas[best_idx][:], costs[best_idx]
    history: list[dict] = [
        {"iter": 0, "best": best_cost, "mean": sum(costs) / P, "gamma": gamma_start / scale, "jperp": 0.0}
    ]

    if inner < 3:  # nothing to optimise
        return best_tour, history

    def j_perp(gamma: float) -> float:
        x = math.tanh(gamma / PT)
        return -0.5 * PT * math.log(max(x, 1e-300))

    record_every = max(1, mc_steps // 200)
    moves_per_sweep = inner * 2

    for step in range(1, mc_steps + 1):
        frac = step / mc_steps
        gamma = gamma_start * (gamma_end / gamma_start) ** frac  # exponential transverse-field decay
        J = j_perp(gamma)

        for k in range(P):
            tour, es = replicas[k], edge_sets[k]
            up, down = edge_sets[(k + 1) % P], edge_sets[(k - 1) % P]
            for _ in range(moves_per_sweep):
                if rng.random() < 0.65 or inner < 4:
                    # --- 2-opt: reverse tour[i..j]
                    i, j = sorted(rng.sample(range(1, inner + 1), 2))
                    a, b, c, d = tour[i - 1], tour[i], tour[j], tour[j + 1]
                    removed = (_edge_key(a, b), _edge_key(c, d))
                    added = (_edge_key(a, c), _edge_key(b, d))
                    d_cost = C[a][c] + C[b][d] - C[a][b] - C[c][d]
                    kind = 0
                else:
                    # --- Or-opt (restricted 3-opt): move segment tour[i..i+L-1] after position p
                    L = rng.randint(1, min(3, inner - 2))
                    i = rng.randint(1, inner - L + 1)
                    seg_end = i + L - 1
                    choices = [p for p in range(0, inner + 1) if p < i - 1 or p > seg_end]
                    if not choices:
                        continue
                    p = rng.choice(choices)
                    a, s0, s1, b = tour[i - 1], tour[i], tour[seg_end], tour[seg_end + 1]
                    x, y = tour[p], tour[p + 1]
                    rev = rng.random() < 0.5
                    h, t_ = (s1, s0) if rev else (s0, s1)
                    removed = (_edge_key(a, s0), _edge_key(s1, b), _edge_key(x, y))
                    added = (_edge_key(a, b), _edge_key(x, h), _edge_key(t_, y))
                    d_cost = C[a][b] + C[x][h] + C[t_][y] - C[a][s0] - C[s1][b] - C[x][y]
                    kind = 1

                # Change in replica-overlap (kinetic) energy
                d_overlap = 0
                for e in removed:
                    d_overlap -= (e in up) + (e in down)
                for e in added:
                    d_overlap += (e in up) + (e in down)
                d_energy = d_cost - J * d_overlap

                if d_energy <= 0 or rng.random() < math.exp(-d_energy / PT):
                    if kind == 0:
                        tour[i : j + 1] = reversed(tour[i : j + 1])
                    else:
                        seg = tour[i : seg_end + 1]
                        if rev:
                            seg.reverse()
                        rest = tour[:i] + tour[seg_end + 1 :]
                        ins = p + 1 if p < i else p + 1 - L
                        tour[:] = rest[:ins] + seg + rest[ins:]
                    for e in removed:
                        es.discard(e)
                    for e in added:
                        es.add(e)
                    costs[k] += d_cost
                    if costs[k] < best_cost - 1e-9:
                        best_cost = costs[k] = tour_cost(tour)  # re-sync to avoid drift
                        best_tour = tour[:]

        if step % record_every == 0 or step == mc_steps:
            history.append(
                {
                    "iter": step,
                    "best": best_cost,
                    "mean": sum(costs) / P,
                    "gamma": gamma / scale,
                    "jperp": J / scale,
                }
            )

    return best_tour, history


# --------------------------------------------------------------------------------------
# OR-Tools validation
# --------------------------------------------------------------------------------------

def ortools_solve(cost: np.ndarray, time_ms: int = 300) -> tuple[list[int] | None, float | None]:
    if not ORTOOLS_AVAILABLE:
        return None, None
    n = len(cost)
    if n < 3:
        return list(range(n)) + [0], None
    scaled = (cost * 1000).round().astype(int).tolist()
    manager = pywrapcp.RoutingIndexManager(n, 1, 0)
    routing = pywrapcp.RoutingModel(manager)

    def cb(i: int, j: int) -> int:
        return scaled[manager.IndexToNode(i)][manager.IndexToNode(j)]

    transit = routing.RegisterTransitCallback(cb)
    routing.SetArcCostEvaluatorOfAllVehicles(transit)
    params = pywrapcp.DefaultRoutingSearchParameters()
    params.first_solution_strategy = routing_enums_pb2.FirstSolutionStrategy.PATH_CHEAPEST_ARC
    params.local_search_metaheuristic = routing_enums_pb2.LocalSearchMetaheuristic.GUIDED_LOCAL_SEARCH
    params.time_limit.FromMilliseconds(max(50, int(time_ms)))
    sol = routing.SolveWithParameters(params)
    if not sol:
        return None, None
    idx, tour = routing.Start(0), []
    while not routing.IsEnd(idx):
        tour.append(manager.IndexToNode(idx))
        idx = sol.Value(routing.NextVar(idx))
    tour.append(0)
    return tour, float(sum(cost[tour[k], tour[k + 1]] for k in range(len(tour) - 1)))


# --------------------------------------------------------------------------------------
# Reporting
# --------------------------------------------------------------------------------------

def summarise(tour: list[int], model: CostModel, runtime_ms: float) -> dict:
    legs, dist, tmin, fuel = [], 0.0, 0.0, 0.0
    for k in range(len(tour) - 1):
        i, j = tour[k], tour[k + 1]
        d, c, t = float(model.dist[i, j]), float(model.congestion[i, j]), float(model.time_min[i, j])
        f = d / VAN_KMPL * (1.0 + IDLE_FUEL_FACTOR * (c - 1.0))
        legs.append(
            {
                "from": model.nodes[i]["id"],
                "from_name": model.nodes[i]["name"],
                "to": model.nodes[j]["id"],
                "to_name": model.nodes[j]["name"],
                "distance_km": round(d, 3),
                "time_min": round(t, 2),
                "congestion": round(c, 3),
            }
        )
        dist, tmin, fuel = dist + d, tmin + t, fuel + f
    return {
        "order": [model.nodes[i]["id"] for i in tour],
        "coords": [[model.nodes[i]["lat"], model.nodes[i]["lng"]] for i in tour],
        "legs": legs,
        "distance_km": round(dist, 3),
        "time_min": round(tmin, 2),
        "fuel_l": round(fuel, 3),
        "co2_kg": round(fuel * CO2_KG_PER_L, 3),
        "cost": round(model.route_cost(tour), 3),
        "runtime_ms": round(runtime_ms, 2),
    }


def road_geometry(
    tour: list[int], nodes: list[dict], use_osrm: bool = True
) -> tuple[list[list[list[float]]], str]:
    """Per-leg polylines for `tour` along real roads (OSRM), or straight legs as fallback."""
    pts = [(nodes[i]["lat"], nodes[i]["lng"]) for i in tour]
    legs = osrm.route(pts) if use_osrm else None
    if legs:
        return legs, "osrm"
    return [[list(pts[k]), list(pts[k + 1])] for k in range(len(pts) - 1)], "straight"


def _flatten(legs: list[list[list[float]]]) -> list[list[float]]:
    out: list[list[float]] = []
    for leg in legs:
        out.extend(leg if not out else leg[1:])
    return out


def _savings(base: dict, opt: dict) -> dict:
    d = base["distance_km"] - opt["distance_km"]
    return {
        "distance_km": round(d, 3),
        "distance_pct": round(100 * d / base["distance_km"], 2) if base["distance_km"] else 0.0,
        "time_min": round(base["time_min"] - opt["time_min"], 2),
        "time_pct": round(100 * (base["time_min"] - opt["time_min"]) / base["time_min"], 2)
        if base["time_min"]
        else 0.0,
        "fuel_l": round(base["fuel_l"] - opt["fuel_l"], 3),
        "co2_kg": round(base["co2_kg"] - opt["co2_kg"], 3),
    }


def optimize(
    depot: dict,
    stops: list[dict],
    manual_order: list[str] | None = None,
    peak_traffic: bool = True,
    params: dict | None = None,
    use_osrm: bool = True,
) -> dict:
    p = {**DEFAULT_PARAMS, **(params or {})}
    nodes = [depot] + list(stops)
    id_to_idx = {node["id"]: i for i, node in enumerate(nodes)}
    if len(id_to_idx) != len(nodes):
        raise ValueError("Stop ids must be unique")

    manual_ids = [s for s in (manual_order or []) if s in id_to_idx and s != depot["id"]]
    manual_ids += [s["id"] for s in stops if s["id"] not in manual_ids]  # append any missing stops
    manual_tour = [0] + [id_to_idx[s] for s in manual_ids] + [0]

    model = CostModel(
        nodes, peak=peak_traffic, traffic_weight=float(p["traffic_weight"]), use_osrm=use_osrm
    )

    t0 = time.perf_counter()
    manual = summarise(manual_tour, model, 0.0)
    manual["runtime_ms"] = round((time.perf_counter() - t0) * 1000, 3)

    t0 = time.perf_counter()
    greedy_tour = greedy_nearest_neighbour(model.cost)
    greedy = summarise(greedy_tour, model, (time.perf_counter() - t0) * 1000)

    t0 = time.perf_counter()
    sqa_tour, history = simulated_quantum_annealing(
        model.cost,
        greedy_tour,
        mc_steps=int(p["mc_steps"]),
        gamma0=float(p["gamma0"]),
        trotter_slices=int(p["trotter_slices"]),
        temperature=float(p["temperature"]),
        seed=int(p["seed"]),
    )
    sqa_tour = two_opt_polish(sqa_tour, model.cost)
    sqa_ms = (time.perf_counter() - t0) * 1000
    sqa_cost = model.route_cost(sqa_tour)

    t0 = time.perf_counter()
    ort_tour, ort_cost = ortools_solve(model.cost, int(p["ortools_time_ms"]))
    ort_ms = (time.perf_counter() - t0) * 1000

    hybrid_tour, winner = sqa_tour, "sqa"
    if ort_cost is not None and ort_cost < sqa_cost - 1e-6:
        hybrid_tour, winner = ort_tour, "ortools"
    quantum = summarise(hybrid_tour, model, sqa_ms)
    quantum["winner"] = winner

    # Road geometry for both routes, fetched concurrently (each call is cached).
    t0 = time.perf_counter()
    with ThreadPoolExecutor(max_workers=2) as pool:
        f_manual = pool.submit(road_geometry, manual_tour, nodes, use_osrm)
        f_opt = pool.submit(road_geometry, hybrid_tour, nodes, use_osrm)
        (manual_legs, manual_src), (opt_legs, opt_src) = f_manual.result(), f_opt.result()
    geometry_ms = (time.perf_counter() - t0) * 1000
    manual["leg_geometry"], manual["geometry_source"] = manual_legs, manual_src
    quantum["leg_geometry"], quantum["geometry_source"] = opt_legs, opt_src

    validation = {
        "available": ORTOOLS_AVAILABLE,
        "cost": round(ort_cost, 3) if ort_cost is not None else None,
        "sqa_cost": round(sqa_cost, 3),
        "gap_pct": round(100 * (sqa_cost - ort_cost) / ort_cost, 3) if ort_cost else None,
        "agrees": bool(ort_cost is not None and abs(sqa_cost - ort_cost) < 1e-3),
        "runtime_ms": round(ort_ms, 2),
        "order": [nodes[i]["id"] for i in ort_tour] if ort_tour else None,
    }

    return {
        "routes": {"manual": manual, "greedy": greedy, "quantum": quantum},
        "convergence": [
            {**h, "best": round(h["best"], 3), "mean": round(h["mean"], 3),
             "gamma": round(h["gamma"], 5), "jperp": round(h["jperp"], 5)}
            for h in history
        ],
        "ortools": validation,
        "savings": {"vs_manual": _savings(manual, quantum), "vs_greedy": _savings(greedy, quantum)},
        "params": p,
        "peak_traffic": peak_traffic,
        "nodes": nodes,
        "engine": "backend",
        "manual_geometry": _flatten(manual_legs),
        "optimized_geometry": _flatten(opt_legs),
        "road_data": {
            "distance_source": model.source,
            "geometry_source": "osrm" if manual_src == opt_src == "osrm" else "straight",
            "matrix_ms": round(model.osrm_ms, 2),
            "geometry_ms": round(geometry_ms, 2),
            "osrm_calibration": OSRM_LCV_CALIBRATION if model.source == "osrm" else None,
        },
    }
