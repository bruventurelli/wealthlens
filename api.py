
from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
import shutil
import tempfile
from typing import Literal

from fastapi import FastAPI, HTTPException
import pandas as pd
from fastapi.responses import FileResponse
from starlette.background import BackgroundTask
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from database import PortfolioAllocation, PortfolioRun, SuitabilityProfile, get_session
from wealthlens import (
    compute_returns,
    correlation_matrix,
    efficient_frontier,
    fetch_prices,
    generate_pdf_report,
    max_drawdown,
    optimize_sharpe,
    simulate_monte_carlo,
)
from wealthlens.instruments import search_instruments, summarize_portfolio
from wealthlens.data import market_data_status

app = FastAPI(title="WealthLens API", version="2.0.0")

DOCS_DIR = Path(__file__).parent / "docs"

app.mount(
    "/static",
    StaticFiles(directory=str(DOCS_DIR)),
    name="static",
)


class OptimizeRequest(BaseModel):
    tickers: list[str] = Field(
        default=["PETR4.SA", "VALE3.SA", "ITUB4.SA", "BOVA11.SA"]
    )
    risk_free_rate: float = Field(default=0.105, ge=0.0, le=1.0)
    profile_name: str = Field(default="Moderado")
    benchmark_symbol: Literal["^BVSP", "^GSPC"] = "^BVSP"


BENCHMARK_NAMES = {"^BVSP": "Ibovespa", "^GSPC": "S&P 500"}


@app.get("/")
def serve_index() -> FileResponse:
    return FileResponse(DOCS_DIR / "index.html")


@app.get("/api/status")
def get_status() -> dict:
    return {
        "api": "available",
        "checked_at": datetime.now(timezone.utc).isoformat(),
        "market_data": market_data_status(),
    }


@app.get("/api/profiles")
def list_profiles() -> list[dict]:
    session = get_session()

    try:
        rows = session.query(SuitabilityProfile).all()

        return [
            {
                "id": profile.id,
                "name": profile.name,
                "description": profile.description,
                "target_rf_pct": profile.target_rf_pct,
                "target_rv_pct": profile.target_rv_pct,
            }
            for profile in rows
        ]

    finally:
        session.close()


@app.get("/api/instruments")
def list_instruments(q: str = "", market: str = "B3", limit: int = 40) -> dict:
    """Search the curated instrument directory; this endpoint does not quote prices."""
    try:
        items = search_instruments(q, market, limit)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error)) from error

    return {
        "items": items,
        "quote_feed": {
            "status": "not_configured",
            "message": "O catálogo não inclui cotações. Conecte um provedor de market data.",
        },
    }


@app.post("/api/optimize")
def run_optimization(payload: OptimizeRequest) -> dict:
    tickers = [
        ticker.strip().upper()
        for ticker in payload.tickers
        if ticker.strip()
    ]

    if len(tickers) < 2:
        raise HTTPException(
            status_code=400,
            detail="Informe pelo menos 2 ativos.",
        )

    tickers = list(dict.fromkeys(tickers))
    requested_symbols = list(dict.fromkeys([*tickers, payload.benchmark_symbol]))
    prices, source = fetch_prices(requested_symbols)

    asset_prices = prices[tickers]
    returns = compute_returns(asset_prices)

    monte_carlo = simulate_monte_carlo(
        returns,
        n_portfolios=600,
        risk_free_rate=payload.risk_free_rate,
    )

    frontier = efficient_frontier(returns)

    optimized = optimize_sharpe(
        returns,
        risk_free_rate=payload.risk_free_rate,
    )

    benchmark_drawdown = max_drawdown(
        prices[payload.benchmark_symbol] / prices[payload.benchmark_symbol].iloc[0]
    )
    benchmark_prices = (
        prices[payload.benchmark_symbol]
        .reindex(returns.index)
        .ffill()
        .dropna()
    )
    aligned_returns = returns.loc[benchmark_prices.index]
    portfolio_weights = pd.Series(optimized["weights"], dtype=float)
    portfolio_daily_returns = (
        aligned_returns[portfolio_weights.index]
        .mul(portfolio_weights, axis=1)
        .sum(axis=1)
    )
    portfolio_curve = (1.0 + portfolio_daily_returns).cumprod() * 100.0
    portfolio_curve = pd.concat(
        [pd.Series([100.0], index=prices.index[:1]), portfolio_curve]
    )
    benchmark_curve = benchmark_prices / benchmark_prices.iloc[0] * 100.0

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
            expected_return=float(optimized["return"]),
            volatility=float(optimized["volatility"]),
            sharpe_ratio=float(optimized["sharpe"]),
            benchmark_drawdown=float(benchmark_drawdown),
            benchmark_symbol=payload.benchmark_symbol,
            profile_id=profile.id,
        )

        for asset, weight in optimized["weights"].items():
            run.allocations.append(
                PortfolioAllocation(
                    ticker=asset,
                    weight=float(weight),
                )
            )

        session.add(run)
        session.commit()
        session.refresh(run)

        return {
            "id": run.id,
            "source": source,
            "benchmark": {
                "symbol": payload.benchmark_symbol,
                "name": BENCHMARK_NAMES[payload.benchmark_symbol],
            },
            "profile": {
                "name": profile.name,
                "description": profile.description,
                "target_rf_pct": profile.target_rf_pct,
                "target_rv_pct": profile.target_rv_pct,
            },
            "metrics": {
                "expected_return": optimized["return"],
                "volatility": optimized["volatility"],
                "sharpe": optimized["sharpe"],
                "benchmark_drawdown": benchmark_drawdown,
            },
            "weights": optimized["weights"],
            "exposure": summarize_portfolio(optimized["weights"]),
            "performance": {
                "dates": [date.strftime("%Y-%m-%d") for date in portfolio_curve.index],
                "portfolio_index": [float(value) for value in portfolio_curve.to_numpy()],
                "benchmark_index": [
                    float(value)
                    for value in benchmark_curve.reindex(portfolio_curve.index)
                    .ffill()
                    .to_numpy()
                ],
                "benchmark_name": BENCHMARK_NAMES[payload.benchmark_symbol],
            },
            "correlation": correlation_matrix(returns)
            .round(3)
            .to_dict(),
            "frontier_points": frontier,
            "monte_carlo_points": monte_carlo.round(4).to_dict(
                orient="records"
            ),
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
                "id": run.id,
                "created_at": run.created_at.strftime("%Y-%m-%d %H:%M"),
                "profile": run.profile.name,
                "source": run.data_source,
                "benchmark_symbol": run.benchmark_symbol,
                "expected_return": run.expected_return,
                "volatility": run.volatility,
                "sharpe": run.sharpe_ratio,
                "allocations": {
                    allocation.ticker: allocation.weight
                    for allocation in run.allocations
                },
            }
            for run in runs
        ]

    finally:
        session.close()


@app.get("/api/history/{run_id}/report.pdf")
def download_run_report(run_id: int) -> FileResponse:
    session = get_session()
    report_dir: str | None = None

    try:
        run = session.query(PortfolioRun).filter_by(id=run_id).first()
        if not run:
            raise HTTPException(status_code=404, detail="Execução não encontrada.")

        report_dir = tempfile.mkdtemp(prefix="wealthlens-report-")
        report_path = Path(report_dir) / f"wealthlens-carteira-{run.id}.pdf"
        benchmark_symbol = run.benchmark_symbol
        benchmark_name = BENCHMARK_NAMES.get(benchmark_symbol, "Índice de referência")
        weights = {
            allocation.ticker: allocation.weight
            for allocation in run.allocations
        }
        profile = run.profile
        profile_data = {
            profile.name: {
                "target_rf_pct": profile.target_rf_pct,
                "target_rv_pct": profile.target_rv_pct,
                "suitability": "Perfil selecionado na execução",
            }
        }
        generate_pdf_report(
            report_path,
            source=run.data_source,
            opt_result={
                "return": run.expected_return,
                "volatility": run.volatility,
                "sharpe": run.sharpe_ratio,
                "weights": weights,
            },
            benchmark_dd=run.benchmark_drawdown,
            profiles=profile_data,
            benchmark_name=benchmark_name,
            profile_name=profile.name,
            created_at=run.created_at.strftime("%Y-%m-%d %H:%M UTC"),
        )
        return FileResponse(
            report_path,
            media_type="application/pdf",
            filename=report_path.name,
            background=BackgroundTask(shutil.rmtree, report_dir, ignore_errors=True),
        )
    except HTTPException:
        if report_dir:
            shutil.rmtree(report_dir, ignore_errors=True)
        raise
    except Exception as error:
        if report_dir:
            shutil.rmtree(report_dir, ignore_errors=True)
        raise HTTPException(status_code=500, detail="Não foi possível gerar o relatório PDF.") from error
    finally:
        session.close()
