from __future__ import annotations

import numpy as np
import pandas as pd

TRADING_DAYS = 252


def compute_returns(prices: pd.DataFrame) -> pd.DataFrame:
    return prices.pct_change().dropna(how="any")


def max_drawdown(cumulative_curve: pd.Series) -> float:
    peak = cumulative_curve.cummax()
    dd = (cumulative_curve - peak) / peak
    return float(dd.min())


def portfolio_stats(
    weights: list[float] | np.ndarray,
    mean_returns: pd.Series,
    cov_matrix: pd.DataFrame,
    risk_free_rate: float = 0.105,
) -> dict[str, float]:
    w = np.asarray(weights, dtype=float)
    w = w / w.sum()
    ann_return = float(np.dot(w, mean_returns.values) * TRADING_DAYS)
    ann_vol = float(np.sqrt(np.dot(w.T, np.dot(cov_matrix.values * TRADING_DAYS, w))))
    sharpe = (ann_return - risk_free_rate) / ann_vol if ann_vol > 0 else 0.0
    return {
        "return": ann_return,
        "volatility": ann_vol,
        "sharpe": float(sharpe),
    }


def correlation_matrix(returns: pd.DataFrame) -> pd.DataFrame:
    return returns.corr()