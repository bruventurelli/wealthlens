from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from database import PortfolioAllocation, PortfolioRun, SuitabilityProfile, get_session
from wealthlens.instruments import search_instruments
from wealthlens import (
    compute_returns,
    correlation_matrix,
    efficient_frontier,
    fetch_prices,
    max_drawdown,
    optimize_sharpe,
    simulate_monte_carlo,
)

app = FastAPI(title="WealthLens API", version="2.0.0")
STATIC_DIR = Path(__file__).parent / "static"
app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


class OptimizeRequest(BaseModel):
    tickers: list[str] = Field(default=["PETR4.SA", "VALE3.SA", "ITUB4.SA", "BOVA11.SA"])
    risk_free_rate: float = Field(default=0.105, ge=0.0, le=1.0)
    profile_name: str = Field(default="Moderado")


@app.get("/")
def serve_index() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/api/profiles")
def list_profiles() -> list[dict]:
    session = get_session()
    try:
        rows = session.query(SuitabilityProfile).all()
        return [
            {
                "id": p.id,
                "name": p.name,
                "description": p.description,
                "target_rf_pct": p.target_rf_pct,
                "target_rv_pct": p.target_rv_pct,
            }
            for p in rows
        ]
    finally:
        session.close()


@app.get("/api/instruments")
def list_instruments(q: str = "", market: str = "B3", limit: int = 40) -> dict:
    """Search the curated instrument directory; prices are provided separately."""
    try:
        items = search_instruments(q, market, limit)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error

    return {
        "items": items,
        "quote_feed": {
            "status": "not_configured",
            "message": "Catalogo de ativos sem cotacoes; conecte um provedor de market data.",
        },
    }


@app.post("/api/optimize")
def run_optimization(payload: OptimizeRequest) -> dict:
    tickers = [t.strip().upper() for t in payload.tickers if t.strip()]
    if len(tickers) < 2:
        raise HTTPException(status_code=400, detail="Informe pelo menos 2 ativos.")

    prices, source = fetch_prices(tickers)
    returns = compute_returns(prices)
    mc = simulate_monte_carlo(returns, n_portfolios=600, risk_free_rate=payload.risk_free_rate)
    frontier = efficient_frontier(returns)
    opt = optimize_sharpe(returns, risk_free_rate=payload.risk_free_rate)

    bench_col = "^BVSP" if "^BVSP" in prices.columns else prices.columns[-1]
    bench_dd = max_drawdown(prices[bench_col] / prices[bench_col].iloc[0])

    session = get_session()
    try:
        profile = (
            session.query(SuitabilityProfile)
            .filter_by(name=payload.profile_name)
            .first()
        )
        if not profile:
            profile = session.query(SuitabilityProfile).first()

        run = PortfolioRun(
            data_source=source,
            risk_free_rate=payload.risk_free_rate,
            expected_return=float(opt["return"]),
            volatility=float(opt["volatility"]),
            sharpe_ratio=float(opt["sharpe"]),
            benchmark_drawdown=float(bench_dd),
            profile_id=profile.id,
        )
        for asset, weight in opt["weights"].items():
            run.allocations.append(PortfolioAllocation(ticker=asset, weight=float(weight)))

        session.add(run)
        session.commit()
        session.refresh(run)

        return {
            "id": run.id,
            "source": source,
            "profile": {
                "name": profile.name,
                "description": profile.description,
                "target_rf_pct": profile.target_rf_pct,
                "target_rv_pct": profile.target_rv_pct,
            },
            "metrics": {
                "expected_return": opt["return"],
                "volatility": opt["volatility"],
                "sharpe": opt["sharpe"],
                "benchmark_drawdown": bench_dd,
            },
            "weights": opt["weights"],
            "correlation": correlation_matrix(returns).round(3).to_dict(),
            "frontier_points": frontier,
            "monte_carlo_points": mc.round(4).to_dict(orient="records"),
        }
    finally:
        session.close()


@app.get("/api/history")
def list_history(limit: int = 10) -> list[dict]:
    session = get_session()
    try:
        runs = (
            session.query(PortfolioRun)
            .order_by(PortfolioRun.id.desc())
            .limit(limit)
            .all()
        )
        return [
            {
                "id": r.id,
                "created_at": r.created_at.strftime("%Y-%m-%d %H:%M"),
                "profile": r.profile.name,
                "source": r.data_source,
                "expected_return": r.expected_return,
                "volatility": r.volatility,
                "sharpe": r.sharpe_ratio,
                "allocations": {a.ticker: a.weight for a in r.allocations},
            }
            for r in runs
        ]
    finally:
        session.close()