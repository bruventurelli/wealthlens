(() => {
  const tickerInput = document.getElementById("tickers");
  const field = tickerInput?.closest(".field");
  if (!tickerInput || !field) return;

  const selected = new Map(
    tickerInput.value
      .split(",")
      .map((symbol) => symbol.trim().toUpperCase())
      .filter(Boolean)
      .map((symbol) => [symbol, { symbol, name: symbol, company: "" }]),
  );

  const root = document.createElement("div");
  root.className = "instrument-picker";
  root.innerHTML = `
    <div class="instrument-picker-controls">
      <label class="instrument-search-label">
        <span class="visually-hidden">Buscar empresa, fundo ou código</span>
        <input class="instrument-search" type="search" autocomplete="off"
          placeholder="Buscar por empresa, fundo ou código" aria-controls="instrument-results" aria-expanded="false">
      </label>
      <label class="instrument-market-label">
        <span class="visually-hidden">Mercado</span>
        <select class="instrument-market" aria-label="Mercado">
          <option value="B3">B3 · Brasil</option>
          <option value="US">EUA</option>
          <option value="ALL">Todos</option>
        </select>
      </label>
    </div>
    <div class="instrument-results" id="instrument-results" role="listbox" aria-label="Instrumentos encontrados" hidden></div>
    <div class="instrument-selection-label">Ativos selecionados <span class="instrument-selection-count"></span></div>
    <div class="instrument-chips" aria-live="polite"></div>
    <p class="instrument-data-note">Catálogo de instrumentos. Cotações dependem da conexão com um provedor de dados.</p>
    <p class="instrument-picker-status" role="status" aria-live="polite"></p>
  `;
  tickerInput.insertAdjacentElement("afterend", root);
  tickerInput.type = "hidden";
  const helper = field.querySelector("small");
  if (helper) helper.textContent = "Escolha empresas pelo nome; o código de mercado fica associado à seleção.";

  const search = root.querySelector(".instrument-search");
  const market = root.querySelector(".instrument-market");
  const results = root.querySelector(".instrument-results");
  const chips = root.querySelector(".instrument-chips");
  const status = root.querySelector(".instrument-picker-status");
  const count = root.querySelector(".instrument-selection-count");
  let searchTimer;
  let activeRequest = 0;

  function syncSelection() {
    tickerInput.value = [...selected.keys()].join(", ");
    count.textContent = `${selected.size}/10`;
    chips.replaceChildren();
    for (const instrument of selected.values()) {
      const chip = document.createElement("span");
      chip.className = "instrument-chip";
      const name = document.createElement("span");
      name.textContent = instrument.name;
      const symbol = document.createElement("small");
      symbol.textContent = instrument.symbol;
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "instrument-chip-remove";
      remove.setAttribute("aria-label", `Remover ${instrument.name}`);
      remove.textContent = "×";
      remove.addEventListener("click", () => {
        selected.delete(instrument.symbol);
        syncSelection();
      });
      chip.append(name, symbol, remove);
      chips.append(chip);
    }
  }

  function showResults(items) {
    results.replaceChildren();
    if (!items.length) {
      const empty = document.createElement("div");
      empty.className = "instrument-empty";
      empty.textContent = "Nenhum instrumento encontrado neste mercado.";
      results.append(empty);
    } else {
      for (const instrument of items) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "instrument-result";
        button.setAttribute("role", "option");
        button.disabled = selected.has(instrument.symbol) || selected.size >= 10;
        const identity = document.createElement("span");
        identity.className = "instrument-result-identity";
        const name = document.createElement("strong");
        name.textContent = instrument.name;
        const company = document.createElement("small");
        company.textContent = instrument.company;
        identity.append(name, company);
        const detail = document.createElement("span");
        detail.className = "instrument-result-detail";
        detail.textContent = `${instrument.symbol} · ${instrument.sector}`;
        button.append(identity, detail);
        button.addEventListener("click", () => {
          selected.set(instrument.symbol, instrument);
          syncSelection();
          search.focus();
          searchResults();
        });
        results.append(button);
      }
    }
    results.hidden = false;
    search.setAttribute("aria-expanded", "true");
  }

  async function searchResults() {
    const requestId = ++activeRequest;
    status.textContent = "Buscando no catálogo…";
    const params = new URLSearchParams({ q: search.value.trim(), market: market.value, limit: "30" });
    try {
      const response = await fetch(`/api/instruments?${params}`, { headers: { Accept: "application/json" } });
      if (!response.ok) throw new Error("Não foi possível consultar o catálogo.");
      const data = await response.json();
      if (requestId !== activeRequest) return;
      showResults(data.items || []);
      status.textContent = data.quote_feed?.message || "";
    } catch (error) {
      if (requestId !== activeRequest) return;
      results.hidden = true;
      search.setAttribute("aria-expanded", "false");
      status.textContent = `${error.message} Confira se a API está em execução.`;
    }
  }

  search.addEventListener("input", () => {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(searchResults, 180);
  });
  search.addEventListener("focus", searchResults);
  market.addEventListener("change", searchResults);
  document.addEventListener("click", (event) => {
    if (!root.contains(event.target)) {
      results.hidden = true;
      search.setAttribute("aria-expanded", "false");
    }
  });
  search.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      results.hidden = true;
      search.setAttribute("aria-expanded", "false");
    }
  });

  syncSelection();
})();
