"""FastAPI service for the quantum-inspired traffic route optimizer."""

from __future__ import annotations

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

import optimizer as opt

app = FastAPI(
    title="Quantum-Inspired Traffic Route Optimizer",
    version="1.0.0",
    description="Simulated Quantum Annealing + OR-Tools hybrid for traffic-aware delivery routing in Bengaluru.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


class Point(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    name: str = Field(default="Stop", max_length=120)
    lat: float = Field(ge=-90, le=90)
    lng: float = Field(ge=-180, le=180)


class SolverParams(BaseModel):
    mc_steps: int = Field(default=opt.DEFAULT_PARAMS["mc_steps"], ge=10, le=5000)
    gamma0: float = Field(default=opt.DEFAULT_PARAMS["gamma0"], gt=0, le=50)
    traffic_weight: float = Field(default=opt.DEFAULT_PARAMS["traffic_weight"], ge=0, le=5)
    trotter_slices: int = Field(default=opt.DEFAULT_PARAMS["trotter_slices"], ge=2, le=64)
    temperature: float = Field(default=opt.DEFAULT_PARAMS["temperature"], gt=0, le=5)
    seed: int = Field(default=opt.DEFAULT_PARAMS["seed"])
    ortools_time_ms: int = Field(default=opt.DEFAULT_PARAMS["ortools_time_ms"], ge=50, le=5000)


class OptimizeRequest(BaseModel):
    depot: Point = Field(default_factory=lambda: Point(**opt.DEPOT))
    stops: list[Point] = Field(default_factory=lambda: [Point(**s) for s in opt.PRESET_STOPS])
    manual_order: list[str] | None = None
    peak_traffic: bool = True
    params: SolverParams = Field(default_factory=SolverParams)


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "ortools": opt.ORTOOLS_AVAILABLE}


@app.get("/api/presets")
def presets() -> dict:
    return {
        "city": "Bengaluru (South/West)",
        "depot": opt.DEPOT,
        "stops": opt.PRESET_STOPS,
        "manual_order": [s["id"] for s in opt.PRESET_STOPS],
        "hotspots": opt.HOTSPOTS,
        "defaults": opt.DEFAULT_PARAMS,
        "constants": {
            "road_circuity": opt.ROAD_CIRCUITY,
            "free_flow_kmph": opt.FREE_FLOW_KMPH,
            "van_kmpl": opt.VAN_KMPL,
            "co2_kg_per_l": opt.CO2_KG_PER_L,
        },
    }


@app.post("/api/optimize")
def optimize(req: OptimizeRequest) -> dict:
    if len(req.stops) < 2:
        raise HTTPException(status_code=422, detail="Provide at least 2 active stops.")
    if len(req.stops) > 60:
        raise HTTPException(status_code=422, detail="At most 60 stops are supported in the demo.")
    try:
        return opt.optimize(
            depot=req.depot.model_dump(),
            stops=[s.model_dump() for s in req.stops],
            manual_order=req.manual_order,
            peak_traffic=req.peak_traffic,
            params=req.params.model_dump(),
        )
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


if __name__ == "__main__":
    import uvicorn

    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=False)
