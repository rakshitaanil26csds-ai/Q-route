# Q-Route Command Center: User Manual

A step-by-step guide to installing, running and operating the **Quantum-Inspired Traffic Route Optimizer** prototype. It is written for teammates, judges and evaluators. No prior knowledge of the code is needed.

---

## 1. System Prerequisites

| Requirement | Minimum | Tested with | How to check |
|---|---|---|---|
| **Operating system** | macOS 12+, or Linux (Ubuntu 20.04+). Windows 10/11 via **WSL2**, or natively using separate terminals (§2.3) | macOS (Apple M4) | – |
| **Python** | **3.10 or newer** (64-bit) | 3.14.5 | `python3 --version` |
| **Node.js** | **20.19+ or 22.12+** (required by Vite 8) | 24.19.0 | `node --version` |
| **npm** | 10+ (ships with Node) | 11.17.0 | `npm --version` |
| **Web browser** | Recent Chrome, Edge, Firefox or Safari | Chrome | – |
| **Disk space** | ≈ 600 MB (Python venv ≈ 250 MB including OR-Tools, `node_modules` ≈ 300 MB) | – | – |
| **Internet** | Needed once, to install packages. After that it is optional (see below). | – | – |

**What the internet is used for at run time**

* **Map tiles** come from OpenStreetMap. Without internet the map background is blank, but pins, routes and every number still work.
* **Real road distances and road-following route lines** come from the free public OSRM server. Without internet the app automatically switches to straight-line estimates and says so on screen (§2.4).

No API keys or accounts are needed.

---

## 2. Installation and Startup Guide

### 2.1 Get the project

Copy or clone the project folder, then open a terminal in it:

```bash
cd ~/quantum-route-optimizer/quantum-route-optimizer
```

You should see `backend/`, `frontend/`, `start.sh`, `README.md`, `PROJECT_REPORT.md` and this manual.

### 2.2 Option A: one command (macOS / Linux / WSL)

```bash
chmod +x start.sh      # only needed the first time
./start.sh
```

The first run does all of the setup automatically:

1. Creates a Python virtual environment in `backend/.venv` and installs `fastapi`, `uvicorn`, `ortools`, `numpy`, `pydantic`, `pytest` and `httpx`.
2. Runs `npm install` in `frontend/`.
3. Starts both servers.

The first run takes 1–3 minutes. Later runs start in a few seconds. When you see these lines, open the app:

```
▶ Backend  → http://localhost:8000  (docs: /docs)
▶ Frontend → http://localhost:5173
  ➜  Local:   http://localhost:5173/
INFO:     Uvicorn running on http://0.0.0.0:8000
```

| What | URL |
|---|---|
| **The app** | **http://localhost:5173** |
| Interactive API docs (Swagger) | http://localhost:8000/docs |
| Health check | http://localhost:8000/api/health (should show `{"status":"ok","ortools":true}`) |

Press **Ctrl + C** in that terminal to stop both servers.

### 2.3 Option B: two separate terminals (all platforms, including native Windows)

**Terminal 1: backend (port 8000)**

```bash
cd ~/quantum-route-optimizer/quantum-route-optimizer/backend
python3 -m venv .venv                    # first time only
source .venv/bin/activate                # Windows: .venv\Scripts\activate
pip install -r requirements.txt          # first time only
uvicorn main:app --reload --port 8000
```

Note that the folder is **`.venv`**, with a leading dot, not `venv`. `--reload` restarts the server automatically whenever you edit a backend file.

**Terminal 2: frontend (port 5173)**

```bash
cd ~/quantum-route-optimizer/quantum-route-optimizer/frontend
npm install                              # first time only
npm run dev
```

Then open **http://localhost:5173**. The frontend forwards every `/api/...` request to the backend on port 8000 automatically.

### 2.4 Verifying the installation (optional)

```bash
# Backend tests (11 tests; offline, no OSRM calls)
cd backend && .venv/bin/python -m pytest -q tests

# Frontend type-check + production build, and lint
cd ../frontend && npm run build && npm run lint

# Live optimisation call
curl -s localhost:8000/api/optimize -H 'content-type: application/json' -d '{}' | python3 -m json.tool | head -40
```

### 2.5 Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| `Address already in use` / `[Errno 48]` on port 8000 | Another backend is still running | `lsof -i :8000`, then `kill <PID>`. Or stop the other terminal with Ctrl + C. |
| `Port 5173 is in use` (with `start.sh`) | Another frontend is running. `start.sh` uses `--strictPort` on purpose so it never silently moves ports. | `lsof -i :5173`, then `kill <PID>` |
| Frontend opens on **5174** (Option B) | Port 5173 was busy, so Vite picked the next free port | Close the other dev server, or just use the URL Vite prints |
| `source: no such file or directory: venv/bin/activate` | Wrong folder name | Use `source .venv/bin/activate` |
| `pip install` fails on `ortools` | Python too old, or 32-bit Python | Install 64-bit Python 3.10+ and recreate `.venv` |
| `npm run dev` fails with a Node version error | Node is older than 20.19 | Install Node 22 LTS or newer |
| Header pill says **Browser fallback** | The frontend cannot reach the backend | Start the backend (§2.3) and check http://localhost:8000/api/health. The pill turns green within 10 s. Everything keeps working in the meantime using the in-browser solver. |
| Solver benchmark note says *"OSRM unreachable — using the offline fallback…"* and the map legend says *Straight-line legs (offline)* | The public OSRM server is offline, slow (> 6 s), rate-limiting you, or you have no internet | Nothing breaks: distances switch to straight-line × 1.35 estimates. It recovers automatically on the next optimisation once OSRM responds. |
| The first optimisation after adding a stop takes 2–4 s | The new stop set needs fresh road data from OSRM | Expected. Results are cached, so later slider changes on the same stops come back in about 0.3–0.5 s. |
| Map background is grey or blank | No internet for map tiles | Routes, pins and numbers still work. Connect to the internet for the street map. |

---

## 3. Dashboard and Map Walkthrough

When the page opens, it automatically optimises the built-in Bengaluru dataset: a depot at RNSIT, Channasandra plus 10 delivery stops, with peak traffic on. Within a few seconds every panel fills in.

### 3.1 Screen layout

```
┌───────────────────────────────────────────────────────────────────────────────────┐
│ Q-Route Command Center   [FastAPI backend] [Peak traffic ON] [Re-optimize]        │
│                                                        [Simulate van dispatch]    │
├───────────────────────────────────────────────────────────────────────────────────┤
│ Distance saved │ Time saved │ Fuel saved │ CO₂ reduced │ Compute time   ← KPI row │
├────────────────────────┬──────────────────────────────────────────────────────────┤
│ Manual driver sequence │                    [Overlay|Manual only|Optimized only]  │
│  ⋮ 1 (1) Uttarahalli ☑ │                                                          │
│  ⋮ 2 (2) Banashankari ☑│              LEAFLET MAP (Bengaluru)                     │
│  …                     │      red dashed = manual · green = optimized             │
├────────────────────────┤                                                          │
│ Quantum annealer       │  [legend]                                [Annealing…]    │
│ parameters (sliders)   │                                                          │
├────────────────────────┴───────────────────────────┬──────────────────────────────┤
│ Quantum annealing convergence (chart)              │ Solver benchmark (table)     │
├────────────────────────────────────────────────────┴──────────────────────────────┤
│ Itinerary comparison: Manual driver sequence  vs  Quantum-inspired optimized      │
└───────────────────────────────────────────────────────────────────────────────────┘
```

### 3.2 Header bar

| Control | What it does |
|---|---|
| **Status pill** | **FastAPI backend** (green): the Python server with OR-Tools is answering. **Browser fallback** (amber): the server is unreachable and the app is solving inside your browser instead (no OR-Tools check, straight-line distances). **Checking…** appears briefly on load. |
| **Peak traffic ON / OFF** | Switches Bengaluru peak-hour congestion on or off. When ON (orange), nine choke-point zones slow down any leg passing near them and appear on the map as orange circles. The route re-optimises automatically. |
| **Re-optimize** | Forces a fresh solve. You rarely need it, because every change already triggers a solve after 0.35 s. A spinner shows while solving. |
| **Simulate van dispatch** | Starts the two-van race (§3.6). While it runs, the button reads **Pause dispatch**; after a pause it reads **Resume dispatch**. |

### 3.3 KPI cards (top row)

Every card compares the **quantum-inspired optimized route** with the **manual driver route**.

| Card | Big number | Small print underneath |
|---|---|---|
| **Distance saved** | Kilometres saved, plus the percentage | Manual → optimized total km, e.g. `54.6 → 38.1 km` |
| **Time saved** | Minutes of driving saved (traffic-aware), plus the percentage | Manual → optimized drive time, e.g. `262 → 187 min drive` |
| **Fuel saved** | Litres of diesel saved per trip | Rupee value at ₹90/L, e.g. `≈ ₹235 per trip` |
| **CO₂ reduced** | Kilograms of CO₂ avoided per trip | Yearly estimate per van assuming 300 trips, e.g. `≈ 2.1 t/yr` |
| **Compute time** | Milliseconds the quantum-inspired solver took | `SQA · OR-Tools check NNN ms` when using the backend, or `SQA in browser (fallback)` |

With the default dataset and peak traffic ON, expect roughly **16.5 km (30%)**, **76 min (29%)**, **2.6 L**, **7.0 kg** and **≈ 250 ms**.

### 3.4 Managing stops: the *Manual driver sequence* panel

This list is **the order the driver would drive on their own**. It defines the red manual route. The optimizer ignores this order and finds its own (green).

| Action | How | Result |
|---|---|---|
| **Reorder the manual sequence** | Drag a row by its **⋮⋮ grip** and drop it on another row (the target turns green). Or hover a row and use the **▲ / ▼** arrows. | The red route and every saving update. The green route stays the same, because the optimizer doesn't depend on the driver's order. |
| **Turn a stop off / on** | Untick the **checkbox** on the right of its row, **or click the stop's pin on the map**. | A disabled stop turns grey and struck-through on the map and in the list, and is left out of both routes. You need at least 2 active stops, otherwise the app shows *"Enable at least 2 stops to optimize."* |
| **Add a custom stop** | **Click anywhere on the map.** | A cyan pin labelled **C1**, **C2**, … appears and is added to the end of the manual sequence. The app allows up to **30 stops** (*"Demo limit: 30 stops."*). The first solve with a new stop takes 2–4 s while road data is fetched. |
| **Delete a custom stop** | Hover its row and click the **🗑 bin** icon. | Removed completely. The 10 preset stops can't be deleted, only turned off. |
| **Reset Demo** | Click **reset demo** in the panel header. | Restores the 10 preset stops in their original order, removes custom stops, resets all sliders, and turns peak traffic back ON. |

**Reading a row:** `⋮⋮ 3 (3) Jayanagar 4th Block ☑`

* The grey number is the stop's position in the manual sequence, counting active stops only.
* The coloured badge is the map pin's label: indigo for preset stops, cyan for custom ones.

**Map pins**

| Pin | Meaning |
|---|---|
| Amber square **DEPOT** | Start and end point (RNSIT, Channasandra) |
| Indigo circle **1–10** | Preset delivery stops |
| Cyan circle **C1, C2…** | Your custom stops |
| Grey, struck-through | Disabled stop |

Hover a pin to see its full name and its position in the optimized route ("Optimized visit #4").

### 3.5 Peak traffic mode and solver sliders: *Quantum annealer parameters*

Every slider re-runs the optimizer 0.35 s after you let go. Click **defaults** in the panel header to restore all four.

| Slider | Range (default) | Plain-language meaning | What to expect when you move it |
|---|---|---|---|
| **Monte-Carlo steps (sweeps)** | 20–2000 (**400**) | How long the annealer "cools". Each sweep tries many route changes on every replica. | Higher means a longer run and a convergence chart stretched over more sweeps; Compute time rises roughly in proportion. The 10-stop preset is solved within the first few sweeps. Larger custom stop sets benefit more. |
| **Initial tunneling field Γ₀** | 0.1–10 (**3.0**) | The quantum "tunnelling" strength at the start. A high Γ₀ lets the search jump out of bad routes early; it then fades to zero. | In the convergence chart, a higher Γ₀ keeps the violet *replica mean* line high and spread out for longer before it collapses onto the green line. A very low Γ₀ behaves like plain local search. |
| **Traffic penalty weight** | 0–3× (**1.0×**) | How much the planner cares about congestion. **0** = shortest driving time and ignore jams. **1** = real congestion. **> 1** = avoid jams aggressively. | At high values the green route may get *longer* in km to stay out of the orange zones. ETAs and savings are always reported with real traffic, whatever you set here. |
| **Trotter slices (replicas P)** | 2–32 (**12**) | How many parallel copies of the route the quantum simulation keeps (imaginary-time slices). | More replicas mean a broader search and a slower run. |

**About "temperature":** the annealer also has a small temperature setting (default 0.02). It is fixed in this UI for stable demos. It can be changed through the API (`params.temperature` in `POST /api/optimize`, or from the Swagger page at http://localhost:8000/docs). In this method, Γ₀ is the main exploration control.

**Peak traffic mode** (header button) changes the map and the numbers:

* **ON:** orange congestion circles appear. Hover one to see its name and intensity, e.g. *"Nayandahalli Junction (Mysore Rd) · congestion intensity 100%"*. Legs near these zones get 1.4×–3× longer drive times.
* **OFF:** circles disappear, every leg uses normal city friction (×1.12), and drive times roughly halve.

### 3.6 Map view modes and *Simulate van dispatch*

**View filter** (top-right of the map):

| Button | Shows |
|---|---|
| **Overlay** | Both routes: **red dashed** = manual driver route, **solid green** = quantum-inspired route |
| **Manual only** | Only the red dashed route (and the red van) |
| **Optimized only** | Only the green route (and the green van) |

When road data is available, both routes follow real Bengaluru roads (Mysore Road, NICE Road, Kanakapura Road, the Outer Ring Road, …). The map legend (bottom-left) shows each route's total km and confirms *Road geometry: OSRM · © OpenStreetMap*. When OSRM is unavailable it says *Straight-line legs (offline)* instead.

**Running the dispatch animation**

1. Click **Simulate van dispatch** in the header.
2. Two vans leave the depot at the same moment and drive along their road routes:
   * a red **M** van on the manual route
   * a green **Q** van on the optimized route

   Each van's speed changes leg by leg according to traffic, so it visibly slows down through congested zones.
3. A **Live dispatch** panel (top-left of the map) shows:
   * a shared clock (`T+NN min`)
   * for each van: kilometres driven, stops completed (e.g. `6/10`) and a progress bar
4. When the green van gets back to the depot, the panel reads *"Quantum van is back at depot. Manual van still has NN min to go."* When both have finished it reads *"Quantum van returned NN min earlier and drove NN km less."*

The slower van always takes about **14 seconds** of real time. You can **Pause dispatch** and **Resume dispatch** at any point. Clicking the button after the race has finished replays it. Any change that re-optimises the route (stops, sliders, peak traffic) resets the animation.

### 3.7 Lower panels

**Quantum annealing convergence (chart)**

| Element | Meaning |
|---|---|
| **Green line, "Best tour (all replicas)"** | The cheapest route found so far. It only ever goes down. |
| **Violet line, "Mean of Trotter replicas"** | The average route cost across the parallel replicas. It starts high and scattered (quantum exploration) and collapses onto the green line as the tunnelling field fades. |
| **Dashed grey line, "Greedy baseline"** | The cost of the simple nearest-neighbour route, for comparison |

The x-axis is Monte-Carlo sweeps, with the tunnelling field Γ decaying to the right. The y-axis is traffic-weighted minutes. **Hover** over the chart to read a sweep's best cost, replica mean, Γ and J⊥ (replica coupling strength).

**Solver benchmark**

* One row each for **Manual (driver)**, **Greedy nearest-neighbour** and **Quantum-inspired SQA**, with km, minutes, fuel (L), CO₂ (kg) and solve time (ms).
* **vs greedy heuristic:** how much better the quantum-inspired route is than the textbook heuristic.
* **Google OR-Tools validation:**
  * **✓ matches GLS optimum** means Google's industrial solver found the same route.
  * Otherwise it shows the gap in %. If OR-Tools found a better route, the label adds *"OR-Tools route used"*.
  * It shows *offline (browser mode)* when the backend isn't reachable.
* The note underneath states which road data was used: real OSRM road distances, or the offline fallback.

**Itinerary comparison**

The two routes side by side, leg by leg: *Manual driver sequence* (red) and *Quantum-inspired optimized* (green). Each row shows:

* from → to
* leg distance in km
* drive time in minutes
* a traffic badge:

| Badge | Congestion factor |
|---|---|
| **Free** | below ×1.6 |
| **Slow** | ×1.6 – ×2.2 |
| **Heavy** | ×2.2 or more |

Hover a row to see the full stop names.

---

## 4. Two-Minute Live Judge Demo Script

**Before judges arrive:**

* Run `./start.sh`.
* Open http://localhost:5173 and leave it on the default view. This also warms the road-data cache, so every later action responds quickly.
* Make sure the status pill says **FastAPI backend** and **Peak traffic ON** is orange.
* Zoom the browser so the map and KPI row are both visible.

| Time | Click / do | Say (suggested) |
|---|---|---|
| **0:00 – 0:20** | Nothing. Point at the map in **Overlay** mode, then at the KPI row. | "A delivery van leaves RNSIT and drops at 10 South/West Bengaluru localities. The **red dashed** line is the driver's habitual order. Note it crossing from Jayanagar all the way to Kengeri. The **green** line is our quantum-inspired route on real roads. It saves **30% of the distance, 76 minutes, 2.6 litres of diesel and 7 kg of CO₂ on a single trip**, computed in about a quarter of a second." |
| **0:20 – 0:50** | Click **Simulate van dispatch**. | "Both vans leave together at peak hour. Watch the red van crawl through the Banashankari and Jayanagar junctions…" Wait until the panel shows *"Quantum van is back at depot. Manual van still has … min to go."* "Our van is already home while the driver is still out." |
| **0:50 – 1:10** | Scroll to **Quantum annealing convergence**. Move the **Initial tunneling field Γ₀** slider from 3.0 to about 8, then back. | "This is simulated quantum annealing. Twelve replicas of the route, coupled like imaginary-time slices of a quantum system. A strong tunnelling field lets them escape local traffic traps; as it fades, the **violet** replica mean collapses onto the **green** best route." Point at the **Solver benchmark**: "Google OR-Tools independently confirms it: **✓ matches GLS optimum**." |
| **1:10 – 1:30** | Click **Peak traffic OFF**, then **Peak traffic ON** again. | "It's traffic-aware. With peak traffic on, the congestion zones appear and the optimizer reorders stops around the Banashankari and Jayanagar junctions. It will even accept a slightly longer route to dodge a jam." |
| **1:30 – 1:50** | **Click an empty spot on the map** to add stop **C1**. Then untick one stop in the **Manual driver sequence** list. | "Dispatchers can add a last-minute order or cancel one. It re-plans on real roads in about a second." (The first solve with a new stop takes 2–4 s while road data loads.) |
| **1:50 – 2:00** | Click **Optimized only**. | "Same engine, any city, any fleet. The QUBO formulation behind it can run on quantum hardware as that matures. Next steps are multi-van fleets, delivery time windows and live traffic feeds." |

**Backup plan:** if the venue Wi-Fi drops, the app keeps working.

* The map background may go blank, but the routes switch to straight-line estimates and the panel says so.
* If the backend stops, the status pill shows **Browser fallback** and the in-browser solver takes over.

To return to a clean state between judges, click **reset demo**.
