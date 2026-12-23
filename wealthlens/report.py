from __future__ import annotations

from pathlib import Path

import matplotlib.pyplot as plt
import pandas as pd
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
from reportlab.lib.units import mm
from reportlab.platypus import Image, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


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
    ax.set_title("Fronteira Eficiente (Simulação Monte Carlo)")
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
    *,
    benchmark_name: str = "Índice de referência",
    profile_name: str | None = None,
    created_at: str | None = None,
) -> Path:
    """Generate a readable portfolio report for the CLI or a saved API run."""
    output_pdf.parent.mkdir(parents=True, exist_ok=True)
    styles = getSampleStyleSheet()
    styles.add(ParagraphStyle(
        name="WLTitle", parent=styles["Title"], fontName="Helvetica-Bold",
        fontSize=21, leading=25, textColor=colors.HexColor("#142b32"),
        alignment=0, spaceAfter=4,
    ))
    styles.add(ParagraphStyle(
        name="WLSub", parent=styles["Normal"], fontSize=9, leading=13,
        textColor=colors.HexColor("#67777d"), spaceAfter=12,
    ))
    styles.add(ParagraphStyle(
        name="WLSection", parent=styles["Heading2"], fontName="Helvetica-Bold",
        fontSize=11, leading=14, textColor=colors.HexColor("#193c43"),
        spaceBefore=12, spaceAfter=7,
    ))
    styles.add(ParagraphStyle(
        name="WLNote", parent=styles["Normal"], fontSize=8, leading=11,
        textColor=colors.HexColor("#637278"),
    ))

    created_label = created_at or "Data não informada"
    story = [
        Paragraph("WealthLens", styles["WLTitle"]),
        Paragraph("Relatório executivo de análise de carteira", styles["WLSub"]),
    ]

    details = [
        ["Execução", created_label, "Perfil", profile_name or "Análise de carteira"],
        ["Fonte dos preços", source, "Referência", benchmark_name],
    ]
    details_table = Table(details, colWidths=[28 * mm, 62 * mm, 22 * mm, 58 * mm])
    details_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#f1f5f4")),
        ("TEXTCOLOR", (0, 0), (0, -1), colors.HexColor("#486169")),
        ("TEXTCOLOR", (2, 0), (2, -1), colors.HexColor("#486169")),
        ("TEXTCOLOR", (1, 0), (1, -1), colors.HexColor("#17292f")),
        ("TEXTCOLOR", (3, 0), (3, -1), colors.HexColor("#17292f")),
        ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
        ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 8.5),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("LEFTPADDING", (0, 0), (-1, -1), 9),
        ("RIGHTPADDING", (0, 0), (-1, -1), 9),
        ("TOPPADDING", (0, 0), (-1, -1), 8),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 8),
        ("LINEBELOW", (0, 0), (-1, -2), 0.5, colors.HexColor("#dce5e3")),
    ]))
    story.extend([details_table, Paragraph("Indicadores", styles["WLSection"])])

    metrics = [
        ["Retorno anualizado", "Volatilidade anualizada", "Índice de Sharpe", f"Perda máxima · {benchmark_name}"],
        [
            f"{float(opt_result['return']):.2%}",
            f"{float(opt_result['volatility']):.2%}",
            f"{float(opt_result['sharpe']):.2f}",
            f"{benchmark_dd:.2%}",
        ],
    ]
    metrics_table = Table(metrics, colWidths=[42.5 * mm] * 4)
    metrics_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#e7efed")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor("#52666b")),
        ("TEXTCOLOR", (0, 1), (-1, 1), colors.HexColor("#15363c")),
        ("FONTNAME", (0, 1), (-1, 1), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 8),
        ("FONTSIZE", (0, 1), (-1, 1), 12),
        ("ALIGN", (0, 0), (-1, -1), "CENTER"),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 9),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 9),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#d9e3e0")),
    ]))
    story.extend([metrics_table, Paragraph("Alocação otimizada", styles["WLSection"])])

    allocation_rows = [["Ativo", "Peso na carteira"]]
    for asset, weight in sorted(
        dict(opt_result["weights"]).items(), key=lambda item: -float(item[1])
    ):
        allocation_rows.append([str(asset), f"{float(weight):.2%}"])
    allocation_table = Table(allocation_rows, colWidths=[120 * mm, 50 * mm], repeatRows=1)
    allocation_table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#193c43")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("ALIGN", (1, 1), (1, -1), "RIGHT"),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f6f8f7")]),
        ("TEXTCOLOR", (0, 1), (-1, -1), colors.HexColor("#20343a")),
        ("FONTSIZE", (0, 0), (-1, -1), 9),
        ("TOPPADDING", (0, 0), (-1, -1), 7),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 7),
        ("LINEBELOW", (0, 0), (-1, -1), 0.35, colors.HexColor("#e2e8e6")),
    ]))
    story.append(allocation_table)

    if profiles:
        story.append(Paragraph("Referências de suitability", styles["WLSection"]))
        profile_rows = [["Perfil", "Renda fixa", "Renda variável", "Enquadramento"]]
        for name, info in profiles.items():
            fixed_income = info.get("alvo_renda_fixa_pct", info.get("target_rf_pct", "—"))
            variable_income = info.get("alvo_renda_variavel_pct", info.get("target_rv_pct", "—"))
            profile_rows.append([
                str(name),
                f"{fixed_income}%" if fixed_income != "—" else "—",
                f"{variable_income}%" if variable_income != "—" else "—",
                str(info.get("suitability", "Referência do perfil")),
            ])
        profile_table = Table(profile_rows, colWidths=[42 * mm, 35 * mm, 35 * mm, 58 * mm], repeatRows=1)
        profile_table.setStyle(TableStyle([
            ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#e7efed")),
            ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
            ("TEXTCOLOR", (0, 0), (-1, -1), colors.HexColor("#31474d")),
            ("FONTSIZE", (0, 0), (-1, -1), 8),
            ("TOPPADDING", (0, 0), (-1, -1), 6),
            ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#dce5e3")),
        ]))
        story.append(profile_table)

    if chart_path and chart_path.exists():
        story.extend([Paragraph("Simulação de risco e retorno", styles["WLSection"]), Spacer(1, 2 * mm)])
        chart = Image(str(chart_path), width=160 * mm, height=91 * mm)
        chart.hAlign = "LEFT"
        story.append(chart)

    story.extend([
        Spacer(1, 7 * mm),
        Paragraph(
            "Este relatório apresenta resultados de análise quantitativa com base na fonte indicada. "
            "Estimativas e simulações não garantem resultados futuros e não constituem recomendação "
            "individual de investimento.",
            styles["WLNote"],
        ),
    ])
    document = SimpleDocTemplate(
        str(output_pdf), pagesize=A4, rightMargin=20 * mm, leftMargin=20 * mm,
        topMargin=17 * mm, bottomMargin=17 * mm,
        title="WealthLens - Relatório de análise de carteira",
        author="WealthLens",
    )
    document.build(story)
    return output_pdf
