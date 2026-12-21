from __future__ import annotations

import argparse
from pathlib import Path

from wealthlens import (
    compute_returns,
    correlation_matrix,
    fetch_prices,
    generate_pdf_report,
    max_drawdown,
    optimize_sharpe,
    recommend_profiles,
    save_frontier_chart,
    simulate_monte_carlo,
)


def main() -> None:
    parser = argparse.ArgumentParser(description="WealthLens CLI")
    parser.add_argument(
        "--tickers",
        nargs="+",
        default=["PETR4.SA", "VALE3.SA", "ITUB4.SA", "BOVA11.SA"],
    )
    parser.add_argument("--rf", type=float, default=0.105)
    parser.add_argument("--out-dir", type=Path, default=Path("outputs"))
    args = parser.parse_args()

    prices, source = fetch_prices(args.tickers)
    returns = compute_returns(prices)
    mc = simulate_monte_carlo(returns, risk_free_rate=args.rf)
    opt = optimize_sharpe(returns, risk_free_rate=args.rf)
    profiles = recommend_profiles(list(prices.columns))

    bench_col = "^BVSP" if "^BVSP" in prices.columns else prices.columns[-1]
    bench_curve = prices[bench_col] / prices[bench_col].iloc[0]
    bench_dd = max_drawdown(bench_curve)

    chart_path = save_frontier_chart(mc, args.out_dir / "fronteira_eficiente.png")
    pdf_path = generate_pdf_report(
        args.out_dir / "wealthlens_report.pdf",
        source=source,
        opt_result=opt,
        benchmark_dd=bench_dd,
        profiles=profiles,
        chart_path=chart_path,
    )

    print(f"Concluido ({source}). Matriz de correlacao:")
    print(correlation_matrix(returns).round(2))
    print(f"PDF gerado em: {pdf_path}")


if __name__ == "__main__":
    main()