# Engineering Build Guide: Quantum-Inspired Traffic Route Optimizer

**From an empty folder to a working prototype, and understanding why every piece is there**

> **Who this is for:** a 2nd/3rd-year engineering student who knows basic Python and JavaScript and has seen arrays, loops and functions, but has not necessarily built a full-stack app or studied optimisation.
>
> **How to use it:** read Part 1 and Part 2 once for intuition. Then follow Part 3 milestone by milestone, keeping the real repository open beside you. Every function name, file path and number in this guide matches the actual code. Part 4 gives you experiments to try and the questions you'll be asked in a viva.

---

## Contents

1. [Problem statement and algorithmic intuition (the "why")](#1-problem-statement--algorithmic-intuition-the-why)
2. [System architecture and tech-stack rationale](#2-system-architecture--tech-stack-rationale)
3. [Step-by-step build roadmap](#3-step-by-step-build-roadmap-from-empty-folder-to-working-prototype)
4. [Hands-on experiments and viva Q&A](#4-hands-on-experiments--vivapresentation-qa)

---

## 1. Problem Statement and Algorithmic Intuition (The "Why")

### 1.1 The problem (PS No. P7)

> *Quantum-Inspired Intelligent Traffic Route Optimization in Transportation Systems Using Metaheuristic Optimization*

A courier van starts at a depot near **RNSIT, Channasandra**, must visit **10 delivery stops** across South/West Bengaluru (Uttarahalli, Banashankari, Jayanagar, Kengeri, RR Nagar, Nayandahalli, Hosakerehalli, JP Nagar, Padmanabhanagar, Chikkalasandra), and then return to the depot.

**Question:** in what order should it visit them to spend the least time on the road, given that some junctions (Nayandahalli, Banashankari TTMC, Kanakapura Road…) jam badly at peak hour?

The driver usually decides by habit. In our dataset, the driver's order goes from Jayanagar straight to Kengeri: a 14.3 km, 55-minute trip across the whole city in the middle of the route. Our optimizer removes crossings like that and saves about **30% of the distance and 76 minutes per trip**.

### 1.2 Why not just try every order? (NP-hardness)

This is the **Travelling Salesperson Problem (TSP)**. With the depot plus *n* stops we have *N* = *n* + 1 nodes. Fix the depot as the start, and remember that a tour and its reverse have the same length. That leaves

```
number of distinct tours = (N − 1)! / 2 = n! / 2
```

Even if your laptop could evaluate **one million tours per second**:

| Stops *n* | Tours *n*!/2 | Time to check all of them |
|---:|---:|---:|
| 5 | 60 | 0.00006 s |
| **10** (our dataset) | 1,814,400 | 1.8 s |
| 15 | 653,837,184,000 | 7.6 days |
| 20 | 1.2 × 10¹⁸ | ≈ 38,500 years |
| 30 | 1.3 × 10³² | ≈ 4 × 10¹⁸ years (the universe is ≈ 1.4 × 10¹⁰ years old) |
| 60 | 4.2 × 10⁸¹ | more tours than atoms in the observable universe |

The count grows **factorially**. TSP is **NP-hard**: no algorithm is known that guarantees the optimal tour in time polynomial in *n*. Real logistics systems therefore use **heuristics**, which are fast and good but not guaranteed optimal, and **metaheuristics**, which are general strategies for searching huge spaces cleverly. That is the gap this project fills.

> 💡 **Engineering takeaway:** "Correct but too slow" is a real failure mode. For 10 stops brute force is still feasible, which is why we can *validate* our answer. At 20+ stops, intelligent search is the only option.

### 1.3 The cost matrix: what are we minimising?

Before comparing algorithms we need one number for "how bad is driving from stop *i* to stop *j*". The code builds an *N*×*N* matrix in `CostModel.__post_init__()` (`backend/optimizer.py`) from three ingredients:

| Symbol | Meaning | Where it comes from |
|---|---|---|
| *d*ᵢⱼ | road distance (km) | OSRM Table API (real roads); fallback: straight-line distance × 1.35 |
| *f*ᵢⱼ | free-flow driving time (min) | OSRM duration × 1.6 (van calibration); fallback: *d*ᵢⱼ ÷ 30 km/h |
| *c*ᵢⱼ | congestion factor (≥ 1) | Our model of 9 Bengaluru choke points (§3.3) |

They combine as:

```
real travel time:      t_ij = f_ij × c_ij
solver cost:           w_ij = f_ij × (1 + λ·(c_ij − 1))        λ = "Traffic penalty weight" slider
route cost:            C(π) = w(depot, π1) + w(π1, π2) + … + w(πn, depot)
```

λ lets the planner decide how much to care about traffic:

* **λ = 0:** ignore jams completely.
* **λ = 1:** `w = t`, the real congested time.
* **λ = 2:** treat every minute of jam as two minutes, which makes the planner jam-averse.

**A tiny worked example (3 stops + depot, made-up numbers):**

```
          D     A     B     C
    D  [  0     8    12    10 ]
    A  [  8     0     5    14 ]          route D→A→B→C→D = 8 + 5 + 9 + 10 = 32
    B  [ 12     5     0     9 ]          route D→A→C→B→D = 8 + 14 + 9 + 12 = 43
    C  [ 10    14     9     0 ]          route D→B→A→C→D = 12 + 5 + 14 + 10 = 41
```

With 3 stops there are only 3!/2 = 3 distinct tours, so you can check them by hand. The best is D→A→B→C→D = 32. Every solver below is just a different strategy for finding the cheapest route through such a matrix when you *can't* check them all.

### 1.4 Three strategies we implemented

#### Strategy 1: Manual sequence (baseline)

The driver's own order, stops 1 → 10 as listed in `PRESET_STOPS`. No algorithm is involved; we simply add up the matrix entries along that order. It exists so we can measure how much the algorithms improve on a human.

#### Strategy 2: Greedy nearest neighbour

`greedy_nearest_neighbour(cost)`: always drive to the cheapest unvisited stop next.

```python
def greedy_nearest_neighbour(cost):
    tour, unvisited = [0], set(range(1, len(cost)))
    while unvisited:
        last = tour[-1]
        nxt = min(unvisited, key=lambda j: cost[last, j])   # closest remaining stop
        tour.append(nxt)
        unvisited.remove(nxt)
    return tour + [0]                                        # return to depot
```

* **Speed:** O(*n*²). It takes 0.02 ms for our dataset.
* **Why it gets trapped:** greedy never revisits a decision. Early on, close stops are always available, so the first steps look excellent. By the end, only the stops it skipped are left, and they are usually far apart. In our data, greedy leaves **Kengeri** and **JP Nagar**, which sit at opposite ends of the map, until last, so it pays for two long cross-city legs. Result: 52.0 km, versus 38.1 km for the best route.

This is a **local optimum** in the everyday sense: every individual choice looked best when it was made, but the sum is poor.

#### Strategy 3: Quantum-inspired metaheuristic (SQA) + OR-Tools check

`simulated_quantum_annealing(...)`, followed by `two_opt_polish(...)`, then `ortools_solve(...)`.

The idea, in plain words:

1. Start from the greedy route.
2. Keep proposing small edits ("moves") to the route:
   * **2-opt:** pick two positions and **reverse** the stops between them. This removes a crossing.
   * **Or-opt** (a restricted 3-opt): cut out a block of 1–3 consecutive stops and **re-insert** it elsewhere, possibly reversed.
3. Always accept edits that make the route cheaper. Sometimes accept edits that make it *worse*, because that's how you climb out of a local minimum.
4. Run **12 copies** (replicas) of the route at once and gradually force them to agree. This is the "quantum" part (§1.5).
5. At the end, check the answer with **Google OR-Tools**, an industrial routing solver. If OR-Tools found something cheaper, use its route (the **hybrid**).

```
       2-opt (reverse a segment)                Or-opt (move a block)

   D → 1 → [2 → 3 → 4] → 5 → D            D → 1 → [2 → 3] → 4 → 5 → D
   D → 1 → [4 → 3 → 2] → 5 → D            D → 1 → 4 → 5 → [2 → 3] → D
   removes edges 1-2, 4-5                 removes 1-2, 3-4, 5-D
   adds    edges 1-4, 2-5                 adds    1-4, 5-2, 3-D
```

**Results on our dataset (peak traffic ON, real roads):**

| | Manual | Greedy | SQA + OR-Tools |
|---|---:|---:|---:|
| Distance | 54.62 km | 52.02 km | **38.08 km** |
| Drive time | 262.4 min | 223.9 min | **186.7 min** |
| Solver time | – | 0.02 ms | 245 ms |

OR-Tools returns the **same** route (0.00% gap), which tells us we found the optimum for this instance.

### 1.5 QUBO and Ising energy intuition (approachable version)

**Step 1: turn routing into 0/1 variables.** Let *x*ᵥ,ₚ = 1 if stop *v* is visited at position *p*, and 0 otherwise. For 10 stops and 10 positions that's 100 binary variables, arranged like a permutation matrix (exactly one 1 in every row and every column).

**Step 2: write the cost as a quadratic function of those bits.** This is a **QUBO** (Quadratic Unconstrained Binary Optimisation):

```
H(x) =  A · Σ_v (1 − Σ_p x_v,p)²          ← penalty if a stop is visited ≠ 1 time
      + A · Σ_p (1 − Σ_v x_v,p)²          ← penalty if a slot has ≠ 1 stop
      + B · Σ_u,v  w_uv · Σ_p x_u,p · x_v,p+1     ← pay w_uv when v directly follows u
```

The minimum of *H* is the best valid tour. It's "quadratic" because the travel term multiplies pairs of bits.

**Step 3: from bits to spins (Ising model).** Physicists write bits as spins σ = ±1 using *x* = (1 + σ)/2. The QUBO becomes an **Ising Hamiltonian**, which is an energy function:

```
H_P = Σ_i h_i σ_i  +  Σ_i<j J_ij σ_i σ_j
```

Now "find the best route" means "find the lowest-energy state of a magnet". Picture an **energy landscape**: a mountain range where each point is a route and height is cost. Congested legs are steep ridges and good routes are deep valleys.

**Step 4: why "quantum" helps, in principle.**

* A *classical* ball (simulated annealing, or greedy plus local search) has to roll **over** a ridge to leave a valley, which needs a big random kick.
* A *quantum* particle can **tunnel through** a ridge if it is thin enough.

A **quantum annealer** adds a "transverse field" Γ that makes tunnelling possible, then slowly turns it off:

```
H(s) = H_P  −  Γ(s) · Σ_i σ_i^x          Γ: large → 0
```

* **Large Γ:** the system is in many routes at once (superposition) and explores freely.
* **Γ → 0:** it settles into a single low-energy route.

**Step 5: simulating that on a normal laptop (what our code actually does).** We don't have a quantum computer. **Path-Integral Monte Carlo** (the Suzuki–Trotter trick) shows that a quantum system behaves like **P coupled classical copies** of itself. So we keep **P = 12 replicas** of the route and minimise

```
H_eff = Σ_k C(route_k)  −  J⊥(Γ) · Σ_k  shared_edges(route_k, route_k+1)

J⊥(Γ) = −(P·T/2) · ln tanh( Γ / (P·T) )
```

* The first term means every replica wants to be a cheap route.
* The second term rewards neighbouring replicas for **sharing edges**. It is the "spring" holding the copies together.
* When Γ is large, J⊥ ≈ 0: the springs are slack and the replicas wander independently. This is the tunnelling/exploration phase.
* As Γ → 0, J⊥ grows large: the springs pull tight and all replicas collapse onto one route. That's the "measurement".

You can **see this happen** in the app's convergence chart. The violet "Mean of Trotter replicas" line starts high and scattered, then collapses onto the green "Best tour" line as Γ decays.

> ⚠️ **Honesty point (important in a viva):** this is quantum-*inspired*. It runs on a classical CPU. The QUBO in Step 2 *could* be sent to real quantum hardware, but we simulate the physics.

---

## 2. System Architecture and Tech-Stack Rationale

### 2.1 The big picture

```
 ┌────────────────────────── BROWSER (http://localhost:5173) ──────────────────────────┐
 │ React 19 + TypeScript + Vite 8 + Tailwind CSS 4 + Leaflet (react-leaflet)           │
 │                                                                                     │
 │  App.tsx (all state) ──► MapView · KpiCards · StopList · ParamPanel ·               │
 │                          ConvergenceChart · ItineraryTable                          │
 │      │                                                                              │
 │      │ change detected → wait 350 ms (debounce) → lib/api.ts optimize()             │
 │      │                                                  │                           │
 │      │        ┌── backend unreachable? ──► lib/solver.ts optimizeLocally()          │
 │      ▼        │                         (same algorithm in TypeScript, offline)     │
 │  lib/sim.ts: van position along road polyline (requestAnimationFrame loop)          │
 └───────────────┼─────────────────────────────────────────────────────────────────────┘
                 │  POST /api/optimize  (JSON)     Vite dev proxy: /api → :8000
 ┌───────────────▼────────────── BACKEND (http://localhost:8000) ──────────────────────┐
 │ FastAPI + Pydantic (main.py)                                                        │
 │   GET /api/health   GET /api/presets   POST /api/optimize                           │
 │        │ validated request                                                          │
 │        ▼                                                                            │
 │ optimizer.py                                                                        │
 │   CostModel ── osrm.table() ──► real road km/min   (fails? → Haversine × 1.35)      │
 │       └── × congestion factors from 9 Bengaluru hotspots                            │
 │   manual · greedy_nearest_neighbour · simulated_quantum_annealing · ortools_solve   │
 │   road_geometry() ── osrm.route() ×2 in parallel  (fails? → straight lines)         │
 │                                                                                     │
 │ osrm.py: in-memory LRU caches (matrix, route, leg) → repeat calls ≈ 0.3 ms          │
 └───────────────┬─────────────────────────────────────────────────────────────────────┘
                 │ HTTPS (6 s timeout)
        ┌────────▼──────────────────────────┐        ┌───────────────────────────────┐
        │ OSRM public server                │        │ OpenStreetMap tile server     │
        │ router.project-osrm.org           │        │ (map background images,       │
        │ /table (matrix) · /route (shape)  │        │  loaded by Leaflet directly)  │
        └───────────────────────────────────┘        └───────────────────────────────┘
```

**One request, end to end:**

1. You drag a slider.
2. `App.tsx` waits 350 ms, so it doesn't fire on every pixel of movement.
3. It POSTs JSON to `/api/optimize`.
4. FastAPI validates the request.
5. The optimizer gets the (cached) road matrix, runs four solvers, and fetches the (cached) road shapes.
6. The JSON response comes back.
7. React re-renders the map, cards and charts.

### 2.2 Why each tool? (decisions you should be able to defend)

| Decision | Why | What we gave up |
|---|---|---|
| **Python for the backend** | NumPy for matrices, OR-Tools for validation, and readable algorithm code | Raw speed: the SQA inner loop in pure Python takes about 245 ms. Numba or Rust would be faster. |
| **FastAPI + Pydantic** | You declare a request shape once as a class, and FastAPI validates every incoming JSON, returns clear 422 errors and generates Swagger docs at `/docs` automatically. It's async-capable and fast. | Flask is simpler for tiny apps but would need manual validation. |
| **OSRM instead of Google Maps** | Free, open source, built on OpenStreetMap, **no API key or billing account**, and judges can run it immediately. It gives both a distance/duration **matrix** (Table service) and road **geometry** (Route service). | The public demo server is best-effort and rate-limited, and it has no live traffic. That's why we add our own congestion model and a fallback. |
| **Haversine fallback** | The app must never crash because the Wi-Fi dropped during a demo. Straight-line distance × 1.35 (a typical urban "road circuity" factor) is a decent estimate that needs zero network. | Less accurate distances, and straight lines on the map. |
| **Caching OSRM responses** | A first OSRM call takes 2–4 s; a cached lookup takes about 0.05 ms. Sliders only change *solver parameters*, not stop locations, so the matrix can be reused. That turns a 4 s wait into a 0.3–0.5 s one. | Memory, which is tiny, and stale data if roads change, which doesn't matter for a demo. |
| **OR-Tools as validator** | An independent, industry-standard solver. If both agree, we can be confident the answer is right. If OR-Tools finds better, the hybrid uses it. | About 200 ms extra per request. |
| **React + TypeScript** | The UI is mostly *state → picture*: stops, results and simulation time. React re-draws automatically when state changes, and TypeScript catches shape mismatches with the API at compile time. | Some boilerplate. |
| **Vite** | Dev server starts in about 150 ms with instant hot reload, plus a built-in proxy to the backend. | – |
| **Tailwind CSS** | Styling directly in JSX (`className="rounded-xl bg-slate-900"`), so you don't jump between CSS files. Consistent spacing and colours. | Long class strings. |
| **Leaflet + OSM tiles** | Free interactive maps with no API key. `react-leaflet` wraps it as React components (`<MapContainer>`, `<Polyline>`, `<Marker>`). | Not a full GIS. |
| **Browser fallback solver** (`lib/solver.ts`) | The demo still works even if Python isn't running. | Two copies of the algorithm to keep in sync. |

---

## 3. Step-by-Step Build Roadmap (From Empty Folder to Working Prototype)

Final file structure you are building towards:

```
quantum-route-optimizer/
├── start.sh                    # launches both servers
├── README.md
├── backend/
│   ├── requirements.txt
│   ├── optimizer.py            # dataset, cost model, solvers  (the brain)
│   ├── osrm.py                 # OSRM client + caches          (the road data)
│   ├── main.py                 # FastAPI endpoints             (the door)
│   └── tests/test_api.py, tests/test_osrm.py
└── frontend/
    ├── package.json, vite.config.ts, index.html
    └── src/
        ├── main.tsx, index.css, App.tsx
        ├── components/  MapView, KpiCards, StopList, ParamPanel, ConvergenceChart, ItineraryTable
        └── lib/         api.ts, solver.ts, sim.ts, data.ts, types.ts
```

> **Build order tip:** get the backend correct and tested *before* touching the UI. A UI built on a wrong algorithm just shows wrong answers beautifully.

---

### Milestone 1: Project setup, Python `venv` and `requirements.txt`

**Goal:** an isolated Python environment with every library installed.

```bash
mkdir -p quantum-route-optimizer/backend quantum-route-optimizer/frontend
cd quantum-route-optimizer/backend

python3 --version            # need 3.10+ (the code uses `list[int] | None` type syntax)
python3 -m venv .venv        # creates an isolated Python in backend/.venv
source .venv/bin/activate    # Windows: .venv\Scripts\activate
```

Create `backend/requirements.txt`:

```text
fastapi>=0.115        # web framework
uvicorn[standard]>=0.30   # the server that runs FastAPI
ortools>=9.10         # Google's routing solver (our validator)
numpy>=1.26           # fast matrices
pydantic>=2.7         # request/response validation
pytest>=8.0           # tests
httpx>=0.27           # needed by FastAPI's TestClient
```

```bash
pip install -r requirements.txt
python -c "import ortools, fastapi, numpy; print('OK', ortools.__version__)"
```

**Why a virtual environment?** Each project gets its own library versions, so installing something for another project can't break this one. `.venv` (with the dot) is a convention, and it's hidden from `ls`. Add it to `.gitignore` and never commit it.

✅ **Checkpoint:** the import line prints `OK 9.x`.

---

### Milestone 2: Bengaluru dataset and OSRM integration

**Files:** `backend/optimizer.py` (dataset and cost model) and `backend/osrm.py` (road data client).

#### 2a. The dataset: plain Python dictionaries

At the top of `optimizer.py`:

```python
DEPOT = {"id": "depot", "name": "Depot - RNSIT, Channasandra", "lat": 12.9021, "lng": 77.5187}

PRESET_STOPS = [                     # listed in the driver's habitual ("manual") order
    {"id": "s1", "name": "Uttarahalli",            "lat": 12.9050, "lng": 77.5440},
    {"id": "s2", "name": "Banashankari 2nd Stage", "lat": 12.9255, "lng": 77.5468},
    {"id": "s3", "name": "Jayanagar 4th Block",    "lat": 12.9250, "lng": 77.5838},
    {"id": "s4", "name": "Kengeri Satellite Town", "lat": 12.9135, "lng": 77.4870},
    # … s5 RR Nagar, s6 Nayandahalli, s7 Hosakerehalli, s8 JP Nagar 6th Phase,
    #   s9 Padmanabhanagar, s10 Chikkalasandra
]
```

**Data-structure decision:** each stop is a dict with a string `id`. Internally, the solvers work with **integer indices** (0 = depot, 1…n = stops), because indexing a NumPy matrix with integers is fast. `optimize()` builds `nodes = [depot] + stops` and an `id_to_idx` map to translate between the two. The API speaks ids; the math speaks indices.

#### 2b. Haversine: distance on a sphere (the fallback)

```python
def haversine_km(lat1, lng1, lat2, lng2):
    r = 6371.0088                                  # Earth radius, km
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp, dl = p2 - p1, math.radians(lng2 - lng1)
    a = math.sin(dp/2)**2 + math.cos(p1)*math.cos(p2)*math.sin(dl/2)**2
    return 2 * r * math.asin(math.sqrt(a))
```

This is the great-circle ("as the crow flies") distance. Roads aren't straight, so the fallback multiplies it by `ROAD_CIRCUITY = 1.35`.

#### 2c. OSRM client (`osrm.py`): matrix + geometry + caches

**OSRM Table service:** one HTTP call gives the whole *N*×*N* matrix.

```
https://router.project-osrm.org/table/v1/driving/77.5187,12.9021;77.544,12.905;…?annotations=distance,duration
                                                  └─ note: lon,lat order! ─┘
```

```python
def table(points):                                   # points = [(lat, lng), ...]
    if not enabled() or len(points) < 2: return None
    key = _key(points)                               # coordinates rounded to 5 decimals
    if (cached := _table_cache.get(key)) is not None:
        return cached                                # ← the "instant slider" trick
    data = _get_json(f"{BASE_URL}/table/v1/driving/{_coord_str(points)}?annotations=distance,duration")
    if not data: return None                         # network failed → caller falls back
    # … validate shape, reject null cells …
    _table_cache.put(key, (distances_m, durations_s))
    return distances_m, durations_s
```

Key design choices:

* **`_get_json()` never raises.** Timeouts, DNS failures, bad JSON or `code != "Ok"` all return `None`. Callers only ever need to check `if not data`. That one rule makes the fallback logic trivial.
* **`_LRU` cache class** (an `OrderedDict` with a lock and a size limit). LRU stands for "least recently used": when the cache is full, the oldest entry is evicted. The lock makes it safe when two threads fetch geometry at the same time.
* **Three caches:**
  * `_table_cache`: whole matrices
  * `_route_cache`: whole routes
  * `_leg_cache`: single directed legs, so a re-ordered tour made of already-seen legs costs zero network calls
* **`QROUTE_OSRM=0`** (environment variable) switches the network off. Tests use it so they never depend on the internet.

**OSRM Route service:** turn-by-turn road shape for an ordered list of stops. We ask for `overview=full&geometries=geojson&steps=true` and stitch the step coordinates **per leg**, so the frontend knows which part of the polyline belongs to which leg. The van animation needs that.

#### 2d. `CostModel`: building the matrices

`CostModel` is a `@dataclass`. Its `__post_init__` runs automatically after construction:

```python
road = osrm.table([(p["lat"], p["lng"]) for p in self.nodes]) if self.use_osrm else None
self.source = "osrm" if road else "haversine"
if road:
    d_m, t_s = np.array(road[0]), np.array(road[1])
    self.dist = (d_m + d_m.T) / 2000.0                         # metres → km, symmetrised
    free_min  = (t_s + t_s.T) / 120.0 * OSRM_LCV_CALIBRATION   # s → min, ×1.6 for a van
# …then, for every pair i<j: fallback distances if needed, and the congestion factor c_ij
self.time_min = free_min * self.congestion
self.cost     = free_min * (1.0 + self.traffic_weight * (self.congestion - 1.0))
```

Two "why" questions examiners love:

* **Why `(d + d.T) / 2`?** OSRM respects one-way streets, so A→B ≠ B→A. Our 2-opt move *reverses* a segment, and its fast cost formula assumes reversing doesn't change a leg's cost. Averaging the two directions makes the matrix symmetric, so that assumption holds.
* **Why × 1.6?** OSRM's car profile drives at posted speed limits (around 45–50 km/h on these roads). A loaded delivery van in Bengaluru averages roughly 60% of that, and 1/0.6 ≈ 1.6.

✅ **Checkpoint:**

```bash
python -c "import optimizer as o; m=o.CostModel([o.DEPOT]+o.PRESET_STOPS, True, 1.0); print(m.source, m.dist.shape, round(m.dist[0,1],2))"
# → osrm (11, 11) 3.31
```

---

### Milestone 3: Solvers and traffic congestion zones

**File:** `backend/optimizer.py`

#### 3a. Congestion zones: Gaussian "hills" of traffic

```python
HOTSPOTS = [
    {"name": "Nayandahalli Junction (Mysore Rd)", "lat": 12.9460, "lng": 77.5260, "intensity": 1.0, "radius_km": 1.2},
    {"name": "Banashankari TTMC Junction",        "lat": 12.9183, "lng": 77.5738, "intensity": 1.0, "radius_km": 1.3},
    # … 9 in total, including Kathriguppe ORR, Basavanagudi, Kanakapura Rd/JP Nagar, Silk Board
]

def _hotspot_score(lat1, lng1, lat2, lng2, samples=7):
    total = 0.0
    for s in range(samples):                       # 7 points along the segment
        t = s / (samples - 1)
        la, ln = lat1 + t*(lat2-lat1), lng1 + t*(lng2-lng1)
        for h in HOTSPOTS:
            d = haversine_km(la, ln, h["lat"], h["lng"])
            total += h["intensity"] * math.exp(-(d*d) / (2*h["radius_km"]**2))   # Gaussian
    return total / samples
```

The congestion factor for each pair is then:

```python
c = 1.0 + BASE_URBAN_CONGESTION                    # 1.12: signals and crossings, always on
if self.peak:
    c += PEAK_SEVERITY * _hotspot_score(...)       # + 1.6 × exposure at peak hour
```

**Why a Gaussian?** Traffic is worst at the junction and fades smoothly with distance. A Gaussian has exactly that shape, and the `radius_km` controls how wide the jam spreads. It is smooth, so small route changes give small cost changes, which suits local search. On our data, peak-hour leg factors range from ×1.40 to ×3.03.

#### 3b. Solvers 1 and 2: manual and greedy

```python
manual_tour = [0] + [id_to_idx[s] for s in manual_ids] + [0]   # the driver's order
greedy_tour = greedy_nearest_neighbour(model.cost)             # see §1.4
```

#### 3c. Solver 3: Simulated Quantum Annealing, the heart of the project

Signature:

```python
def simulated_quantum_annealing(cost, init_tour, mc_steps=400, gamma0=3.0,
                                trotter_slices=12, temperature=0.02, seed=42):
```

Annotated skeleton of the real code:

```python
P = trotter_slices                               # 12 replicas
scale = mean of off-diagonal costs               # makes Γ and T unit-free
PT = temperature * scale * P                     # effective temperature
replicas = [init_tour shuffled a bit for k>0]    # diversity from the start
edge_sets = [set of undirected edges per replica]

for step in 1..mc_steps:
    gamma = Γ0 · (Γ_end/Γ0)^(step/mc_steps)      # exponential decay, Γ_end = 0.001·scale
    J = -0.5·PT·ln(tanh(gamma/PT))               # replica coupling: grows as Γ shrinks
    for k in range(P):                           # each replica…
        up, down = edge_sets[k+1], edge_sets[k-1]
        for _ in range(2 * n):                   # …gets 2n proposed moves per sweep
            propose 2-opt (65%) or Or-opt (35%)
            → removed edges, added edges, d_cost        # O(1): only the changed edges
            d_overlap = (#added edges shared with neighbours) − (#removed edges shared)
            dE = d_cost − J * d_overlap
            if dE <= 0 or random() < exp(−dE / PT):     # Metropolis acceptance
                apply move; update edge set; track best-ever tour
    record {iter, best, mean, gamma, jperp} for the chart
```

Five implementation ideas worth understanding:

1. **Delta evaluation.** A 2-opt move on tour `… a b … c d …` only changes two edges, so

   ```
   Δcost = w[a][c] + w[b][d] − w[a][b] − w[c][d]
   ```

   That is O(1), instead of re-summing the whole tour in O(*n*). This is the single biggest speed trick in local search.
2. **Edge sets for the quantum term.** Each replica keeps a Python `set` of `(min, max)` edge tuples, so "is this edge in my neighbour's tour?" is an O(1) membership test.
3. **Metropolis rule.** A move that makes things worse by ΔE is accepted with probability e^(−ΔE/PT). Small setbacks are often accepted and big ones rarely. This is what lets the search climb out of local minima. Greedy never does this.
4. **`random.Random(seed)`.** A seeded random generator makes runs **reproducible**: same input and same seed give the same output. That's essential for debugging and for honest benchmarks.
5. **Python lists instead of NumPy in the inner loop.** `C = cost.tolist()`. Indexing a NumPy array element by element in a tight loop is *slower* than indexing a plain list, because each access creates a NumPy scalar object. NumPy is fast for whole-array operations, not single-element ones.

After annealing, `two_opt_polish()` runs a deterministic 2-opt descent ("keep applying any improving reversal until none exists"), which guarantees the final tour is at least 2-opt-optimal.

#### 3d. Solver 4: the OR-Tools check

```python
def ortools_solve(cost, time_ms=300):          # optimize() calls it with ortools_time_ms = 200
    scaled = (cost * 1000).round().astype(int).tolist()      # OR-Tools wants integers
    manager = pywrapcp.RoutingIndexManager(n, 1, 0)          # n nodes, 1 vehicle, depot 0
    routing = pywrapcp.RoutingModel(manager)
    transit = routing.RegisterTransitCallback(lambda i, j: scaled[manager.IndexToNode(i)][manager.IndexToNode(j)])
    routing.SetArcCostEvaluatorOfAllVehicles(transit)
    params.first_solution_strategy   = PATH_CHEAPEST_ARC          # greedy-like start
    params.local_search_metaheuristic = GUIDED_LOCAL_SEARCH       # Google's improver
    params.time_limit.FromMilliseconds(time_ms)
```

The hybrid rule in `optimize()`:

```python
if ort_cost is not None and ort_cost < sqa_cost - 1e-6:
    hybrid_tour, winner = ort_tour, "ortools"      # trust whichever is cheaper
```

#### 3e. Putting it together: `optimize()` and `summarise()`

`optimize(depot, stops, manual_order, peak_traffic, params)` runs these steps in order:

1. Build the `CostModel`.
2. Run the manual route, greedy, SQA + polish, and OR-Tools.
3. Fetch road geometry for the manual and the final route **in parallel** with `ThreadPoolExecutor(max_workers=2)`. The two downloads overlap instead of waiting one after the other.
4. Call `summarise()` to turn each tour into km, minutes, litres, CO₂ and per-leg details:
   * fuel uses `distance / 11 km/L × (1 + 0.55·(c − 1))`, so stop-and-go traffic burns more
   * CO₂ = 2.68 kg per litre of diesel

✅ **Checkpoint:**

```bash
python -c "
import optimizer as o
r = o.optimize(o.DEPOT, o.PRESET_STOPS, None, True)
for k, v in r['routes'].items(): print(k, v['distance_km'], 'km', v['time_min'], 'min')
print(r['ortools']['agrees'], r['road_data'])"
```

Expected: manual ≈ 54.6 km, greedy ≈ 52.0 km, quantum ≈ 38.1 km, and `True` for OR-Tools agreement.

---

### Milestone 4: FastAPI endpoints, CORS and `curl` testing

**File:** `backend/main.py`

#### 4a. Request models: validation for free

```python
class Point(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    name: str = Field(default="Stop", max_length=120)
    lat: float = Field(ge=-90, le=90)              # ge/le = "greater/less or equal"
    lng: float = Field(ge=-180, le=180)

class SolverParams(BaseModel):
    mc_steps: int = Field(default=400, ge=10, le=5000)   # protects the server from huge jobs
    gamma0: float = Field(default=3.0, gt=0, le=50)
    traffic_weight: float = Field(default=1.0, ge=0, le=5)
    trotter_slices: int = Field(default=12, ge=2, le=64)
    # temperature, seed, ortools_time_ms …

class OptimizeRequest(BaseModel):
    depot: Point = Field(default_factory=lambda: Point(**opt.DEPOT))
    stops: list[Point] = Field(default_factory=lambda: [Point(**s) for s in opt.PRESET_STOPS])
    manual_order: list[str] | None = None
    peak_traffic: bool = True
    params: SolverParams = Field(default_factory=SolverParams)
```

**Why this matters:**

* If someone sends `"mc_steps": 1` or a latitude of 200, FastAPI automatically rejects it with **HTTP 422** and an error message naming the bad field. You write zero `if` checks.
* Every field has a default, so an empty `{}` body runs the Bengaluru demo.
* The limits (`le=5000`, at most 60 stops) stop one request from tying up the server for minutes.

#### 4b. Endpoints

```python
@app.get("/api/health")                        # frontend polls this every 10 s
def health(): return {"status": "ok", "ortools": opt.ORTOOLS_AVAILABLE}

@app.get("/api/presets")                       # dataset + defaults, for clients
def presets(): ...

@app.post("/api/optimize")
def optimize(req: OptimizeRequest):            # FastAPI parses + validates the JSON into req
    if len(req.stops) < 2:  raise HTTPException(422, "Provide at least 2 active stops.")
    if len(req.stops) > 60: raise HTTPException(422, "At most 60 stops are supported in the demo.")
    return opt.optimize(depot=req.depot.model_dump(), stops=[s.model_dump() for s in req.stops], ...)
```

The handler is a plain `def`, not `async def`, on purpose. The solver is CPU-bound, and FastAPI runs plain `def` handlers in a thread pool, so one long solve doesn't freeze the server's event loop.

#### 4c. CORS

```python
app.add_middleware(CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"])
```

**What is CORS?** Browsers block a page on one origin (`localhost:5173`) from calling a different origin (`localhost:8000`) unless the server explicitly allows it. In development we also use Vite's proxy (Milestone 5), so the browser thinks it's talking to its own origin. CORS covers the case where the built frontend calls the API directly.

> In production you would replace `"*"` with your real frontend domain.

#### 4d. Run and test

```bash
uvicorn main:app --reload --port 8000          # --reload restarts on file save
```

In a second terminal:

```bash
curl -s localhost:8000/api/health
# {"status":"ok","ortools":true}

curl -s localhost:8000/api/optimize -H 'content-type: application/json' -d '{}' \
  | python3 -m json.tool | head -30

curl -s localhost:8000/api/optimize -H 'content-type: application/json' \
  -d '{"peak_traffic": false, "params": {"mc_steps": 200, "gamma0": 5}}' \
  | python3 -c "import json,sys; d=json.load(sys.stdin); print(d['savings']['vs_manual'])"

curl -s -w '\nHTTP %{http_code}\n' localhost:8000/api/optimize \
  -H 'content-type: application/json' -d '{"params": {"mc_steps": 1}}'
# HTTP 422 with an error naming mc_steps (validation in action)
```

You can also open **http://localhost:8000/docs** for clickable Swagger UI.

**Automated tests** (`backend/tests/`): `pytest -q tests` runs 11 tests. They check that:

* every route starts and ends at the depot and visits every stop exactly once
* the quantum route is never worse than greedy or manual
* the convergence "best" curve never goes up
* invalid input returns 422
* OSRM caching works
* the fallback works

Network calls are **stubbed** (replaced by a fake function) in `test_osrm.py`, so the tests are fast and run offline.

✅ **Checkpoint:** `pytest -q tests` reports `11 passed`.

---

### Milestone 5: React + Vite + Leaflet UI

**Folder:** `frontend/src/`

#### 5a. Scaffold and install

```bash
cd ../frontend
npm create vite@latest . -- --template react-ts      # or write package.json by hand, as this repo did
npm install react react-dom leaflet react-leaflet lucide-react
npm install -D vite @vitejs/plugin-react typescript @types/react @types/react-dom \
               @types/leaflet tailwindcss @tailwindcss/vite
```

`vite.config.ts`: the Tailwind plugin, plus the **proxy** that removes CORS headaches in development:

```ts
export default defineConfig({
  plugins: [react(), tailwindcss()],
  server: {
    port: 5173,
    proxy: { '/api': { target: 'http://127.0.0.1:8000', changeOrigin: true } },
  },
})
```

`src/index.css`:

```css
@import "tailwindcss";               /* Tailwind v4: one line, no config file needed */
@import "leaflet/dist/leaflet.css";  /* forgetting this = broken, scattered map tiles! */
```

#### 5b. Types first (`lib/types.ts`)

Write TypeScript interfaces that mirror the backend JSON exactly: `Stop`, `SolverParams`, `RouteResult`, `OptimizeResponse`. Now if you mistype `result.routes.quantum.distnce_km`, the compiler stops you before the browser ever does.

#### 5c. State management in `App.tsx`

All important state lives in one component and flows **down** to children as props. Changes flow **up** through callback props. For an app this size you don't need Redux or any state library.

```tsx
const [stops, setStops]   = useState<UiStop[]>(initialStops)   // all stops (+active flag)
const [order, setOrder]   = useState<string[]>(...)            // manual driver sequence (ids)
const [peak, setPeak]     = useState(true)                     // Peak traffic ON/OFF
const [params, setParams] = useState<SolverParams>(DEFAULT_PARAMS)
const [view, setView]     = useState<ViewMode>('overlay')      // Overlay | Manual only | Optimized only
const [result, setResult] = useState<OptimizeResponse | null>(null)
const [simMin, setSimMin] = useState<number | null>(null)      // dispatch clock (simulated minutes)
```

**Derived values are computed, not stored.** Active stops are worked out from `stops` and `order`:

```tsx
const activeStops = useMemo(
  () => order.map((id) => stopById[id]).filter((s) => s?.active),
  [order, stopById]
)
```

Storing a separate `activeStops` state would risk it going out of sync. That rule ("store the minimum, derive the rest") prevents a whole class of bugs.

**Auto re-optimise with debounce and last-request-wins:**

```tsx
const runOptimize = useCallback(async () => {
  const id = ++requestId.current                  // number this request
  const { data, fallbackReason } = await optimize({ depot: DEPOT, stops: activeStops,
                                     manual_order: activeStops.map(s => s.id), peak_traffic: peak, params })
  if (id !== requestId.current) return            // a newer request started, so drop this stale answer
  setResult(data)
  setBackendOnline(!fallbackReason)
}, [activeStops, peak, params])

useEffect(() => {
  const t = setTimeout(runOptimize, 350)          // debounce: wait until the user pauses
  return () => clearTimeout(t)                    // a new change cancels the pending call
}, [runOptimize])
```

Without the debounce, dragging a slider fires dozens of requests per second. Without the request counter, a slow old response could arrive *after* a fast new one and overwrite it.

**Automatic fallback (`lib/api.ts`):**

```ts
try {
  const r = await fetchWithTimeout('/api/optimize', {...}, 30000)
  if (!r.ok) throw new Error(`HTTP ${r.status}`)
  return { data: await r.json() }
} catch (err) {
  return { data: optimizeLocally(req), fallbackReason: String(err) }   // lib/solver.ts
}
```

`optimizeLocally()` is a line-by-line TypeScript port of the Python solver. It even has its own seeded random generator (Mulberry32), so results are reproducible in the browser too.

#### 5d. The map and polyline rendering (`components/MapView.tsx`)

```tsx
<MapContainer center={[12.919, 77.537]} zoom={13} className="h-full w-full">
  <TileLayer url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution="© OpenStreetMap contributors" />
  <ClickCatcher onClick={onMapClick} />                {/* useMapEvents → add custom stop */}

  {view !== 'optimized' && <Polyline positions={manualLine}
        pathOptions={{ color: '#ef4444', weight: 4, dashArray: '10 10' }} />}   {/* red dashed */}
  {view !== 'manual'    && <Polyline positions={optLine}
        pathOptions={{ color: '#10b981', weight: 5 }} />}                      {/* solid green */}

  {stops.map(s => <Marker key={s.id} position={[s.lat, s.lng]} icon={pinIcon(s.label, ...)}
                          eventHandlers={{ click: () => onToggleStop(s.id) }} />)}
</MapContainer>
```

The polyline points come from the backend:

```tsx
const manualLine = result?.manual_geometry    ?? result?.routes.manual.coords  ?? []
const optLine    = result?.optimized_geometry ?? result?.routes.quantum.coords ?? []
```

With OSRM geometry this is about 1,900 and 1,250 points that follow real roads. Without it, `??` falls back to the 12 stop coordinates (straight lines). One line of code handles both cases.

Other details worth noticing:

* **Numbered pins** use `L.divIcon` with HTML (`<div class="pin">3</div>`) instead of image files. The icons are cached in a `Map` so React re-renders don't create thousands of icon objects.
* **Hotspot circles** are `<Circle>` elements with radius `radius_km × 1000` metres, shown only when `peak` is true.

#### 5e. The `requestAnimationFrame` van dispatch simulation

This happens in two parts.

**Part 1: a clock (`App.tsx`).** `requestAnimationFrame` calls your function right before the browser's next screen repaint, about 60 times per second, and it pauses automatically in background tabs. Each frame advances a *simulated* clock:

```tsx
useEffect(() => {
  if (!simRunning || !maxMin) return
  let raf = 0, last = performance.now()
  let current = simMinRef.current ?? 0                 // resume from pause
  const tick = (now: number) => {
    const dt = Math.min(0.1, (now - last) / 1000)      // real seconds since last frame (capped)
    last = now
    current = Math.min(maxMin, current + (dt * maxMin) / SIM_SECONDS)   // 14 s for the slower van
    setSimMin(current)                                 // React re-renders with new van positions
    if (current >= maxMin) setSimRunning(false)
    else raf = requestAnimationFrame(tick)             // schedule the next frame
  }
  raf = requestAnimationFrame(tick)
  return () => cancelAnimationFrame(raf)               // cleanup on pause/unmount
}, [simRunning, maxMin])
```

Why it's built this way:

* **Time-based, not frame-based.** We advance by real elapsed seconds (`dt`), so the animation runs at the same speed on a 60 Hz laptop and a 120 Hz phone.
* **`Math.min(0.1, …)`** stops a huge jump if the tab was hidden and then returns.
* **Cleanup function.** Without `cancelAnimationFrame`, pausing would leave a loop running forever. That's a classic memory and CPU leak.

**Part 2: position from time (`lib/sim.ts`).** `vanAt(route, simMin)` answers "where is the van after *x* simulated minutes?":

1. Walk through the legs, adding up each leg's **traffic-aware** `time_min`, until reaching the leg the van is currently on. Fraction through the leg: `f = (simMin − legStart) / leg.time_min`.
2. Find the point at fraction `f` of that leg's **road polyline length**. `legsOf()` precomputes cumulative distances along each polyline, memoised in a `WeakMap`, and `along()` binary-searches them:

```ts
function along({ pts, cum }, f) {
  const target = f * cum[cum.length - 1]          // how far along this road, in km
  // binary search: find segment [lo, hi] with cum[lo] ≤ target < cum[hi]
  …
  return interpolate(pts[lo], pts[hi], t)         // smooth position between two road points
}
```

Because each leg takes its traffic-aware time, a van **visibly slows down** on congested legs. Because both vans share one clock, the race is fair. The **binary search** keeps each frame cheap: O(log *m*) for a leg with *m* road points, instead of scanning all of them 60 times a second.

#### 5f. Run it

```bash
npm run dev        # http://localhost:5173
npm run build      # type-check (tsc) + production bundle; must finish with zero errors
```

Finally, the root `start.sh` launches both servers at once, creating the venv and installing npm packages on the first run. Ctrl + C stops both.

✅ **Final checkpoint:**

* the map shows red and green routes on real roads
* the KPI cards show about 16.5 km and 76 min saved
* the header pill reads **FastAPI backend**
* **Simulate van dispatch** races the two vans

---

## 4. Hands-On Experiments and Viva/Presentation Q&A

### Experiment 1: Add a new permanent Bengaluru delivery stop

**Goal:** understand how data flows through every layer.

1. In `backend/optimizer.py`, append to `PRESET_STOPS`:

   ```python
   {"id": "s11", "name": "Girinagar", "lat": 12.9420, "lng": 77.5380},
   ```

2. Mirror it in `frontend/src/lib/data.ts` (the browser fallback has its own copy):

   ```ts
   { id: 's11', name: 'Girinagar', lat: 12.942, lng: 77.538 },
   ```

3. Run `pytest -q tests`. **One test now fails**: `test_presets_shape` expects exactly 10 stops. This is a good lesson in how tests encode assumptions. Update the test to expect 11.
4. Reload the app. Pin **11** appears. Watch where the optimizer slots it into the green route, and notice that the first solve takes a few seconds because the new stop set isn't cached yet.

**Questions to answer for yourself:**

* Did the savings percentage go up or down? Why?
* Where would a *driver* naturally put Girinagar, and where does the optimizer put it?

*Quicker alternative:* just **click the map** to add custom stops (C1, C2…) without touching code.

### Experiment 2: Tune the cooling schedule

**Goal:** see the exploration-versus-exploitation trade-off with your own eyes.

**Part A: a harder instance.** The 10-stop preset is solved within about 4 sweeps, so add 8–10 custom stops by clicking around the map first.

**Part B: in the UI**, vary one slider at a time and note what happens:

| Try | Watch |
|---|---|
| **Monte-Carlo steps** 20 → 400 → 2000 | Compute time grows roughly linearly. Does the final cost keep improving, or plateau? |
| **Initial tunneling field Γ₀** 0.1 → 3 → 10 | With Γ₀ = 0.1 the violet replica-mean line hugs the green line from the start (little exploration). With 10 it stays high for longer. |
| **Trotter slices** 2 → 12 → 32 | More replicas give a broader search but a slower run. |

**Part C: as a script** (more scientific). Run several seeds and compare averages:

```python
import optimizer as o, random, statistics as st
rng = random.Random(7)
stops = [{"id": f"x{i}", "name": f"x{i}", "lat": 12.88 + rng.random()*0.08,
          "lng": 77.47 + rng.random()*0.14} for i in range(40)]
for steps in (50, 200, 800):
    runs = [o.optimize(o.DEPOT, stops, None, True, {"mc_steps": steps, "seed": s}, use_osrm=False)
            for s in range(5)]
    sqa = [r["ortools"]["sqa_cost"] for r in runs]   # the annealer's own result, before the hybrid pick
    print(steps, "SQA mean", round(st.mean(sqa), 2), "best", round(min(sqa), 2),
          "| OR-Tools", runs[0]["ortools"]["cost"])
```

Sample output (40 stops, offline cost model):

```
50  SQA mean 269.54 best 264.12 | OR-Tools 259.851
200 SQA mean 266.13 best 259.85 | OR-Tools 259.851
800 SQA mean 261.63 best 259.85 | OR-Tools 259.851
```

> ⚠️ **Gotcha:** use `ortools.sqa_cost`, **not** `routes.quantum.cost`. The quantum route is the *hybrid* result. Whenever OR-Tools wins, `routes.quantum.cost` is OR-Tools' cost, and every row would print the same number, hiding the annealer's behaviour completely.

More sweeps means a lower average cost, and at 200+ sweeps the best seed reaches the OR-Tools solution. Plot mean cost against steps and you have a real **convergence study**, which is excellent material for a report.

### Experiment 3: Test the offline fallbacks

**Goal:** prove that the system degrades gracefully.

1. **OSRM off.** Restart the backend with the network disabled:

   ```bash
   QROUTE_OSRM=0 uvicorn main:app --reload --port 8000
   ```

   The Solver benchmark note now says *"OSRM unreachable — using the offline fallback…"*, the map legend says *Straight-line legs (offline)*, and the routes become straight lines. Compare the numbers: the Haversine model gives about 35% savings, versus 30% with real roads. **Why are they different?** (Hint: the 1.35 circuity factor is an average. Some real roads are much more winding than others.)
2. **Backend off.** Stop uvicorn entirely (Ctrl + C). Within about 10 s the header pill turns amber, **Browser fallback**, and every slider still works. The TypeScript solver in `lib/solver.ts` has taken over.
3. Restart the backend normally. The pill turns green again with no page refresh.

---

### Viva and judge Q&A: six questions you'll almost certainly get

**Q1. "Is this actually quantum computing?"**

> No, and we're careful to say so. It's **quantum-inspired**. We run Simulated Quantum Annealing on a classical CPU using the Path-Integral Monte Carlo method: the Suzuki–Trotter decomposition maps a quantum system with a transverse field onto P = 12 coupled classical replicas. We borrow the *tunnelling* behaviour, meaning replicas exploring independently while the field Γ is strong and then condensing as it decays, as a search strategy. The problem is formulated as a QUBO/Ising model, so the same formulation could be sent to a real quantum annealer, but our results come from classical simulation.

**Q2. "Why not just use greedy, or just use OR-Tools?"**

> Greedy is instant but myopic. It never revisits a choice, so it strands distant stops until the end. On our data it's 37% longer in distance than the best route (52.0 vs 38.1 km). On random 20–60-stop instances it was 14–27% above the best known solution, and our SQA cut that gap by 82–98%. OR-Tools is excellent, which is exactly why we use it as an **independent validator**. In our tests, OR-Tools with a 200 ms limit beat SQA on 60 stops while SQA beat it on 40, so they're complementary. The hybrid returns whichever is cheaper. SQA also gives us something OR-Tools doesn't: an interpretable, tunable search (Γ₀, replicas, traffic weight) whose QUBO form transfers to quantum hardware.

**Q3. "How do you know your route is actually good, or optimal?"**

> Three ways:
>
> 1. On the 10-stop preset, OR-Tools' Guided Local Search finds the **identical** route, a 0.00% gap.
> 2. With 10 stops there are 1,814,400 possible tours, few enough that brute force is feasible as a cross-check.
> 3. Our pytest suite asserts invariants on every run: each route starts and ends at the depot, visits every stop exactly once, the quantum cost is never worse than greedy or manual, and the best-cost curve never increases.
>
> All five seeds we tried converged to the same tour.

**Q4. "Your real road data is directional, with one-way streets. Why did you average it?"**

> Our 2-opt move reverses a segment of the route, and its O(1) delta formula assumes that reversing a leg doesn't change its cost. The replica-overlap term also compares **undirected** edges. Averaging A→B and B→A makes the instance symmetric, so both assumptions hold. The trade-off is that a leg's cost can be slightly off when the two directions differ a lot. The proper fix is an asymmetric-TSP formulation (directed edges, Or-opt-style moves that don't reverse, an "asymmetric" OR-Tools model). That's listed as future work.

**Q5. "What's the time complexity of your algorithm, and how does it scale?"**

> Building the cost model is O(N²) pairs, times the hotspot sampling. Each SQA sweep proposes 2n moves on each of P replicas, and each proposal's cost change is O(1) thanks to delta evaluation and set lookups. Applying an accepted move is O(n) (list reversal or re-insertion). So one sweep is O(P·n) evaluations plus O(P·n²) in the worst case for accepted moves, and the total is O(steps · P · n²) worst case. Measured: about 245 ms for 10 stops, 1.1 s for 40 and 1.8 s for 60 with 400 sweeps in pure Python. To scale, we'd use neighbour lists (only propose moves between nearby stops), run the replicas in parallel, and move the inner loop to Numba or Rust.

**Q6. "What does the transverse field Γ actually do in your code, and what happens if Γ₀ is too high or too low?"**

> Γ sets the replica coupling J⊥ = −(PT/2)·ln tanh(Γ/PT).
>
> * **Large Γ:** tanh ≈ 1, so J⊥ ≈ 0. The replicas are uncoupled and explore different routes freely, including uphill moves. That's the "tunnelling" phase.
> * **Γ decays:** J⊥ grows and rewards replicas for sharing edges, pulling them onto one consensus route.
>
> If Γ₀ is **too low**, the replicas are locked together from the start and the method degenerates into ordinary local search that can get stuck. If Γ₀ is **too high**, the search wastes most of its sweeps wandering randomly, and the cooling phase may be too short to settle. You can see both effects live: the violet "Mean of Trotter replicas" line in the convergence chart either hugs the green best line (Γ₀ too low) or stays high for most of the run (Γ₀ high). We use Γ₀ = 3 × the mean leg cost with an exponential decay to 0.001.

---

### Where to go next

* **Multiple vans (CVRP):** add vehicle capacity, and moves that swap stops *between* routes.
* **Delivery time windows:** penalise arriving outside a customer's slot.
* **Live traffic:** replace the Gaussian hotspot model with real speed data.
* **Read the source papers:**
  * Martoňák, Santoro & Tosatti, *"Quantum annealing of the traveling-salesman problem"*, Phys. Rev. E 70, 057701 (2004)
  * Lucas, *"Ising formulations of many NP problems"*, Frontiers in Physics 2:5 (2014)

> **Final advice:** in your presentation, the strongest thing you can do is show that you *understand the trade-offs*. Why a heuristic and not brute force; why validate with OR-Tools; what you simplified (symmetric matrix, synthetic congestion) and how you'd fix it. Examiners reward honesty and depth far more than buzzwords.
