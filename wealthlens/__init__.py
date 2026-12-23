from .data import fetch_prices
from .metrics import compute_returns, correlation_matrix, max_drawdown, portfolio_stats
from .optimizer import efficient_frontier, optimize_sharpe, recommend_profiles, simulate_monte_carlo
from .report import generate_pdf_report, save_frontier_chart

__all__ = [
    "fetch_prices",
    "compute_returns",
    "correlation_matrix",
    "max_drawdown",
    "portfolio_stats",
    "optimize_sharpe",
    "efficient_frontier",
    "recommend_profiles",
    "simulate_monte_carlo",
    "generate_pdf_report",
    "save_frontier_chart",
]