from __future__ import annotations

import numpy as np
import pandas as pd

try:
    import yfinance as yf
except Exception:
    yf = None


def _synthetic_prices(tickers: list[str], periods: int = 504, seed: int = 42) -> pd.DataFrame:
    rng = np.random.default_rng(seed)
    dates = pd.bdate_range(end=pd.Timestamp.today().normalize(), periods=periods)
    data: dict[str, np.ndarray] = {}
    for i, ticker in enumerate(tickers):
        drift = 0.0004 + (i % 3) * 0.00015
        vol = 0.012 + (i % 4) * 0.003
        rets = rng.normal(drift, vol, size=periods)
        data[ticker] = 100.0 * np.cumprod(1.0 + rets)
    return pd.DataFrame(data, index=dates)


def fetch_prices(
    tickers: list[str],
    period: str = "2y",
    allow_synthetic_fallback: bool = True,
) -> tuple[pd.DataFrame, str]:
    """Baixa preços de fechamento ajustado via yfinance, com fallback sintético opcional."""
    if not tickers:
        raise ValueError("A lista de tickers não pode estar vazia.")

    if yf is not None:
        try:
            raw = yf.download(
                tickers,
                period=period,
                auto_adjust=True,
                progress=False,
                timeout=10,
            )
            if isinstance(raw, pd.DataFrame) and not raw.empty:
                close = raw["Close"] if "Close" in raw.columns else raw
                if isinstance(close, pd.Series):
                    close = close.to_frame(name=tickers[0])
                close = close.dropna(how="all").ffill().dropna()
                if not close.empty and len(close.columns) >= 2:
                    return close, "yfinance"
        except Exception:
            pass

    if allow_synthetic_fallback:
        return _synthetic_prices(tickers), "synthetic_demo"
    raise RuntimeError("Não foi possível obter preços históricos.")
