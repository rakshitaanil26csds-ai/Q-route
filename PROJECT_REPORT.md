# Q-Route: Quantum-Inspired Intelligent Traffic Route Optimization

**Technical and Hackathon Submission Report**

| | |
|---|---|
| **Problem statement** | PS No. P7: *Quantum-Inspired Intelligent Traffic Route Optimization in Transportation Systems Using Metaheuristic Optimization* |
| **Prototype** | Q-Route Command Center (FastAPI + React web application) |
| **Study area** | South/West Bengaluru; depot near RNSIT, Channasandra |
| **Core method** | Simulated Quantum Annealing (Path-Integral Monte Carlo) with 2-opt / Or-opt moves, cross-checked against Google OR-Tools |
| **Road data** | OSRM Table and Route APIs on OpenStreetMap, with an automatic Haversine fallback |

---

## 1. Executive Summary and Problem Statement

### 1.1 The last-mile bottleneck in Bengaluru

Last-mile delivery is the most expensive leg of urban logistics. In Bengaluru the cost comes from three sources:

1. **Congestion that depends on place and time.** A few junctions dominate peak-hour delay: Nayandahalli on Mysore Road, Banashankari TTMC, Kathriguppe on the Outer Ring Road, Kanakapura Road at JP Nagar, and Central Silk Board. Two routes of the same length can differ by 30 minutes or more depending on which of these they pass through.
2. **Manual sequencing.** Most small fleets still let the driver choose the stop order from memory and habit. A driver's "familiar" order tends to cross the city more than once. That adds kilometres, and each crossing passes through more choke points.
3. **Fuel and emissions.** Stop-and-go driving in a jam burns noticeably more diesel per kilometre than free-flowing traffic. Extra distance and extra congestion compound each other.

Choosing the order of *n* stops is a Travelling Salesperson Problem (TSP). With the depot that makes *N* = *n* + 1 nodes, so there are (*N*−1)!/2 = *n*!/2 possible tours: 1,814,400 for 10 stops and about 4 × 10⁸¹ for 60. Nobody can find the best tour by intuition. A simple rule like "always drive to the nearest unvisited stop" is fast, but it paints itself into corners and ends with long return legs.

### 1.2 What Q-Route does

Q-Route takes a depot, a set of delivery stops and the driver's own order, and returns a route that is cheaper in **traffic-weighted travel time**, using real road distances. On the built-in 10-stop Bengaluru dataset at peak hour:

| Metric | Manual driver route | Q-Route optimized | Saved |
|---|---:|---:|---:|
| Road distance | 54.62 km | 38.08 km | **16.55 km (30.3%)** |
| Drive time (peak traffic) | 262.4 min | 186.7 min | **75.7 min (28.9%)** |
| Diesel | 8.31 L | 5.70 L | **2.61 L** (≈ ₹235 per trip at ₹90/L) |
| CO₂ | 22.26 kg | 15.28 kg | **6.98 kg** (≈ 2.1 t per van per year at 300 trips) |
| Solver time | – | 245 ms (annealer) | – |

Google OR-Tools independently returns the **same tour** (0.00% optimality gap) on this instance.

The prototype is an interactive command center. Users can edit stops on a live map, drag the driver's sequence into a new order, switch peak traffic on and off, tune the annealer, watch the convergence curve, and play a side-by-side "van race" along real roads.

---

## 2. System Architecture and Tech Stack

### 2.1 Architecture

The system is split into a stateless REST backend and a single-page frontend. The frontend contains a full copy of the solver, so it still works if the backend is unreachable.

```
┌──────────────────────────────────────────────────────────────────────────────────┐
│  BROWSER  ·  React 19 + Vite 8 + TypeScript + Tailwind CSS 4 + Leaflet           │
│                                                                                  │
│  ┌────────────┐ ┌──────────────┐ ┌─────────────────┐ ┌───────────────────────┐   │
│  │ KPI cards  │ │ Stop list    │ │ Leaflet map     │ │ Convergence chart     │   │
│  │ (savings)  │ │ drag/toggle  │ │ OSM tiles, pins │ │ Solver benchmark      │   │
│  └────────────┘ │ Param panel  │ │ road polylines, │ │ Itinerary comparison  │   │
│                 └──────────────┘ │ van animation   │ └───────────────────────┘   │
│                                  └─────────────────┘                             │
│        lib/api.ts ── POST /api/optimize (debounced 350 ms, 30 s timeout) ─┐      │
│        lib/solver.ts ◄── automatic fallback if backend unreachable ───────┤      │
│        lib/sim.ts    ── van position along road polylines                 │      │
└───────────────────────────────────────────────────────────────────────────┼──────┘
                         Vite dev proxy  /api → 127.0.0.1:8000              │
┌───────────────────────────────────────────────────────────────────────────▼──────┐
│  BACKEND  ·  Python 3 + FastAPI + Pydantic + NumPy + Google OR-Tools             │
│                                                                                  │
│  main.py      GET /api/health · GET /api/presets · POST /api/optimize            │
│     │                                                                            │
│  optimizer.py                                                                    │
│     ├── CostModel ──► osrm.table() ──(fail)──► Haversine × 1.35                  │
│     │       └── × peak-hour congestion zones (9 Gaussian hotspots)               │
│     ├── Manual route (driver order)                                              │
│     ├── Greedy nearest-neighbour                                                 │
│     ├── Simulated Quantum Annealing (P Trotter replicas) → 2-opt polish          │
│     ├── OR-Tools (PATH_CHEAPEST_ARC + Guided Local Search, 200 ms)               │
│     │       └── hybrid: return the cheaper of SQA / OR-Tools                     │
│     └── osrm.route() ×2 (concurrent) ──(fail)──► straight legs                   │
│                                                                                  │
│  osrm.py   LRU caches: matrix (128) · whole route (512) · directed leg (4096)    │
└──────────────────────────────────────┬───────────────────────────────────────────┘
                                       │ HTTPS, 6 s timeout
                         ┌─────────────▼──────────────┐
                         │  OSRM (router.project-osrm │
                         │  .org) on OpenStreetMap    │
                         │  /table  ·  /route         │
                         └────────────────────────────┘
```

### 2.2 Tech stack

| Layer | Technology (version in use) | Role |
|---|---|---|
| API | FastAPI 0.165, Uvicorn 0.55, Pydantic 2.14 | REST endpoints and request validation |
| Numerics | NumPy 2.5 | Distance, congestion and cost matrices |
| Exact-method baseline | Google OR-Tools 9.15 | Routing solver used to validate the annealer |
| Road network | OSRM public API (OpenStreetMap) | Real road distances, durations and geometry |
| UI | React 19, TypeScript 6, Vite 8 | Single-page command center |
| Styling | Tailwind CSS 4 | Dark command-center theme |
| Map | Leaflet 1.9, react-leaflet 5, OSM tiles | No API key required |
| Icons | lucide-react | UI icons |
| Tests | pytest 9 + FastAPI TestClient | 11 backend tests, with OSRM stubbed |

### 2.3 Design decisions

* **The same objective for every solver.** Manual, greedy and the annealer are all scored on one traffic-weighted cost matrix, so the comparison is fair.
* **Cache everything that touches the network.** The public OSRM server is slow (2–4 s per request) and rate-limited. After the first request for a stop set, slider changes never touch the network again (§4.4).
* **Degrade instead of failing.** Each external dependency has a fallback:
  * OSRM down → Haversine distances and straight legs.
  * OR-Tools missing → the annealer's route only.
  * Backend down → the in-browser TypeScript solver.

  The UI always says which data source it used.
* **Keep the physics honest.** The annealer is a classical simulation of quantum annealing on a laptop CPU. It is not run on quantum hardware, and the report does not claim it is.

### 2.4 API contract

| Endpoint | Purpose |
|---|---|
| `GET /api/health` | `{"status":"ok","ortools":true}`; polled by the UI every 10 s |
| `GET /api/presets` | Depot, 10 stops, default manual order, hotspots, default parameters, model constants |
| `POST /api/optimize` | Takes `depot`, `stops[]`, `manual_order[]`, `peak_traffic` and `params{mc_steps, gamma0, traffic_weight, trotter_slices, temperature, seed, ortools_time_ms}`. Every field is optional and defaults to the preset. |

`/api/optimize` returns:

* `routes.{manual, greedy, quantum}`, each with:
  * `order` and `coords`
  * `legs[]`: km, minutes and congestion factor for each leg
  * totals: `distance_km`, `time_min`, `fuel_l`, `co2_kg`, `cost`, `runtime_ms`
* `convergence[]`: `{iter, best, mean, gamma, jperp}` for each recorded sweep
* `ortools`: `{cost, gap_pct, agrees, runtime_ms}`
* `savings.vs_manual` and `savings.vs_greedy`
* `manual_geometry` and `optimized_geometry`: road polylines as `[lat, lon]` points
* `road_data`: the data sources used and the OSRM timings

---

## 3. Mathematical Formulation and Quantum-Inspired Metaheuristic

### 3.1 Traffic-weighted TSP

Let node 0 be the depot and *V* = {1, …, *n*} the active stops. A route is a permutation π of *V*, driven as depot → π₁ → … → πₙ → depot. For every pair (*i*, *j*) the cost model (§4) supplies three numbers:

* *d*ᵢⱼ: road distance (km)
* *f*ᵢⱼ: free-flow van driving time (min)
* *c*ᵢⱼ ≥ 1: peak-hour congestion factor

The solver minimises

```
            n
  C(π) =    Σ   w(π_k, π_{k+1}),          π_0 = π_{n+1} = depot
           k=0

  w_ij = f_ij · (1 + λ · (c_ij − 1))      λ = traffic-penalty weight (UI slider, default 1)
```

* With λ = 0 the objective is pure free-flow driving time.
* With λ = 1 it equals the **real congested travel time** *t*ᵢⱼ = *f*ᵢⱼ · *c*ᵢⱼ.
* With λ > 1 the planner is deliberately jam-averse: it will accept extra kilometres to stay out of congested zones.

Reported ETAs always use the real *t*ᵢⱼ, whatever λ is set to.

The single-vehicle problem is a TSP. The VRP generalisation (several vehicles, capacities, time windows) is covered in §6.

### 3.2 QUBO and Ising view

Introduce binary variables *x*ᵥ,ₚ ∈ {0,1}, meaning "stop *v* is visited at position *p*". The traffic-weighted TSP is then a **Quadratic Unconstrained Binary Optimisation** (QUBO) problem:

```
  H(x) = A Σ_v (1 − Σ_p x_{v,p})²  +  A Σ_p (1 − Σ_v x_{v,p})²       ← each stop once, each slot once
       + B Σ_{u≠v} w_uv Σ_p x_{u,p} · x_{v,p+1}                    ← traffic-weighted tour cost
```

Substituting *x* = (1 + σᶻ)/2 turns this into an **Ising Hamiltonian**:

```
  H_P = Σ_i h_i σ_i^z  +  Σ_{i<j} J_ij σ_i^z σ_j^z
```

In this energy landscape, congested legs are high ridges and good tours are deep valleys. A greedy or local-search method can only go downhill, so it gets stuck in the first valley it reaches. That valley is often a tour that is "locally good" but still uses one badly congested leg.

**Quantum annealing** adds a transverse field that lets the state tunnel through barriers:

```
  H(s) = H_P  −  Γ(s) Σ_i σ_i^x ,        Γ decays from Γ₀ to ≈ 0
```

While Γ is large, the system is spread across many tours at once and can **tunnel through tall, narrow barriers** rather than having to climb over them thermally. As Γ falls, the state settles into a low-energy tour.

### 3.3 Simulated Quantum Annealing (Path-Integral Monte Carlo)

Q-Route simulates this process on a classical CPU using the Suzuki–Trotter decomposition. The approach follows Martoňák, Santoro & Tosatti, *Phys. Rev. E* 70, 057701 (2004). The implementation is `simulated_quantum_annealing()` in `backend/optimizer.py`.

**Replicas.** The quantum state is represented by **P Trotter replicas**: P full tours, one per imaginary-time slice. The effective classical energy is

```
  H_eff = Σ_k C(tour_k)  −  J⊥(Γ) · Σ_k | E(tour_k) ∩ E(tour_{k+1}) |       (periodic in k)

  J⊥(Γ) = −(P·T / 2) · ln tanh( Γ / (P·T) )
```

where *E*(·) is a tour's set of undirected edges. The second term is the **kinetic coupling**: it rewards neighbouring replicas for sharing edges.

* At high Γ, J⊥ ≈ 0. The replicas explore independently, which is the "delocalised" quantum phase.
* As Γ → 0, J⊥ grows sharply and forces all replicas to agree on one tour. This is the "measurement".

**Moves.** All moves are permutation-preserving, so the one-hot constraints of the QUBO hold automatically and the penalty weight *A* is never needed.

| Move | Probability | Effect |
|---|---|---|
| **2-opt** | 65% | Reverse the sub-path π[i..j]. Removes 2 edges, adds 2. |
| **Or-opt** (restricted 3-opt) | 35% | Move a segment of 1–3 consecutive stops, optionally reversed, to another position. Removes 3 edges, adds 3. |

**Energy change.** For a proposed move on replica *k*, the change in energy is computed in O(1):

```
  ΔH_eff = ΔC  −  J⊥ · ΔOverlap

  ΔOverlap = Σ_{added e} [e ∈ E_{k−1}] + [e ∈ E_{k+1}]  −  Σ_{removed e} [e ∈ E_{k−1}] + [e ∈ E_{k+1}]
```

The move is accepted with the Metropolis rule, probability min(1, exp(−ΔH_eff / (P·T))).

**Schedule.** Γ decays exponentially from Γ₀ to 10⁻³ (both in units of the mean leg cost) over `mc_steps` sweeps. One sweep is 2·*n* proposed moves on each of the P replicas.

**Output.** The best tour seen in any replica is recorded every sweep. This is the *convergence history* plotted in the UI. The final tour gets a deterministic 2-opt polish.

**Default parameters** (shared by `DEFAULT_PARAMS` in the backend and `DEFAULT_PARAMS` in `frontend/src/lib/data.ts`):

| Parameter | Default | UI control | Meaning |
|---|---:|---|---|
| `mc_steps` | 400 | Monte-Carlo steps (sweeps), 20–2000 | Length of the annealing schedule |
| `gamma0` | 3.0 | Initial tunneling field Γ₀, 0.1–10 | Starting transverse field, × mean leg cost |
| `traffic_weight` | 1.0 | Traffic penalty weight, 0–3× | λ in the objective |
| `trotter_slices` | 12 | Trotter slices (replicas P), 2–32 | Number of imaginary-time replicas |
| `temperature` | 0.02 | API only | T per replica, × mean leg cost |
| `seed` | 42 | API only | Makes runs reproducible |
| `ortools_time_ms` | 200 | API only | Time limit for the OR-Tools check |

### 3.4 Why this beats greedy and plain local search

* **Greedy nearest-neighbour** builds the tour once and never revises it. Late in the tour, the only stops left are far apart, so it pays for long return legs.
* **Plain 2-opt descent** fixes the worst crossings but stops at the first local minimum: the first tour where no single 2-opt move helps.
* **The annealer** starts from the greedy tour. It spreads 12 replicas across the landscape, can accept moves that make things worse while Γ is high, and uses Or-opt segment moves that 2-opt cannot express. This combination lets it leave the basins where the other two get stuck. §5.3 measures the effect.

### 3.5 Hybrid validation with OR-Tools

The same matrix, scaled to integers, is solved by Google OR-Tools:

* first solution: `PATH_CHEAPEST_ARC`
* improvement: `GUIDED_LOCAL_SEARCH`
* time limit: 200 ms

The API reports the optimality gap between the annealer and OR-Tools. If OR-Tools finds a strictly cheaper tour, the hybrid returns that tour and sets `winner: "ortools"`, so the dispatcher always gets the better of the two. The UI shows **"✓ matches GLS optimum"** when they agree, and the gap otherwise.

---

## 4. Bengaluru Experimental Dataset and Traffic Modelling

### 4.1 Depot and delivery nodes

The numbering is the **manual driver sequence**: a plausible order by familiarity, which crosses the city twice (Jayanagar → Kengeri and JP Nagar ↔ Hosakerehalli).

| Pin | Stop | Latitude | Longitude |
|:-:|---|---:|---:|
| **DEPOT** | Depot - RNSIT, Channasandra | 12.9021 | 77.5187 |
| 1 | Uttarahalli | 12.9050 | 77.5440 |
| 2 | Banashankari 2nd Stage | 12.9255 | 77.5468 |
| 3 | Jayanagar 4th Block | 12.9250 | 77.5838 |
| 4 | Kengeri Satellite Town | 12.9135 | 77.4870 |
| 5 | RR Nagar (Rajarajeshwari Nagar) | 12.9274 | 77.5155 |
| 6 | Nayandahalli (Mysore Rd) | 12.9442 | 77.5249 |
| 7 | Hosakerehalli | 12.9330 | 77.5430 |
| 8 | JP Nagar 6th Phase | 12.9063 | 77.5857 |
| 9 | Padmanabhanagar | 12.9165 | 77.5590 |
| 10 | Chikkalasandra | 12.9126 | 77.5530 |

Users can add up to 30 stops in total by clicking the map. Custom stops are labelled C1, C2, ….

### 4.2 Real road distances and durations (OSRM)

`backend/osrm.py` sends one request to the OSRM **Table** service for all active stops:

```
GET https://router.project-osrm.org/table/v1/driving/{lon,lat;…}?annotations=distance,duration
```

This returns the full *n*×*n* matrix of road distances (m) and driving durations (s). OSRM snaps each coordinate to the nearest routable road itself; Q-Route sends the raw coordinates. Three adjustments follow:

1. **Symmetrising.** One-way streets make OSRM directional, but the annealer's 2-opt delta and edge-overlap term assume a symmetric instance. Each pair therefore uses the mean of the two directions: *d*ᵢⱼ = (*D*ᵢⱼ + *D*ⱼᵢ)/2.
2. **Van calibration.** OSRM's car profile assumes posted speeds, about 45–50 km/h on these roads. A loaded delivery van in Bengaluru averages roughly 60% of that, so free-flow minutes are *f*ᵢⱼ = OSRM minutes × **1.6** (`OSRM_LCV_CALIBRATION`).
3. **Fallback.** If OSRM is unreachable, times out (6 s), returns `code ≠ "Ok"` or returns null cells, the model uses *d*ᵢⱼ = Haversine × **1.35** (urban road circuity) and *f*ᵢⱼ = *d*ᵢⱼ / **30 km/h**.

After solving, the **Route** service is called concurrently for the manual and the optimized sequence:

```
GET https://router.project-osrm.org/route/v1/driving/{ordered lon,lat}?overview=full&geometries=geojson&steps=true
```

The step geometries are split per leg. On the preset this gives 1,917 road points for the manual route and 1,248 for the optimized route. The map draws these as polylines that follow Mysore Road, NICE Road, Kanakapura Road and the Outer Ring Road. The van animation moves along the same points.

### 4.3 Peak-hour congestion zones

Nine recurring choke points are modelled as Gaussian congestion fields. Each has a centre, an intensity *w*ₕ and a radius *r*ₕ:

| Hotspot | Lat | Lng | Intensity | Radius |
|---|---:|---:|---:|---:|
| Banashankari TTMC Junction | 12.9183 | 77.5738 | 1.0 | 1.3 km |
| Kathriguppe ORR / Hosakerehalli | 12.9300 | 77.5450 | 0.8 | 1.1 km |
| Nayandahalli Junction (Mysore Rd) | 12.9460 | 77.5260 | 1.0 | 1.2 km |
| South End Circle, Jayanagar | 12.9370 | 77.5800 | 0.7 | 1.0 km |
| Kengeri TTMC (Mysore Rd) | 12.9140 | 77.4840 | 0.6 | 1.0 km |
| Kanakapura Rd / JP Nagar | 12.9060 | 77.5730 | 0.8 | 1.2 km |
| Uttarahalli Main Rd | 12.9080 | 77.5390 | 0.5 | 0.9 km |
| Basavanagudi (Bull Temple Rd circles) | 12.9425 | 77.5700 | 0.8 | 1.0 km |
| Central Silk Board Junction | 12.9177 | 77.6238 | 1.0 | 1.6 km |

For each stop pair, exposure *H*ᵢⱼ is averaged over 7 points sampled along the straight segment between the two stops:

```
  H_ij = (1/7) Σ_s Σ_h  w_h · exp( −dist(point_s, h)² / (2 r_h²) )

  c_ij = 1 + 0.12  +  peak · 1.6 · H_ij        (0.12 = always-on urban friction; peak ∈ {0,1})

  t_ij    = f_ij · c_ij                                   real travel minutes
  fuel_ij = d_ij / 11 km/L · (1 + 0.55 · (c_ij − 1))      stop-and-go fuel penalty
  CO2_ij  = 2.68 kg/L · fuel_ij                           diesel emission factor
```

With **Peak traffic ON**, leg congestion factors on the preset range from ×1.40 to ×3.03. With it OFF, every leg is ×1.12.

### 4.4 Caching and latency

| Cache in `osrm.py` | Key | Size |
|---|---|---:|
| Matrix | Rounded coordinate set | 128 |
| Whole route | Ordered coordinate list | 512 |
| Directed leg | (from, to) | 4,096 |

A new tour order that only uses legs already in the cache is assembled without a network call. Measured on the preset:

| Request | OSRM matrix | OSRM geometry | End-to-end `/api/optimize` |
|---|---:|---:|---:|
| First request for a stop set | ≈ 1.6 s | ≈ 2.1 s | ≈ 4.2 s |
| Repeat or slider change (cached) | 0.04 ms | 0.3 ms | 0.33–0.46 s |

With the cache warm, the end-to-end time is almost entirely the annealer (≈ 245 ms) plus the fixed 200 ms OR-Tools limit.

---

## 5. Experimental Results and Benchmarking

All numbers come from the code as shipped: the default dataset, default parameters, live OSRM road data and seed 42. Runtimes are medians of 5 seeds on an Apple M4 laptop. Every seed reached the identical final tour.

### 5.1 Default dataset, peak traffic ON

| Solver | Distance (km) | Drive time (min) | Fuel (L) | CO₂ (kg) | Solver time (ms) |
|---|---:|---:|---:|---:|---:|
| Manual driver route | 54.62 | 262.4 | 8.31 | 22.26 | – |
| Greedy nearest-neighbour | 52.02 | 223.9 | 7.41 | 19.85 | 0.02 |
| **Quantum-inspired SQA + OR-Tools** | **38.08** | **186.7** | **5.70** | **15.28** | **245** (SQA) + 201 (OR-Tools check) |

**Savings of the quantum-inspired route**

| Compared with | Distance saved | Time saved | Fuel saved | CO₂ reduced |
|---|---:|---:|---:|---:|
| Manual driver route | **16.55 km (30.3%)** | **75.7 min (28.9%)** | **2.61 L** | **6.98 kg** |
| Greedy nearest-neighbour | 13.95 km (26.8%) | 37.2 min (16.6%) | 1.71 L | 4.58 kg |

**Visit orders**

| Solver | Sequence |
|---|---|
| Manual | DEPOT → 1 → 2 → 3 → 4 → 5 → 6 → 7 → 8 → 9 → 10 → DEPOT |
| Greedy | DEPOT → 5 → 6 → 7 → 2 → 9 → 10 → 1 → 4 → 3 → 8 → DEPOT |
| Quantum-inspired | DEPOT → 4 → 5 → 6 → 7 → 2 → 9 → 3 → 8 → 10 → 1 → DEPOT |

**OR-Tools validation:** same cost (186.66), gap 0.00%, `agrees: true`, winner `sqa`.

**Reading the result.** The manual route's worst leg is 3 → 4 (Jayanagar → Kengeri): 14.3 km and 55 minutes right across the city. The optimized route runs one clean westward loop (Kengeri → RR Nagar → Nayandahalli) and then sweeps east through Banashankari, Jayanagar and JP Nagar before returning via Uttarahalli.

The greedy route starts well but strands Kengeri (stop 4) and JP Nagar (stop 8) until the end, so it pays for two long cross-city legs.

**Convergence.** The best-tour curve falls from 223.87 (the greedy starting tour) to 186.66 traffic-weighted minutes, reaching that value by sweep 4 of 400. For 10 stops the landscape is small, and the remaining sweeps show the replica mean collapsing onto the best tour as Γ → 0.

### 5.2 Default dataset, peak traffic OFF

| Solver | Distance (km) | Drive time (min) | Fuel (L) | CO₂ (kg) |
|---|---:|---:|---:|---:|
| Manual driver route | 54.62 | 130.3 | 5.29 | 14.19 |
| Greedy nearest-neighbour | 48.78 | 115.6 | 4.73 | 12.67 |
| **Quantum-inspired SQA + OR-Tools** | **37.68** | **94.3** | **3.65** | **9.79** |
| Saved vs manual | 16.94 km (31.0%) | 36.0 min (27.6%) | 1.64 L | 4.40 kg |

**Traffic-aware rerouting.** With peak traffic ON, the optimizer accepts a route that is 0.4 km *longer* (38.08 vs 37.68 km) in order to change the visit order around the Banashankari/Jayanagar hotspots: it visits 9 before 3, and 10 after 8. That is the intended behaviour of a traffic-weighted objective.

### 5.3 Scaling study (randomly generated instances)

The 10-stop preset is small enough that a good method can find the optimum. To test the claim that the annealer escapes local minima, we generated random instances in the same South/West Bengaluru area: 5 instances each of 20, 40 and 60 stops, with peak traffic ON. These runs used the offline Haversine cost model, to avoid flooding the public OSRM server.

Gap is measured against the best tour any method found for that instance (lower is better). Times are medians.

| Stops | Greedy NN | Greedy + 2-opt descent | **SQA (400 sweeps) + polish** | OR-Tools GLS, 200 ms | OR-Tools GLS, 3 s |
|---:|---:|---:|---:|---:|---:|
| 20 | 14.5% · 0.0 ms | 2.1% · 0.3 ms | **0.3%** · 516 ms | 0.0% · 201 ms | 0.0% · 3.0 s |
| 40 | 20.5% · 0.1 ms | 4.8% · 1.6 ms | **2.1%** · 1.1 s | 3.3% · 201 ms | 0.0% · 3.0 s |
| 60 | 27.5% · 0.3 ms | 8.8% · 3.8 ms | **4.9%** · 1.8 s | 3.7% · 201 ms | 0.0% · 3.0 s |

**Findings**

1. **The annealer always beats both classical heuristics.** It cuts the greedy gap by 82–98% and the gap left by plain 2-opt descent by 44–86%. This is direct evidence that replica coupling, Or-opt moves and early uphill acceptance get the search out of the basins where pure descent stops.
2. **The annealer and OR-Tools at 200 ms are complementary.** The annealer won at 40 stops (2.1% vs 3.3%) and OR-Tools won at 60 (3.7% vs 4.9%). This is why the production path is a **hybrid** that returns whichever is cheaper.
3. **OR-Tools Guided Local Search with a longer budget remains the strongest single method** at these sizes. The annealer is not presented as beating state-of-the-art routing engines. Its value here is that it improves on heuristics, it is transparent and tunable (the Γ₀ / P / λ controls), and its QUBO form transfers directly to quantum hardware (§6).

---

## 6. Future Scope and Scalability

| Direction | What changes | How it fits the current design |
|---|---|---|
| **Multi-vehicle fleets (CVRP)** | *K* vans with capacities *Q*ₖ and demands *q*ᵥ | QUBO: add a vehicle index (*x*ᵥ,ₚ,ₖ) plus capacity penalty terms. SQA: replicas hold *K* sub-tours, and inter-route relocate/swap (λ-interchange) moves are added. OR-Tools already supports capacity dimensions for validation. |
| **Delivery time windows (VRPTW)** | Each stop gets [*a*ᵥ, *b*ᵥ] and a service time | Lateness enters H_eff as a soft penalty during annealing and as a hard constraint in OR-Tools' time dimension. The congestion model already gives time-of-day travel times. |
| **Live traffic ingestion** | Replace the synthetic *c*ᵢⱼ with observed speeds | Feeds from Google Routes, HERE, TomTom or BMTC/BBMP probe GPS plug straight into `CostModel`. Using OSRM's per-segment annotations would also allow congestion per road segment instead of per straight-line pair. |
| **Time-dependent routing** | Travel time depends on departure time | Hourly congestion profiles *c*ᵢⱼ(τ), evaluated along the route as the annealer builds it. |
| **Self-hosted OSRM** | Remove public-server latency and rate limits | Docker OSRM with the OSM Southern Zone extract. Set `QROUTE_OSRM_URL`; no code changes. |
| **Real quantum hardware** | Run the QUBO on a quantum annealer or a gate-based QAOA solver | The QUBO in §3.2 is the hardware input. A 10-stop TSP needs 10 × 10 = 100 logical qubits, which is within reach of current quantum annealers. |
| **Performance** | Larger instances, faster sweeps | Port the annealer's inner loop to Numba or Rust, run the P replicas in parallel, and use neighbour lists to restrict moves to nearby stops. |
| **Operations** | Dispatcher workflow | Driver mobile view with turn-by-turn navigation, proof of delivery, re-optimisation when orders arrive mid-route, and fleet KPIs. |

### Limitations of the current prototype

* Congestion is a calibrated synthetic model of known choke points, not live traffic data.
* Congestion exposure is sampled along the straight segment between two stops, not along the actual road path.
* OSRM durations are scaled by a single van calibration factor of 1.6.
* Directional OSRM costs are averaged so that the instance is symmetric.
* The public OSRM server is best-effort. When it is unavailable, the system falls back to Haversine distances and straight legs, and the UI says so.
* Fuel and CO₂ figures come from a simple van fuel model: 11 km/L with a stop-and-go penalty, and 2.68 kg CO₂ per litre.

---

## Appendix A: Reproducing the results

```bash
./start.sh                                     # backend :8000, frontend :5173
curl -s localhost:8000/api/optimize -H 'content-type: application/json' -d '{}' \
  | python3 -m json.tool | less                # §5.1 numbers
curl -s localhost:8000/api/optimize -H 'content-type: application/json' \
  -d '{"peak_traffic": false}' | python3 -m json.tool | less    # §5.2 numbers
cd backend && .venv/bin/python -m pytest -q tests              # 11 tests
```

OSRM is a live public service, so road distances can shift slightly if OpenStreetMap data changes.

## Appendix B: Source map

| File | Contents |
|---|---|
| `backend/optimizer.py` | Dataset, hotspots, `CostModel`, greedy, SQA, 2-opt polish, OR-Tools, `optimize()` |
| `backend/osrm.py` | Cached OSRM Table and Route client |
| `backend/main.py` | FastAPI endpoints and request validation |
| `backend/tests/` | `test_api.py` (API and solver), `test_osrm.py` (stubbed OSRM, caching, fallback) |
| `frontend/src/App.tsx` | Command-center layout, state, debounced optimisation, dispatch animation loop |
| `frontend/src/components/` | `MapView`, `KpiCards`, `ParamPanel`, `StopList`, `ConvergenceChart`, `ItineraryTable` |
| `frontend/src/lib/` | `api.ts` (client and fallback), `solver.ts` (browser solver), `sim.ts` (van along roads), `data.ts`, `types.ts` |
