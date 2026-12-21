from __future__ import annotations

import numpy as np
import pandas as pd
from scipy.optimize import minimize

from .metrics import TRADING_DAYS


def simulate_monte_carlo(
    returns: pd.DataFrame,
    n_portfolios: int = 1500,
    risk_free_rate: float = 0.105,
    seed: int = 42,
) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    n_assets = returns.shape[1]
    mean_daily = returns.mean().values
    cov_daily = returns.cov().values

    rows = []
    for _ in range(n_portfolios):
        w = rng.random(n_assets)
        w /= w.sum()
        ret = float(np.dot(w, mean_daily) * TRADING_DAYS)
        vol = float(np.sqrt(np.dot(w.T, np.dot(cov_daily * TRADING_DAYS, w))))
        sharpe = (ret - risk_free_rate) / vol if vol > 0 else 0.0
        rows.append({"return": ret, "volatility": vol, "sharpe": sharpe})
    return pd.DataFrame(rows)


def optimize_sharpe(
    returns: pd.DataFrame,
    risk_free_rate: float = 0.105,
    max_weight: float = 0.60,
) -> dict[str, object]:
    n_assets = returns.shape[1]
    mean_daily = returns.mean().values
    cov_daily = returns.cov().values
    init_w = np.repeat(1.0 / n_assets, n_assets)
    bounds = tuple((0.0, max_weight) for _ in range(n_assets))
    constraints = [{"type": "eq", "fun": lambda w: np.sum(w) - 1.0}]

    def neg_sharpe(w: np.ndarray) -> float:
        ret = np.dot(w, mean_daily) * TRADING_DAYS
        vol = np.sqrt(np.dot(w.T, np.dot(cov_daily * TRADING_DAYS, w)))
        return -((ret - risk_free_rate) / vol) if vol > 0 else 1e6

    res = minimize(neg_sharpe, init_w, method="SLSQP", bounds=bounds, constraints=constraints)
    weights = res.x if res.success else init_w
    weights = np.clip(weights, 0, 1)
    weights /= weights.sum()

    ret = float(np.dot(weights, mean_daily) * TRADING_DAYS)
    vol = float(np.sqrt(np.dot(weights.T, np.dot(cov_daily * TRADING_DAYS, weights))))
    sharpe = (ret - risk_free_rate) / vol if vol > 0 else 0.0

    return {
        "weights": dict(zip(returns.columns, np.round(weights, 4))),
        "return": ret,
        "volatility": vol,
        "sharpe": float(sharpe),
    }


def recommend_profiles(tickers: list[str]) -> dict[str, dict[str, object]]:
    """Modelos ilustrativos de suitability (ANCORD) mapeados para os ativos informados."""
    n = len(tickers)
    equal = round(1.0 / n, 4)
    base_map = {t: equal for t in tickers}

    return {
        "Conservador": {
            "suitability": "Baixa tolerancia a risco; foco em preservacao de capital e liquidez.",
            "alvo_renda_fixa_pct": 75,
            "alvo_renda_variavel_pct": 25,
            "pesos_rv_relativos": base_map,
        },
        "Moderado": {
            "suitability": "Tolerancia moderada; equilibrio entre renda, protecao inflacionaria e crescimento.",
            "alvo_renda_fixa_pct": 50,
            "alvo_renda_variavel_pct": 50,
            "pesos_rv_relativos": base_map,
        },
        "Arrojado": {
            "suitability": "Alta tolerancia a volatilidade; horizonte longo e foco em acumulacao.",
            "alvo_renda_fixa_pct": 20,
            "alvo_renda_variavel_pct": 80,
            "pesos_rv_relativos": base_map,
        },
    }