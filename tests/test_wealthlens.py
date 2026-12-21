import numpy as np
import pandas as pd

from wealthlens.metrics import compute_returns, max_drawdown, portfolio_stats
from wealthlens.optimizer import optimize_sharpe, recommend_profiles


def test_metrics_and_optimizer():
    idx = pd.bdate_range("2025-01-01", periods=120)
    prices = pd.DataFrame(
        {
            "A": 100 * np.cumprod(1 + np.full(120, 0.0008)),
            "B": 100 * np.cumprod(1 + np.full(120, 0.0005)),
            "C": 100 * np.cumprod(1 + np.full(120, 0.0003)),
        },
        index=idx,
    )
    rets = compute_returns(prices)
    assert rets.shape == (119, 3)

    opt = optimize_sharpe(rets, risk_free_rate=0.05)
    assert abs(sum(opt["weights"].values()) - 1.0) < 1e-3

    curve = pd.Series([100, 120, 90, 110])
    assert abs(max_drawdown(curve) - (-0.25)) < 1e-9

    stats = portfolio_stats([0.5, 0.3, 0.2], rets.mean(), rets.cov(), risk_free_rate=0.05)
    assert stats["volatility"] >= 0.0

    profiles = recommend_profiles(["A", "B", "C"])
    assert set(profiles.keys()) == {"Conservador", "Moderado", "Arrojado"}