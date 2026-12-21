# WealthLens — Análise e Otimização de Carteiras (Wealth Management)

Projeto em Python voltado a **Wealth Management** e **suitability** (alinhado aos conceitos da certificação ANCORD), com coleta de preços históricos, cálculo de métricas de risco/retorno, otimização de Markowitz (fronteira eficiente), comparação contra benchmark, recomendação por perfil de investidor e geração de relatório em PDF.

## Funcionalidades
- Coleta de preços históricos via `yfinance` com fallback automático para dados sintéticos reproduzíveis (modo offline/demo).
- Cálculo de retorno anualizado, volatilidade anualizada, Sharpe ratio, drawdown máximo e matriz de correlação.
- Simulação Monte Carlo e otimização da fronteira eficiente (Markowitz via `scipy.optimize`).
- Alocação sugerida para perfis **Conservador**, **Moderado** e **Arrojado** com checagem de *suitability*.
- Exportação de relatório executivo em **PDF** (`reportlab`) e gráfico da fronteira eficiente em PNG.

## Como executar
```bash
pip install -r requirements.txt
python main.py --tickers PETR4.SA VALE3.SA ITUB4.SA BOVA11.SA --rf 0.105
pytest -v