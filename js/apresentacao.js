"use strict";
/* =========================================================================
   Marchado: modo apresentação
   Monta uma apresentação (máx. 5 slides) a partir das análises já calculadas
   e controla o overlay em tela cheia com navegação por slides.
   ========================================================================= */
(function (root) {
  const P = {};
  const q = s => `"${s}"`;

  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])); }
  function num(v, d) { return (root.Charts && root.Charts.num) ? root.Charts.num(v, d) : String(v); }
  function pct(v, d) { return (root.Charts && root.Charts.pct) ? root.Charts.pct(v, d) : String(v); }
  function short(v) { return (root.Charts && root.Charts.short) ? root.Charts.short(v) : String(v); }

  function spanDatas(t, D) {
    const ds = t.cols.filter(c => c.kind === "date" && c.use && c.values.some(v => v !== null));
    if (!ds.length) return "";
    let mn = Infinity, mx = -Infinity;
    ds.forEach(c => c.values.forEach(v => { if (v !== null) { if (v < mn) mn = v; if (v > mx) mx = v; } }));
    if (!isFinite(mn)) return "";
    const f = v => D.fmtDate ? D.fmtDate(v) : new Date(v).toISOString().slice(0, 10);
    return f(mn) === f(mx) ? f(mn) : `${f(mn)} a ${f(mx)}`;
  }

  function papel(c) {
    const m = { numeric: "medida", categorical: "categoria", date: "tempo", key: "identificador", name: "nome", text: "texto", ignore: "ignorado" };
    return m[c.role] || c.kind || "coluna";
  }

  function resumoBase(t, ctx) {
    const nums = t.cols.filter(c => c.use && c.kind === "num");
    const cats = t.cols.filter(c => c.use && c.kind === "cat");
    const dts = t.cols.filter(c => c.use && c.kind === "date");
    const ids = t.cols.filter(c => c.use && (c.role === "key" || c.role === "name"));
    const partes = [];
    if (nums.length) partes.push(`${nums.length} ${nums.length === 1 ? "medida numérica" : "medidas numéricas"} (${nums.slice(0, 4).map(c => c.name).join(", ")}${nums.length > 4 ? "…" : ""})`);
    if (cats.length) partes.push(`${cats.length} ${cats.length === 1 ? "categoria" : "categorias"} (${cats.slice(0, 4).map(c => c.name).join(", ")}${cats.length > 4 ? "…" : ""})`);
    if (dts.length) partes.push(`${dts.length} ${dts.length === 1 ? "coluna de tempo" : "colunas de tempo"} (${dts.slice(0, 2).map(c => c.name).join(", ")})`);
    if (ids.length) partes.push(`${ids.length} ${ids.length === 1 ? "identificador" : "identificadores"}`);
    return { nums, cats, dts, ids, partes };
  }

  function bigNumbers(t, S, D, A, Me, measures) {
    const out = [];
    const nums = t.cols.filter(c => c.use && c.kind === "num");
    // prefer sum-like columns
    const soma = nums.filter(c => c.agg === "sum" && !c.repeated).slice(0, 2);
    const base = soma.length ? soma : nums.slice(0, 2);
    base.forEach(c => {
      const vals = c.values.filter(v => v !== null && isFinite(v));
      if (!vals.length) return;
      const total = vals.reduce((a, b) => a + b, 0);
      const media = total / vals.length;
      out.push({ label: c.agg === "sum" ? `Total de ${c.name}` : `Média de ${c.name}`, value: c.agg === "sum" ? short(total) : num(media), raw: c.agg === "sum" ? total : media, note: c.agg === "sum" ? `Soma de ${vals.length.toLocaleString("pt-BR")} registros` : `Média calculada sobre ${vals.length.toLocaleString("pt-BR")} registros` });
    });
    // a count card
    out.push({ label: "Registros analisados", value: t.n.toLocaleString("pt-BR"), note: `${t.cols.filter(c => c.use).length} colunas ativas` });
    // measures
    (measures || []).slice(0, 2).forEach(m => {
      try {
        const v = Me.total ? Me.total(t, m) : null;
        if (v !== null && v !== undefined && isFinite(v)) {
          const fmt = m.fmt === "pct" ? pct(v, 1) : short(v);
          out.push({ label: m.name, value: fmt, note: "Medida calculada sobre a base" });
        }
      } catch (e) {}
    });
    // missingness
    const miss = t.cols.filter(c => c.use).map(c => ({ c, m: c.values.filter(v => v === null || v === "").length / (t.n || 1) })).sort((a, b) => b.m - a.m)[0];
    if (miss && miss.m > 0.01) out.push({ label: `Preenchimento de ${miss.c.name}`, value: pct(1 - miss.m, 1), note: `${pct(miss.m, 1)} vazios — ponto de atenção na qualidade` });
    return out.slice(0, 4);
  }

  function topCorrelations(t, A) {
    let pairs = [];
    try {
      const cor = A.correlations ? A.correlations(t) : null;
      if (cor && cor.valid) pairs = cor.valid.filter(p => !p.derived && p.q < 0.1 && Math.abs(p.rho || p.r) >= 0.2).slice(0, 4);
    } catch (e) {}
    if (!pairs.length) {
      try {
        const as = A.assoc ? A.assoc(t) : null;
        if (as && as.pairs) pairs = as.pairs.filter(p => p.q < 0.1 && p.v >= 0.2).slice(0, 4).map(p => ({ a: p.a, b: p.b, rho: p.v, r: p.v, q: p.q, n: p.n, tipo: p.test }));
      } catch (e) {}
    }
    return pairs;
  }

  function corrText(p) {
    const v = Math.abs(p.rho !== undefined ? p.rho : p.r);
    const forca = v >= 0.7 ? "forte" : v >= 0.4 ? "moderada" : "leve";
    const dir = (p.rho !== undefined ? p.rho : p.r) >= 0 ? "crescem juntas" : "se movem em sentidos opostos";
    return { forca, dir, texto: `${p.a} e ${p.b}: relação ${forca} (${dir}, intensidade ${num(v, 2)}).` };
  }

  function pickChart(t, A, D, measures) {
    // try a time series first
    const dts = t.cols.filter(c => c.use && c.kind === "date");
    const nums = t.cols.filter(c => c.use && c.kind === "num" && c.agg === "sum" && !c.repeated);
    const numAny = t.cols.filter(c => c.use && c.kind === "num");
    if (dts.length && (nums.length || numAny.length)) {
      const d = dts[0], m = (nums[0] || numAny[0]);
      try {
        const p = D.bestPeriod ? D.bestPeriod(d) : "month";
        const s = D.series ? D.series(t, d.name, m.name, m.agg || "sum", p) : null;
        if (s && s.values && s.values.filter(v => v !== null).length >= 3) {
          return { title: `${m.name} ao longo do tempo`, sub: `Por ${D.PERIODS && D.PERIODS[p] ? D.PERIODS[p].toLowerCase() : p}`, spec: { type: "line", labels: s.labels, series: [{ name: m.name, values: s.values }], fmt: (root.Charts || {}).short } };
        }
      } catch (e) {}
    }
    // fallback: top categories by a numeric
    const cats = t.cols.filter(c => c.use && c.kind === "cat" && c.unique >= 2 && c.unique <= 30);
    if (cats.length && numAny.length) {
      const c = cats[0], m = numAny[0];
      const g = new Map();
      for (let i = 0; i < t.n; i++) { const k = c.values[i]; const v = m.values[i]; if (k === null || v === null) continue; g.set(k, (g.get(k) || 0) + v); }
      const items = [...g.entries()].map(([label, value]) => ({ label: String(label), value })).sort((a, b) => b.value - a.value).slice(0, 8);
      if (items.length >= 2) return { title: `${m.name} por ${c.name}`, sub: "Maiores valores agregados", spec: { type: "bar", items } };
    }
    // fallback: histogram
    if (numAny.length) {
      const m = numAny[0];
      const vals = m.values.filter(v => v !== null && isFinite(v));
      if (vals.length >= 5 && root.Stats && root.Stats.histogram) {
        const h = root.Stats.histogram(vals, 10);
        if (h && h.bins) return { title: `Distribuição de ${m.name}`, sub: "Como os valores se espalham", spec: { type: "hist", bins: h.bins, xLabel: m.name, refs: h.refs || [] } };
      }
    }
    return null;
  }

  function pickCorrChart(t, pairs, A, D) {
    if (!pairs.length) return null;
    const p = pairs[0];
    // try scatter
    try {
      const ca = t.cols.find(c => c.name === p.a), cb = t.cols.find(c => c.name === p.b);
      if (ca && cb && ca.kind === "num" && cb.kind === "num" && A.pair) {
        const P = A.pair(t, ca, cb);
        if (P && P.x.length >= 5) {
          const pts = P.x.map((x, i) => ({ x, y: P.y[i] })).slice(0, 800);
          return { title: `Relação entre ${p.a} e ${p.b}`, sub: "Cada ponto é um registro da base", spec: { type: "scatter", points: pts, xLabel: p.a, yLabel: p.b } };
        }
      }
    } catch (e) {}
    // fallback: bar of correlation strengths
    const items = pairs.map(x => ({ label: `${x.a} × ${x.b}`, value: Math.abs(x.rho !== undefined ? x.rho : x.r) })).slice(0, 6);
    if (items.length) return { title: "Força das principais correlações", sub: "Quanto mais perto de 1, mais forte a relação", spec: { type: "bar", items, fmt: v => num(v, 2) } };
    return null;
  }

  function buildStory(t, ctx) {
    const D = ctx.D, S = ctx.S, A = ctx.A, Me = ctx.Me;
    const info = resumoBase(t, ctx);
    const periodo = spanDatas(t, D);
    const nums = bigNumbers(t, S, D, A, Me, ctx.measures || []);
    const corrs = topCorrelations(t, A);
    let findings = [];
    try { findings = (A.findings ? A.findings(t) : []).slice(0, 5); } catch (e) { findings = []; }
    const chartMain = pickChart(t, A, D, ctx.measures || []);
    const chartCorr = pickCorrChart(t, corrs, A, D);

    const nome = t.name || "Base analisada";
    const origem = ctx.sourceLabel || nome;
    const oQueExplica = `Esta base reúne ${t.n.toLocaleString("pt-BR")} registros e ${t.cols.filter(c=>c.use).length} colunas ativas${periodo ? `, cobrindo o período de ${periodo}` : ""}. Ela permite observar comportamento, comparar grupos, acompanhar evolução no tempo e identificar relações entre as variáveis que descrevem o negócio.`;

    // Slide 1: capa/contexto
    const slide1 = {
      kind: "cover",
      kicker: "Apresentação executiva",
      title: `Leitura da base: ${nome}`,
      lead: oQueExplica,
      meta: [
        { label: "Fonte", value: origem },
        { label: "Registros", value: t.n.toLocaleString("pt-BR") },
        { label: "Colunas", value: String(t.cols.filter(c => c.use).length) },
        periodo ? { label: "Período", value: periodo } : null,
      ].filter(Boolean)
    };

    // Slide 2: a base e o que ela explica
    const grupos = [
      { label: "O que mede (números)", items: info.nums.slice(0, 6).map(c => `${c.name} — ${c.agg === "sum" ? "soma" : c.agg === "mean" ? "média" : "valores numéricos"}`) },
      { label: "Como organiza (categorias)", items: info.cats.slice(0, 6).map(c => `${c.name} — ${c.unique} valores distintos`) },
      { label: "Quando acontece (tempo)", items: info.dts.slice(0, 4).map(c => `${c.name} — referência temporal`) },
      { label: "Quem/o quê identifica", items: info.ids.slice(0, 4).map(c => `${c.name} — identificador`) },
    ].filter(g => g.items.length);
    const slide2 = {
      kind: "context",
      kicker: "Contexto da base",
      title: "O que tem na base e o que ela explica",
      lead: "A estrutura abaixo mostra como os dados estão organizados e que tipo de pergunta cada grupo de colunas ajuda a responder.",
      grupos,
      note: info.nums.length && info.cats.length ? "Com medidas e categorias, a base responde: “quanto”, “onde”, “em qual grupo” e “como mudou”." : "A base oferece uma visão descritiva consistente para análise exploratória e acompanhamento."
    };

    // Slide 3: números importantes
    const slide3 = {
      kind: "numbers",
      kicker: "Números importantes",
      title: "Os indicadores que resumem a base",
      lead: "Leitura direta dos principais volumes e indicadores calculados sobre os dados carregados.",
      numbers: nums,
      chart: chartMain
    };

    // Slide 4: correlações
    const corrItems = corrs.map(p => { const c = corrText(p); return { ...c, a: p.a, b: p.b, v: Math.abs(p.rho !== undefined ? p.rho : p.r), q: p.q }; });
    const slide4 = {
      kind: "correlations",
      kicker: "Correlações principais",
      title: corrs.length ? "Relações que merecem atenção" : "Relações observadas na base",
      lead: corrs.length
        ? "As correlações abaixo indicam onde as variáveis andam juntas (ou em oposição). Correlação aponta relação, não prova causa — mas mostra onde investigar."
        : "Não foram encontradas correlações fortes o suficiente para destacar com segurança. Isso também é um achado: as variáveis podem se comportar de forma mais independente do que o esperado.",
      items: corrItems,
      chart: chartCorr
    };

    // Slide 5: conclusões / storytelling
    const conclusoes = [];
    if (findings.length) {
      findings.slice(0, 3).forEach((f, i) => {
        conclusoes.push({ n: i + 1, title: f.title || "Achado", text: f.text || f.how || "", act: f.act || "" });
      });
    } else {
      if (nums[0]) conclusoes.push({ n: 1, title: "Volume e escala", text: `A base tem ${t.n.toLocaleString("pt-BR")} registros, com destaque para ${nums[0].label.toLowerCase()} (${nums[0].value}).`, act: "Use esse número como referência para comparar períodos e grupos." });
      if (corrItems[0]) conclusoes.push({ n: 2, title: "Relação principal", text: corrItems[0].texto, act: "Investigue os fatores por trás dessa relação antes de tomar decisão." });
      if (!conclusoes.length) conclusoes.push({ n: 1, title: "Base pronta para exploração", text: "A base foi lida e organizada. Os próximos insights dependem dos filtros e recortes escolhidos.", act: "Refine filtros e volte aos Achados para aprofundar." });
    }
    const slide5 = {
      kind: "conclusion",
      kicker: "Conclusões e próximos passos",
      title: "Síntese executiva",
      lead: "O que os dados mostram, o que significa e onde agir primeiro.",
      conclusoes: conclusoes.slice(0, 3),
      foot: `Gerado pelo Marchado a partir da análise local dos dados. ${new Date().toLocaleDateString("pt-BR")}.`
    };

    return [slide1, slide2, slide3, slide4, slide5].slice(0, 5);
  }

  P.montar = function (ctx) {
    const t = ctx.t;
    if (!t) return { slides: [], nome: "" };
    const slides = buildStory(t, ctx);
    return { slides, nome: t.name || "Base" };
  };

  if (typeof module !== "undefined" && module.exports) module.exports = P; else root.Apresentacao = P;
})(typeof window !== "undefined" ? window : globalThis);
