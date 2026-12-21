from __future__ import annotations

from pathlib import Path

import matplotlib.pyplot as plt
import pandas as pd
from reportlab.lib.pagesizes import A4
from reportlab.pdfgen import canvas


def save_frontier_chart(mc_df: pd.DataFrame, output_path: Path) -> Path:
    output_path.parent.mkdir(parents=True, exist_ok=True)
    fig, ax = plt.subplots(figsize=(7, 4))
    sc = ax.scatter(
        mc_df["volatility"] * 100,
        mc_df["return"] * 100,
        c=mc_df["sharpe"],
        cmap="viridis",
        alpha=0.75,
        s=14,
    )
    plt.colorbar(sc, ax=ax, label="Sharpe")
    ax.set_title("Fronteira Eficiente (Simulacao Monte Carlo)")
    ax.set_xlabel("Volatilidade Anualizada (%)")
    ax.set_ylabel("Retorno Anualizado (%)")
    fig.tight_layout()
    fig.savefig(output_path, dpi=150)
    plt.close(fig)
    return output_path


def generate_pdf_report(
    output_pdf: Path,
    source: str,
    opt_result: dict[str, object],
    benchmark_dd: float,
    profiles: dict[str, dict[str, object]],
    chart_path: Path | None = None,
) -> Path:
    output_pdf.parent.mkdir(parents=True, exist_ok=True)
    c = canvas.Canvas(str(output_pdf), pagesize=A4)
    _, height = A4

    y = height - 50
    c.setFont("Helvetica-Bold", 16)
    c.drawString(50, y, "WealthLens - Relatorio de Carteira e Suitability")
    y -= 24

    c.setFont("Helvetica", 10)
    c.drawString(50, y, f"Fonte de dados: {source} | Drawdown max. benchmark: {benchmark_dd:.2%}")
    y -= 18
    c.drawString(
        50,
        y,
        f"Otimo Sharpe - Retorno: {opt_result['return']:.2%} | Vol: {opt_result['volatility']:.2%} | Sharpe: {opt_result['sharpe']:.2f}",
    )
    y -= 24

    c.setFont("Helvetica-Bold", 11)
    c.drawString(50, y, "Pesos Otimizados:")
    y -= 16
    c.setFont("Helvetica", 9.5)
    for asset, weight in opt_result["weights"].items():
        c.drawString(65, y, f"- {asset}: {weight:.2%}")
        y -= 14

    y -= 10
    c.setFont("Helvetica-Bold", 11)
    c.drawString(50, y, "Perfis de Suitability (ANCORD):")
    y -= 16
    c.setFont("Helvetica", 9.5)
    for name, info in profiles.items():
        c.drawString(
            65,
            y,
            f"- {name}: RF {info['alvo_renda_fixa_pct']}% / RV {info['alvo_renda_variavel_pct']}% - {info['suitability']}",
        )
        y -= 14

    if chart_path and chart_path.exists():
        y -= 12
        img_h = 210
        c.drawImage(str(chart_path), 50, max(50, y - img_h), width=480, height=img_h, preserveAspectRatio=True)

    c.save()
    return output_pdf