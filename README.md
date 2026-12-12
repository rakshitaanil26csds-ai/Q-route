# Q-Route — Quantum-Inspired Intelligent Traffic Route Optimization

> **Problem statement:** *Quantum-Inspired Intelligent Traffic Route Optimization in Transportation Systems Using Metaheuristic Optimization*

Q-Route is a logistics command center for a delivery van running 10 drops across South/West Bengaluru. The van starts and ends at a depot near **RNSIT, Channasandra**. Three solvers plan the same trip on a traffic-aware cost model:

| Solver | What it is |
|---|---|
| **Manual** | The order the driver usually follows (the baseline) |
| **Greedy nearest-neighbour** | The textbook constructive heuristic |
| **Quantum-inspired SQA + OR-Tools hybrid** | Simulated Quantum Annealing (Path-Integral Monte Carlo) with 2-opt and Or-opt moves, then a cross-check against Google OR-Tools |

Distances and drive times come from **real Bengaluru road data** (OSRM, built on OpenStreetMap). The map shows turn-by-turn road polylines rather than straight lines.

On the preset at peak hour, the quantum-inspired route cuts **~30% of the road distance (54.6 → 38.1 km)** and **~29% of the drive time (262 → 187 min)** compared with the manual sequence. That saves about **2.6 L of diesel and 7 kg of CO₂ per trip**. It also matches the OR-Tools Guided Local Search result exactly (0.00% gap).

---

## Quick start

```bash
./start.sh          # first run creates the venv + npm installs, then serves both
```

* Frontend: http://localhost:5173
* Backend: http://localhost:8000 (Swagger UI at `/docs`)

The frontend still works with the backend stopped. If `/api/optimize` is unreachable, it switches to an in-browser TypeScript port of the same solver. The header pill shows **Browser fallback** and the OR-Tools check is marked offline.

### Manual setup

```bash
# backend
cd backend
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/uvicorn main:app --port 8000
.venv/bin/python -m pytest -q tests          # 11 tests (offline; OSRM is stubbed)

# frontend
cd frontend
npm install
npm run dev        # http://localhost:5173 (proxies /api → :8000)
npm run build      # type-check + production bundle
npm run lint
```

Set `VITE_API_BASE=https://your-host` to point a built frontend at a remote API.

---

## Repository layout

```
.
├── start.sh                 # launches backend :8000 + frontend :5173
├── backend/
│   ├── main.py              # FastAPI app: /api/health, /api/presets, /api/optimize
│   ├── optimizer.py         # cost model, greedy, SQA (PIMC), 2-opt polish, OR-Tools
│   ├── osrm.py              # cached OSRM Table + Route client (stdlib only)
│   ├── requirements.txt
│   └── tests/               # test_api.py (TestClient), test_osrm.py (stubbed OSRM)
└── frontend/
    └── src/
        ├── App.tsx                      # command-center layout & state
        ├── components/MapView.tsx       # Leaflet + OSM tiles, pins, routes, vans, hotspots
        ├── components/KpiCards.tsx      # distance / time / fuel / CO₂ / compute KPIs
        ├── components/ParamPanel.tsx    # MC steps, Γ₀, traffic weight, Trotter slices
        ├── components/ConvergenceChart.tsx  # SVG convergence curve with hover crosshair
        ├── components/StopList.tsx      # drag-to-reorder manual driver sequence
        ├── components/ItineraryTable.tsx    # manual vs optimized legs, side by side
        └── lib/{api,solver,sim,data,types}.ts  # API client, browser fallback solver, van sim
```

---

## How it works

### 1. Traffic-aware cost model on real roads

**Road matrix.** One call to the [OSRM Table API](https://project-osrm.org/docs/v5.24.0/api/#table-service) returns the real driving distance (m) and duration (s) between every pair of active stops. OSRM is directional because of one-way streets, but the SQA/2-opt moves assume a symmetric instance, so each pair uses the mean of both directions. OSRM's car profile assumes posted speeds (~45–50 km/h here), so durations are multiplied by **1.6** to match a loaded delivery van's typical Bengaluru pace.

For every pair of stops *i, j*:

```
d_ij  = OSRM road km                                (fallback: haversine × 1.35)
f_ij  = OSRM driving min × 1.6                      free-flow van minutes (fallback: d_ij / 30 km/h)
c_ij  = 1 + 0.12 + peak · 1.6 · H_ij                congestion slowdown (≥ 1)
H_ij  = mean over 7 points on the segment of Σ_h  w_h · exp(−dist² / 2r_h²)
t_ij  = f_ij × c_ij                                 real travel minutes
cost_ij = f_ij × (1 + λ · (c_ij − 1))               solver objective, λ = traffic-penalty slider
fuel_ij = d_ij / 11 km/L × (1 + 0.55 (c_ij − 1))    stop-and-go fuel penalty
CO₂ = 2.68 kg per litre of diesel
```

Nine recurring Bengaluru choke points are modelled as Gaussian congestion fields: Banashankari TTMC, Kathriguppe ORR, Nayandahalli junction (Mysore Rd), Basavanagudi circles, South End Circle, Kengeri TTMC, Kanakapura Rd/JP Nagar, Uttarahalli Main Rd and Central Silk Board. *Peak Traffic Mode* turns them on. The **traffic-penalty weight λ** sets how strongly the planner avoids jams: λ = 0 gives the shortest distance and λ > 1 makes it jam-averse. Reported ETAs always use real congestion (λ = 1).

### 2. QUBO / Ising formulation (the pitch)

Routing is a TSP. Let `x_{v,p} ∈ {0,1}` mean "stop *v* is visited at position *p*". The traffic-weighted TSP becomes a **QUBO**:

```
H(x) = A Σ_v (1 − Σ_p x_{v,p})²  +  A Σ_p (1 − Σ_v x_{v,p})²         ← one-hot constraints
     + B Σ_{u≠v} cost_uv Σ_p x_{u,p} x_{v,p+1}                       ← traffic-weighted tour length
```

Substituting `x = (1 + σ)/2` turns this into an **Ising Hamiltonian** `H_P = Σ h_i σ_i^z + Σ J_ij σ_i^z σ_j^z`. In the energy landscape, congested legs form tall ridges and good tours sit in deep valleys.

A quantum annealer adds a **transverse field** `H_D = −Γ Σ σ_i^x` and slowly lowers Γ:

```
H(s) = H_P  +  Γ(s) · H_D,      Γ: Γ₀ → 0
```

While Γ is large, the system can **tunnel** through narrow barriers instead of having to climb over them thermally. That is how it escapes a "locally good" tour that is trapped behind one congested leg.

### 3. Simulated Quantum Annealing (what runs on a laptop)

We simulate that physics classically with **Path-Integral Monte Carlo** (Suzuki–Trotter decomposition, as in Martoňák, Santoro and Tosatti, *Phys. Rev. E* 70, 2004).

* Keep **P Trotter replicas** of the route, which are imaginary-time slices of one quantum state.
* Each replica pays its own tour cost. Neighbouring replicas *k* and *k+1* are coupled by a kinetic term that rewards **shared edges**:

  ```
  H_eff = Σ_k C(tour_k)  −  J⊥(Γ) Σ_k |E(tour_k) ∩ E(tour_{k+1})|
  J⊥(Γ) = −(PT/2) · ln tanh(Γ / PT)
  ```
* Moves are permutation-preserving, so the one-hot constraints of the QUBO always hold and no penalty term A is needed:
  * **2-opt**: reverse a sub-path (removes 2 edges, adds 2).
  * **Or-opt** (restricted 3-opt): move a 1–3 stop segment, optionally reversed, to a new place (removes 3 edges, adds 3).
* Each move is accepted with the Metropolis rule `exp(−ΔH_eff / PT)`, where ΔH_eff combines the change in traffic cost and the change in replica overlap.
* **Transverse-field decay:** Γ falls exponentially from Γ₀ to 10⁻³ (in units of the mean leg cost).
  * At high Γ, J⊥ ≈ 0 and the replicas explore independently. This is the quantum delocalisation phase, where tunnelling between traffic minima happens.
  * As Γ → 0, J⊥ grows, the replicas condense onto one shared tour, and the system "measures" a classical answer.
* The best tour across all replicas is tracked every sweep. That history is the **convergence curve** in the UI: the green line is the best tour so far and the violet line is the replica mean, which collapses onto it as Γ → 0.
* A deterministic 2-opt pass polishes the final tour.

### 4. Road geometry and caching

After solving, the backend calls the [OSRM Route API](https://project-osrm.org/docs/v5.24.0/api/#route-service) (`overview=full&geometries=geojson&steps=true`) for both the manual and the optimized sequence, concurrently. The geometry is split per leg, so the map draws routes along Mysore Road, NICE Road, Kanakapura Road and the Outer Ring Road. The van animation also moves along those roads: each leg takes its traffic-aware time, and the van travels at constant speed along that leg's polyline.

`osrm.py` keeps three in-memory LRU caches:

* the full matrix, keyed by the stop set
* whole routes
* individual directed legs

Once a stop set has been seen, slider changes skip the network entirely (≈0.05 ms for the matrix, ≈0.3 ms for geometry). A new order made only of known legs is assembled from cache. Only the first request for a new stop set pays the network round-trip, about 2–4 s on the public server.

If OSRM is offline, slow (6 s timeout), rate-limited or returns bad data, the backend falls back to Haversine distances and straight legs. The response reports which source it used in `road_data`. Two environment variables control this: `QROUTE_OSRM=0` disables network calls, and `QROUTE_OSRM_URL` points at a self-hosted OSRM.

### 5. OR-Tools hybrid validation

The same integer-scaled matrix goes to **Google OR-Tools** routing: PATH_CHEAPEST_ARC first solution, then Guided Local Search under a 200 ms limit. The API reports the SQA vs OR-Tools optimality gap. If OR-Tools ever finds a strictly better tour, the hybrid returns that tour and flags `winner: "ortools"`, so the dispatcher always gets the better answer. On the preset, the two agree.

### Honest scope notes (for judges)

* This is quantum-***inspired***. It runs on classical hardware. The same QUBO could go to a D-Wave or QAOA backend without changes.
* Congestion is a calibrated synthetic model of known choke points, not live traffic. A live feed (Google/HERE/TomTom or BMTC GPS) would plug straight into `c_ij`.
* Road distances and geometry come from the public OSRM demo server, which is free with no API key but best-effort and rate-limited. For production, self-host OSRM with the Southern Zone OSM extract. Congestion is applied per stop pair using the straight segment between stops, not each road segment of the route.
* The in-browser fallback, used when the backend is down, stays fully offline: Haversine distances and straight legs.

---

## API

### `GET /api/presets`
Returns the depot, the 10 stops, the default manual order, the hotspots, the default solver parameters and the model constants.

### `POST /api/optimize`
All fields are optional and default to the preset.

```json
{
  "depot": {"id": "depot", "name": "Depot", "lat": 12.9021, "lng": 77.5187},
  "stops": [{"id": "s1", "name": "Uttarahalli", "lat": 12.905, "lng": 77.544}],
  "manual_order": ["s1", "..."],
  "peak_traffic": true,
  "params": {"mc_steps": 400, "gamma0": 3.0, "traffic_weight": 1.0,
             "trotter_slices": 12, "temperature": 0.02, "seed": 42, "ortools_time_ms": 200}
}
```

The response contains:

* `routes.{manual,greedy,quantum}`, each with:
  * `order` and `coords` (lat/lng pairs)
  * `legs[]` with km, min and congestion for each leg
  * totals: `distance_km`, `time_min`, `fuel_l`, `co2_kg`, `runtime_ms`
  * `leg_geometry` (manual and quantum only): one `[lat, lng]` road polyline per leg
* `manual_geometry` and `optimized_geometry`: the full road polyline of each route as `[lat, lng]` points
* `road_data`: `{distance_source: "osrm"|"haversine", geometry_source: "osrm"|"straight", matrix_ms, geometry_ms, osrm_calibration}`
* `convergence[]`: `{iter, best, mean, gamma, jperp}` for each recorded sweep
* `ortools`: `{cost, gap_pct, agrees, runtime_ms}`
* `savings.vs_manual` and `savings.vs_greedy`

```bash
curl -s localhost:8000/api/optimize -H 'content-type: application/json' -d '{}' | python3 -m json.tool | head
```

---

## Demo script (≈ 2 min)

1. Open the page with **Peak traffic ON**. Point at the red dashed manual route crossing the city twice, then the green optimized loop, then the KPI row.
2. Click **Simulate van dispatch**. The two vans race on a shared clock, and the quantum van is back at the depot while the manual van is still out.
3. Drag the **Initial tunneling field Γ₀** slider and the **MC steps** slider, and watch the convergence curve. The violet replica mean collapses onto the green best line as Γ decays.
4. Click the map to add a stop, untick a stop, or drag the manual sequence. Everything re-optimizes live.
5. Toggle **Peak traffic OFF** to show that the plan adapts, and point to the OR-Tools validation badge.
