"""Curated instrument directory used by the portfolio selection interface.

This is an instrument master, not a quote feed. Prices and availability must
come from a configured market-data provider at runtime.
"""

from __future__ import annotations


INSTRUMENTS: tuple[dict[str, str], ...] = (
    {"symbol": "PETR4.SA", "name": "Petrobras PN", "company": "Petróleo Brasileiro S.A.", "market": "B3", "sector": "Energia", "currency": "BRL", "aliases": "petrobras petro óleo"},
    {"symbol": "VALE3.SA", "name": "Vale ON", "company": "Vale S.A.", "market": "B3", "sector": "Materiais básicos", "currency": "BRL", "aliases": "vale mineração minério"},
    {"symbol": "ITUB4.SA", "name": "Itaú Unibanco PN", "company": "Itaú Unibanco Holding S.A.", "market": "B3", "sector": "Financeiro", "currency": "BRL", "aliases": "itau banco"},
    {"symbol": "BBAS3.SA", "name": "Banco do Brasil ON", "company": "Banco do Brasil S.A.", "market": "B3", "sector": "Financeiro", "currency": "BRL", "aliases": "bb banco do brasil"},
    {"symbol": "BBDC4.SA", "name": "Bradesco PN", "company": "Banco Bradesco S.A.", "market": "B3", "sector": "Financeiro", "currency": "BRL", "aliases": "bradesco banco"},
    {"symbol": "SANB11.SA", "name": "Santander Brasil Unit", "company": "Banco Santander (Brasil) S.A.", "market": "B3", "sector": "Financeiro", "currency": "BRL", "aliases": "santander banco"},
    {"symbol": "B3SA3.SA", "name": "B3 ON", "company": "B3 S.A. — Brasil, Bolsa, Balcão", "market": "B3", "sector": "Financeiro", "currency": "BRL", "aliases": "bolsa b3sa"},
    {"symbol": "WEGE3.SA", "name": "WEG ON", "company": "WEG S.A.", "market": "B3", "sector": "Bens industriais", "currency": "BRL", "aliases": "weg indústria motores"},
    {"symbol": "ABEV3.SA", "name": "Ambev ON", "company": "Ambev S.A.", "market": "B3", "sector": "Consumo", "currency": "BRL", "aliases": "ambev bebidas"},
    {"symbol": "LREN3.SA", "name": "Lojas Renner ON", "company": "Lojas Renner S.A.", "market": "B3", "sector": "Consumo", "currency": "BRL", "aliases": "renner roupas varejo"},
    {"symbol": "ELET3.SA", "name": "Axia Energia ON", "company": "Axia Energia S.A.", "market": "B3", "sector": "Energia", "currency": "BRL", "aliases": "eletrobras energia"},
    {"symbol": "SUZB3.SA", "name": "Suzano ON", "company": "Suzano S.A.", "market": "B3", "sector": "Materiais básicos", "currency": "BRL", "aliases": "suzano papel celulose"},
    {"symbol": "PRIO3.SA", "name": "PRIO ON", "company": "PRIO S.A.", "market": "B3", "sector": "Energia", "currency": "BRL", "aliases": "prio petróleo"},
    {"symbol": "RADL3.SA", "name": "RD Saúde ON", "company": "RD Saúde S.A.", "market": "B3", "sector": "Saúde", "currency": "BRL", "aliases": "raia drogasil farmácia farmacia"},
    {"symbol": "BBSE3.SA", "name": "BB Seguridade ON", "company": "BB Seguridade Participações S.A.", "market": "B3", "sector": "Financeiro", "currency": "BRL", "aliases": "seguridade seguros"},
    {"symbol": "MGLU3.SA", "name": "Magazine Luiza ON", "company": "Magazine Luiza S.A.", "market": "B3", "sector": "Consumo", "currency": "BRL", "aliases": "magalu varejo"},
    {"symbol": "BOVA11.SA", "name": "iShares Ibovespa ETF", "company": "BlackRock Brasil Gestora de Investimentos Ltda.", "market": "B3", "sector": "ETF", "currency": "BRL", "aliases": "ibovespa bolsa índice index"},
    {"symbol": "IVVB11.SA", "name": "iShares S&P 500 BRL ETF", "company": "BlackRock Brasil Gestora de Investimentos Ltda.", "market": "B3", "sector": "ETF", "currency": "BRL", "aliases": "sp500 s&p 500 exterior estados unidos"},
    {"symbol": "AAPL", "name": "Apple", "company": "Apple Inc.", "market": "US", "sector": "Tecnologia", "currency": "USD", "aliases": "apple iphone"},
    {"symbol": "MSFT", "name": "Microsoft", "company": "Microsoft Corporation", "market": "US", "sector": "Tecnologia", "currency": "USD", "aliases": "microsoft windows azure"},
    {"symbol": "NVDA", "name": "NVIDIA", "company": "NVIDIA Corporation", "market": "US", "sector": "Tecnologia", "currency": "USD", "aliases": "nvidia chips semicondutores"},
    {"symbol": "AMZN", "name": "Amazon", "company": "Amazon.com, Inc.", "market": "US", "sector": "Consumo", "currency": "USD", "aliases": "amazon varejo nuvem aws"},
    {"symbol": "GOOGL", "name": "Alphabet Class A", "company": "Alphabet Inc.", "market": "US", "sector": "Tecnologia", "currency": "USD", "aliases": "google alphabet youtube"},
    {"symbol": "META", "name": "Meta Platforms", "company": "Meta Platforms, Inc.", "market": "US", "sector": "Tecnologia", "currency": "USD", "aliases": "meta facebook instagram"},
    {"symbol": "BRK-B", "name": "Berkshire Hathaway Class B", "company": "Berkshire Hathaway Inc.", "market": "US", "sector": "Financeiro", "currency": "USD", "aliases": "berkshire warren buffett"},
    {"symbol": "JPM", "name": "JPMorgan Chase", "company": "JPMorgan Chase & Co.", "market": "US", "sector": "Financeiro", "currency": "USD", "aliases": "jp morgan jpmorgan banco"},
    {"symbol": "V", "name": "Visa", "company": "Visa Inc.", "market": "US", "sector": "Financeiro", "currency": "USD", "aliases": "visa pagamentos"},
    {"symbol": "WMT", "name": "Walmart", "company": "Walmart Inc.", "market": "US", "sector": "Consumo", "currency": "USD", "aliases": "walmart varejo"},
    {"symbol": "TSLA", "name": "Tesla", "company": "Tesla, Inc.", "market": "US", "sector": "Consumo", "currency": "USD", "aliases": "tesla carros elétricos eletricos"},
    {"symbol": "SPY", "name": "SPDR S&P 500 ETF", "company": "State Street Global Advisors", "market": "US", "sector": "ETF", "currency": "USD", "aliases": "s&p 500 sp500 index índice"},
    {"symbol": "B5P211.SA", "name": "It Now IMA-B5 P2 ETF", "company": "Itaú Asset Management", "market": "B3", "sector": "Renda fixa", "currency": "BRL", "aliases": "tesouro ipca títulos públicos inflação b5p211"},
    {"symbol": "LFTS11.SA", "name": "Investo Teva Tesouro Selic ETF", "company": "Investo", "market": "B3", "sector": "Renda fixa", "currency": "BRL", "aliases": "tesouro selic pós fixado renda fixa lfts11"},
    {"symbol": "IMAB11.SA", "name": "It Now ID ETF IMA-B", "company": "Itaú Asset Management", "market": "B3", "sector": "Renda fixa", "currency": "BRL", "aliases": "tesouro ipca títulos públicos inflação imab11"},
    {"symbol": "BND", "name": "Vanguard Total Bond Market ETF", "company": "Vanguard", "market": "US", "sector": "Renda fixa", "currency": "USD", "aliases": "bonds treasury fixed income títulos"},
    {"symbol": "SHY", "name": "iShares 1-3 Year Treasury Bond ETF", "company": "BlackRock", "market": "US", "sector": "Renda fixa", "currency": "USD", "aliases": "treasury bonds curto prazo renda fixa"},
    {"symbol": "AGG", "name": "iShares Core U.S. Aggregate Bond ETF", "company": "BlackRock", "market": "US", "sector": "Renda fixa", "currency": "USD", "aliases": "bonds treasury fixed income títulos"},
)

REGION_BY_MARKET = {"B3": "Brasil", "US": "Estados Unidos"}


def instrument_metadata(symbol: str) -> dict[str, str] | None:
    normalized = symbol.strip().upper()
    for instrument in INSTRUMENTS:
        if instrument["symbol"] == normalized:
            return {
                key: value
                for key, value in {
                    **instrument,
                    "region": REGION_BY_MARKET[instrument["market"]],
                    "asset_class": (
                        "Renda Fixa"
                        if instrument["sector"] == "Renda fixa"
                        else "Renda Variável"
                    ),
                }.items()
                if key != "aliases"
            }
    return None


def summarize_portfolio(weights: dict[str, float]) -> dict[str, list[dict[str, str | float]]]:
    region_totals: dict[str, float] = {}
    class_totals: dict[str, float] = {}
    sector_totals: dict[str, float] = {}
    total = sum(max(0.0, float(weight)) for weight in weights.values())

    for symbol, raw_weight in weights.items():
        weight = max(0.0, float(raw_weight))
        metadata = instrument_metadata(symbol)
        if not metadata:
            region, asset_class, sector = "Não classificado", "Não classificado", "Não classificado"
        else:
            region = metadata["region"]
            asset_class = metadata["asset_class"]
            sector = metadata["sector"]
        region_totals[region] = region_totals.get(region, 0.0) + weight
        class_totals[asset_class] = class_totals.get(asset_class, 0.0) + weight
        sector_totals[sector] = sector_totals.get(sector, 0.0) + weight

    def rows(totals: dict[str, float]) -> list[dict[str, str | float]]:
        return [
            {"name": name, "weight": weight / total if total else 0.0}
            for name, weight in sorted(totals.items(), key=lambda item: -item[1])
        ]

    return {"regions": rows(region_totals), "asset_classes": rows(class_totals), "sectors": rows(sector_totals)}


def search_instruments(query: str = "", market: str = "B3", limit: int = 40) -> list[dict[str, str]]:
    """Search a small, curated directory by company, common name, ticker, or sector."""
    normalized_query = " ".join(query.casefold().split())
    normalized_market = market.upper()
    if normalized_market not in {"B3", "US", "ALL"}:
        raise ValueError("market must be B3, US, or ALL")

    matches = []
    for instrument in INSTRUMENTS:
        if normalized_market != "ALL" and instrument["market"] != normalized_market:
            continue
        searchable = " ".join(
            instrument[key]
            for key in ("symbol", "name", "company", "sector", "aliases")
        ).casefold()
        if normalized_query and not all(token in searchable for token in normalized_query.split()):
            continue
        matches.append({key: value for key, value in instrument.items() if key != "aliases"})
        if len(matches) >= max(1, min(limit, 100)):
            break
    return matches
