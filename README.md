# WealthLens — Análise e Otimização de Carteiras (Wealth Management)

Projeto em Python voltado a **Wealth Management** e **suitability** (alinhado aos conceitos da certificação ANCORD), com coleta de preços históricos, cálculo de métricas de risco/retorno, otimização de Markowitz (fronteira eficiente), comparação contra benchmark, recomendação por perfil de investidor e geração de relatório em PDF.

## Funcionalidades
- Coleta de preços históricos via `yfinance` com fallback automático para dados sintéticos reproduzíveis (modo offline/demo).
- Cálculo de retorno anualizado, volatilidade anualizada, Sharpe ratio, drawdown máximo e matriz de correlação.
- Simulação Monte Carlo e otimização da fronteira eficiente (Markowitz via `scipy.optimize`).
- Alocação sugerida para perfis **Conservador**, **Moderado** e **Arrojado** com checagem de *suitability*.
- Exportação de relatório executivo em **PDF** (`reportlab`) e gráfico da fronteira eficiente em PNG.

## Estado dos dados de mercado

- `GET /api/status` informa os recursos de dados habilitados nesta instalação.
- `yfinance` é usado para obter séries históricas sob demanda; esta integração não habilita nem comprova cotações em tempo real.
- Se a fonte histórica não responder, a otimização pode usar séries sintéticas reproduzíveis. O resultado e o histórico identificam `synthetic_demo` ou `yfinance`.
- Cotações em tempo real exigem contrato, permissão de uso e credenciais de um provedor de market data. Sem isso, o WealthLens mostra explicitamente que o recurso não está configurado.

## Relatórios

- Após uma otimização, o painel permite baixar o relatório PDF executivo da execução atual ou de qualquer item do histórico.
- O relatório apresenta fonte dos dados, perfil, benchmark, retorno, volatilidade, Sharpe, perda máxima e pesos otimizados.

## Benchmarks e comparabilidade

- A perda máxima é calculada contra o benchmark escolhido (Ibovespa ou S&P 500), carregado junto dos preços dos ativos e excluído dos pesos da otimização.
- O benchmark fica registrado em cada execução e aparece no histórico, preservando a referência usada ao comparar resultados.

## Como executar
```bash
pip install -r requirements.txt
python main.py --tickers PETR4.SA VALE3.SA ITUB4.SA BOVA11.SA --rf 0.105
pytest -v
