"use strict";
/* =========================================================================
   Marchado: tela do Analista
   Mostra o que js/analista.js entendeu e propôs, e guarda o que a pessoa
   ensina. Aqui não há cálculo: todo número chega pronto do motor.
   app.js chama AnalistaTela(api) uma vez e recebe { ver, aprender, ... }.
   ========================================================================= */
(function (root) {
  root.AnalistaTela = function (api) {
    const An = root.Analista, { st, S, D, C, A, Me, T, $, $$, MP, node, head, sub, empty, busy, memo, ds, source, origem, render, notice, makeChart, statStrip, opts, asM, lin, pl } = api, { esc, num, pct } = C, Mm = An.memoria;
    const cap = s => s.charAt(0).toUpperCase() + s.slice(1), frase = s => { const x = cap(String(s).trim()); return /[.!?]$/.test(x) ? x : x + "."; }, q = s => `“${s}”`;
    const nomeTipo = An.TIPOS_GRAFICO, txt = v => (typeof v === "number" ? num(v) : v === null || v === undefined ? "n/d" : String(v));

    /* ---------- Memória: guardada só neste navegador ---------- */
    const CHAVE = "marchado-memoria", CHAVE_LIGA = "marchado-aprender";
    let mem = Mm.criar(), versao = 0, liga = true, falha = "", ilegivel = false;
    const ler = k => { try { const v = localStorage.getItem(k); if (v !== null) return v; const legado = k === CHAVE ? "machado-memoria" : k === CHAVE_LIGA ? "machado-aprender" : k === CHAVE + "-ilegivel" ? "machado-memoria-ilegivel" : null; return legado ? localStorage.getItem(legado) : null; } catch { falha = "O navegador bloqueou o armazenamento desta página, então o que eu aprender vale só até você fechar a aba."; return null; } };
    function carregar() {
      liga = ler(CHAVE_LIGA) !== "0"; const j = ler(CHAVE); versao++; mem = Mm.criar(); if (!j) return;
      try { mem = Mm.importar(j); ilegivel = false; } catch { ilegivel = true; try { localStorage.setItem(CHAVE + "-ilegivel", j); localStorage.removeItem(CHAVE); localStorage.removeItem("machado-memoria"); } catch { /* a cópia é só uma cortesia */ } }
    }
    function gravar() {
      versao++; try { localStorage.setItem(CHAVE, Mm.exportar(mem)); falha = ""; return true; }
      catch (e) { falha = /quota/i.test(e.name + e.message) ? "O armazenamento deste navegador está cheio. O que aprendi agora vale só até você fechar a aba: exporte a memória para não perder." : "O navegador não deixou gravar. O que aprendi vale só até você fechar a aba."; return false; }
    }
    carregar(); addEventListener("storage", e => { if (e.key === CHAVE || e.key === CHAVE_LIGA) carregar(); }); // outra aba aprendeu algo

    /** O que o motor recebe. Tabela criada pela IA nunca aparece como candidata a ligação: contaria tudo de novo. */
    function contexto(paraInvestigar) {
      const s = source(); if (!s) return null; const t = ds(), base = { t, measures: st.measures, memoria: mem };
      if (st.source === "model") return { ...base, tables: origem(), rels: st.rels, base: st.base, source: "model", model: st.model };
      return s.derivada || paraInvestigar ? { ...base, tables: [s], rels: [], base: s.id, source: s.id } : { ...base, tables: origem(), rels: st.rels, base: s.id, source: s.id };
    }
    /** Registra uma escolha. Devolve a lição criada, ou null quando o aprendizado está desligado ou o evento não ensina nada. */
    function aprender(ev) {
      if (!liga || !ev) return null; const antes = mem.licoes; let c = null; try { c = contexto(); } catch { /* sem conjunto ativo, o motor usa só os nomes */ }
      try { Mm.aprender(mem, ev, c); } catch (e) { console.error(e); return null; }
      if (mem.licoes === antes) return null; gravar(); return mem.licoes[mem.licoes.length - 1];
    }
    const desfazer = id => { Mm.desfazer(mem, id); gravar(); };
    /* Seletor percorrido pelo teclado dispara uma mudança por opção. Só a última conta, e voltar ao começo não ensina nada. */
    const espera = new Map(), daRel = new Map();
    function soltar(k) { const p = espera.get(k); if (!p) return; clearTimeout(p.relogio); espera.delete(k); if (p.antes !== p.agora) p.fim(); }
    const soltarTudo = () => [...espera.keys()].forEach(soltar);
    function adiar(k, antes, agora, fim, ms = 1500) { const p = espera.get(k) || { antes }; clearTimeout(p.relogio); Object.assign(p, { agora, fim, relogio: setTimeout(() => soltar(k), ms) }); espera.set(k, p); }
    addEventListener("pagehide", soltarTudo); addEventListener("hashchange", soltarTudo);

    const DO_TIPO = { date: "data", key: "codigo", text: "texto" }, GENERICO = { numeric: "numero", categorical: "categoria", name: "pessoa" };
    /** Mudança feita em Dados. O tipo vira lição de sentido só quando a correção mudou o que eu tinha entendido. */
    function mudouColuna(tab, a, b) {
      const k = `col:${tab.id}:${b.name}`, ev = { coluna: b.name, tabela: tab.name };
      if (a.role !== b.role) {
        const eraS = espera.has(k + ":r") ? espera.get(k + ":r").era : An.sentir(a, mem).sentido;
        adiar(k + ":r", a.role, b.role, () => {
          if (b.role === "ignore") return aprender({ ...ev, tipo: "coluna_uso", use: false });
          let s = DO_TIPO[b.role]; if (!s) { const g = An.sentir(b, mem).sentido; s = g === "codigo" || g === "data" || g === "texto" ? GENERICO[b.role] : g; }
          if (s !== eraS) aprender({ ...ev, tipo: "coluna_sentido", sentido: s });
        }); espera.get(k + ":r").era = eraS; return;
      }
      if (a.use !== b.use) adiar(k + ":u", a.use, b.use, () => aprender({ ...ev, tipo: "coluna_uso", use: b.use }));
      if (a.agg !== b.agg) adiar(k + ":a", a.agg, b.agg, () => aprender({ ...ev, tipo: "coluna_agg", agg: b.agg }));
    }
    /** Ligação aceita, recusada ou com as colunas trocadas. A lição anterior sobre a mesma ligação deixa de valer. */
    function mudouRel(r, antes, agora, aceita) {
      const a = T(r.a), b = T(r.b); if (!a || !b) return; const ev = { tipo: "relacao", acao: aceita ? "aceita" : "recusada", rel: { a: r.a, b: r.b, pairs: r.pairs.map(p => ({ ...p })) }, tabelaA: a.name, tabelaB: b.name };
      adiar("rel:" + r.id, antes, agora, () => { const velha = daRel.get(r.id); if (velha) Mm.desfazer(mem, velha); const l = aprender(ev); if (l) daRel.set(r.id, l.id); else if (velha) gravar(); });
    }
    /* Trocar barras por Pareto responde à mesma pergunta de outro jeito. Trocar barras por dispersão é outra pergunta: não ensina nada. */
    const TROCAS = [["ranking", ["bar", "pareto", "tree", "box"]], ["composicao", ["share", "stacked", "heat"]], ["distribuicao", ["hist", "box"]]], JEITO = { line: "tendencia", scatter: "relacao", heat: "comparar", hist: "distribuicao", box: "distribuicao", share: "composicao", stacked: "composicao" };
    function atributos(t, o, intencao) {
      const m = asM(o.num), c = n => (n ? D.col(t, n) : null), s = x => (x ? An.sentir(x, mem).sentido : ""), usaCat = !["line", "scatter", "hist"].includes(o.type), d = o.type === "line" ? c(o.date) : null, k = usaCat ? c(o.cat) : null, sp = c(o.split);
      return { type: o.type, intencao: intencao || JEITO[o.type] || "ranking", medida: m ? (m.fmt === "pct" ? "percentual" : "receita") : o.num && o.agg !== "count" ? s(c(o.num)) : "quantidade", cat: d ? "data" : s(k), uCat: k ? k.unique : 0, uSplit: sp ? sp.unique : 0, n: t.n, periodos: d ? new Set(d.values.filter(v => v !== null).map(v => D.periodStart(v, o.period || "month"))).size : 0, efeito: 0, soma: o.agg === "sum" || !o.num };
    }
    function trocouGrafico(onde, t, o, de) {
      const k = `graf:${onde}:${o.num}|${o.cat}|${o.split}`, era = espera.has(k) ? espera.get(k).antes : de, para = o.type, copia = { ...o };
      adiar(k, era, para, () => { const g = TROCAS.find(x => x[1].includes(era) && x[1].includes(para)); if (g) aprender({ tipo: "grafico", acao: "trocou", atributos: atributos(t, { ...copia, type: era }, g[0]), de: era, para }); }, 2500);
    }
    const ajustouGrafico = (onde, t, o) => { if (An.GRAFICOS.includes(o.type)) adiar(`ajuste:${onde}`, "", "ajustado", () => aprender({ tipo: "grafico", acao: "ajustou", atributos: atributos(t, o) }), 2500); };

    /* ---------- Peças ---------- */
    const recado = (el, l, extra = "") => { el.innerHTML = l ? `<p>${extra}Aprendi: ${esc(l.texto)} <button type="button" data-desfaz="${esc(l.id)}">Desfazer</button></p>` : `<p>${extra}${liga ? "" : "O aprendizado está desligado, então não guardei nada."}</p>`; };
    const vago = '<div class="licao" role="status" aria-live="polite"></div>';
    /** Guarda a opinião dada em um bloco; mudar de ideia substitui a lição anterior em vez de somar outra. */
    function opinar(bloco, botao, ev) {
      const l0 = bloco.dataset.licao; if (l0) Mm.desfazer(mem, l0); const l = aprender(ev); if (!l && l0) gravar(); bloco.dataset.licao = l ? l.id : "";
      $$("[data-voto]", bloco).forEach(b => b.setAttribute("aria-pressed", b === botao)); recado($(".licao", bloco), l);
    }
    const lista = (a, cls = "pq") => `<ul class="${cls}">${a.map(x => `<li>${esc(frase(x))}</li>`).join("")}</ul>`;
    function tabela(r, max = 50) {
      const dados = r.dados || r.rows, n = r.head.map((_, i) => dados.some(l => typeof l[i] === "number")), larga = r.head.map((_, i) => r.rows.some(l => String(l[i]).length > 38));
      return `<div class="scroll"><table><thead><tr>${r.head.map((h, i) => `<th scope="col"${n[i] ? ' class="r"' : ""}>${esc(h)}</th>`).join("")}</tr></thead><tbody>${r.rows.slice(0, max).map(l => `<tr>${l.map((v, i) => `<td${n[i] ? ' class="r"' : larga[i] ? ' class="wrap"' : ""}>${esc(txt(v))}</td>`).join("")}</tr>`).join("")}</tbody></table></div>${r.rows.length > max ? `<p class="hint">Mostrando ${num(max)} de ${num(r.rows.length)} linhas.</p>` : ""}`;
    }
    const previa = t => ({ head: t.cols.map(c => c.name), dados: Array.from({ length: Math.min(8, t.n) }, (_, i) => t.cols.map(c => c.values[i])), rows: Array.from({ length: Math.min(8, t.n) }, (_, i) => t.cols.map(c => { const v = c.values[i]; return v === null ? "" : c.kind === "date" ? D.fmtDate(v) : c.kind === "num" ? (/^(participação em|variação contra)/.test(c.name) ? pct(v, 1) : num(v)) : v; })) });
    /** Desenha o gráfico escolhido pelo motor. Medida ainda não criada entra só para este desenho. */
    function desenhar(host, t, o, medida, filtros) {
      if (medida) st.provisorias.set(medida.id, medida); const base = filtros && filtros.length ? D.filter(t, filtros) : t, r = base.n ? makeChart(base, { ...o, top: +o.top || 12 }) : { error: "Nenhuma linha neste recorte." };
      host.innerHTML = ""; if (!r || r.error) { host.innerHTML = `<p class="muted">${esc((r && r.error) || "Não deu para montar este gráfico.")}</p>`; return; } C.card(host, { ...r, level: 5 });
    }
    const jaTem = m => st.measures.find(x => Me.sig({ aggA: "sum", aggB: "sum", ...x }) === Me.sig({ aggA: "sum", aggB: "sum", ...m }));
    function criarMedida(m, chave) { const velha = jaTem(m); if (velha) return { m: velha, l: null, velha: true }; const n = api.addMedida({ ...m, ...(chave && chave !== "aprendida" ? { chave } : {}) }); return { m: n, l: aprender({ tipo: "medida_criada", medida: n }) }; }
    function criarTabela(t) { const n = api.addDerivada(t); return { t: n, l: aprender({ tipo: "tabela_criada", receita: n.derivada.receita }) }; }
    const levar = (o, medida, filtros) => { let num1 = o.num; if (medida) { const r = criarMedida(medida); num1 = MP + r.m.id; } api.levarGrafico({ ...o, num: num1 }, filtros, medida && medida.name); };

    /* ---------- 1. Investigação ---------- */
    const feitos = new WeakMap(), guarda = t => { let m = feitos.get(t); if (!m) feitos.set(t, (m = new Map())); return m; };
    const chave = () => [versao, st.measures.map(Me.sig).join(";"), st.rels.map(r => r.id + r.on + JSON.stringify(r.pairs)).join(";")].join("|");
    /** O trabalho pesado sai em três pedaços, para a tela mostrar em que ponto está entre um e outro. */
    function investigar(host, pronto) {
      const t = ds(), k = chave(), g = guarda(t); if (g.has(k)) return pronto(g.get(k)); const c = contexto(true);
      busy(host, `Lendo as colunas de ${lin(t.n)}.`, () => { An.entender(c); busy(host, "Procurando padrões e testando cada um contra o acaso.", () => { if (t.n >= 12) c.findings = memo(t, "find", () => A.findings(t)); busy(host, "Escolhendo gráficos e montando as decisões.", () => { const r = An.investigar(c); g.clear(); g.set(k, r); pronto(r); }); }); });
    }
    const NIVEL = { agir: "Dá para agir já", testar: "Teste antes de adotar", investigar: "Investigue antes de decidir", nao_decidir: "Não decida ainda" }, CONF = { alta: "alta", media: "média", baixa: "baixa" };
    const cuidados = d => `<dl class="cuidados"><div><dt>Confiança ${CONF[d.confianca]}</dt><dd>${esc(frase(d.confiancaPorque))}</dd></div>${d.riscos.length ? `<div><dt>Riscos</dt><dd>${d.riscos.map(r => esc(frase(r))).join(" ")}</dd></div>` : ""}<div><dt>Como verificar</dt><dd>${esc(frase(d.comoVerificar))}</dd></div><div><dt>O que mudaria esta recomendação</dt><dd>${esc(frase(d.mudariaDeIdeia))}</dd></div></dl>`;
    const corpoDecisao = d => `<div class="dec-corpo"><div><h4>Por quê</h4>${lista(d.porque)}
      <div class="verdict">${d.impacto ? `<p><strong>${esc(frase(d.impacto.texto))}</strong></p><p>Conta: ${esc(d.impacto.conta)}</p>` : "<p><strong>Impacto em número: não dá para calcular com estes dados.</strong></p>"}</div>
      ${d.evidencia.length ? statStrip(d.evidencia.map(e => [e.rotulo, e.valor])) : ""}</div>${d.grafico ? "<div data-graf></div>" : cuidados(d)}</div>${d.grafico ? cuidados(d) : ""}
      ${d.aprendido ? `<p class="hint">Esta decisão ${esc(d.aprendido)}.</p>` : ""}
      <div class="voto"><div class="row"><button type="button" data-voto="faz_sentido" aria-pressed="false">Faz sentido</button><button type="button" data-voto="nao_vale" aria-pressed="false">Não vale para mim</button></div>${vago}</div>`;
    function ligarDecisao(el, d) {
      const g = $("[data-graf]", el); if (g) C.card(g, { ...d.grafico, level: 5 }); if (g && d.grafico.stats) g.insertAdjacentHTML("beforeend", statStrip(d.grafico.stats));
      el.addEventListener("click", e => { const b = e.target.closest("[data-voto]"); if (b) opinar(b.closest(".voto"), b, { tipo: "decisao", acao: b.dataset.voto, decisao: { id: d.id, tipo: d.tipo, titulo: d.titulo, atributos: d.atributos } }); });
    }
    function decisoes(host, L, titulos) {
      const [p, ...r] = L; if (!p) return; const a = document.createElement("article"); a.className = "dec primeira"; a.innerHTML = `<p class="cat">${titulos[0]}${NIVEL[p.nivel]}</p><h3>${esc(p.titulo)}</h3>${corpoDecisao(p)}`; host.append(a); ligarDecisao(a, p);
      if (!r.length) return; const s = document.createElement("section"); s.className = "sheet"; s.innerHTML = `<h3>${titulos[1]}</h3>`; host.append(s);
      r.forEach(d => { const e = document.createElement("details"); e.className = "dec"; e.innerHTML = `<summary><span class="t">${esc(d.titulo)}</span><span class="s">${NIVEL[d.nivel]}. ${esc(d.impacto ? frase(d.impacto.texto) : frase(d.porque[0]))}</span></summary>${corpoDecisao(d)}`; s.append(e); ligarDecisao(e, d); });
    }
    function cartaoGrafico(g, t) {
      const e = document.createElement("section"); e.className = "sheet escolha"; let atual = { type: g.o.type, o: g.o }, todas = [{ type: g.o.type, o: g.o, porque: "foi a primeira escolha da IA" }, ...g.alternativas];
      e.innerHTML = `<h4>${esc(g.pergunta)}</h4><div data-graf></div><details class="porque"><summary>Por que este gráfico</summary><div data-pq></div></details><div class="voto"><div class="row"><button type="button" data-voto="util" aria-pressed="false">Ajudou</button><button type="button" data-voto="nao_ajuda" aria-pressed="false">Não ajudou</button><button type="button" data-levar>Levar para Explorar</button></div>${vago}</div>`;
      const pinta = () => {
        desenhar($("[data-graf]", e), t, atual.o, g.medida); const alt = todas.filter(a => a.type !== atual.type);
        $("[data-pq]", e).innerHTML = `${atual.type !== g.o.type ? `<p>Você trocou ${esc(nomeTipo[g.o.type])} por ${esc(nomeTipo[atual.type])}. A escolha da IA vinha destes motivos:</p>` : ""}${lista(g.porque)}${alt.length ? `<p><strong>O que ficou de fora</strong></p><ul class="alt">${alt.map(a => `<li><button type="button" data-alt="${a.type}">Ver como ${esc(nomeTipo[a.type])}</button> <span>${esc(frase(a.porque))}</span></li>`).join("")}</ul>` : "<p>Nenhum outro tipo de gráfico responde a esta pergunta com estas colunas.</p>"}`;
      };
      e.addEventListener("click", x => {
        const b = x.target.closest("button"); if (!b) return; const v = $(".voto", e);
        if (b.dataset.voto) opinar(v, b, { tipo: "grafico", acao: b.dataset.voto, atributos: { ...g.atributos, type: atual.type } });
        if (b.dataset.alt) { const de = atual.type, n = todas.find(a => a.type === b.dataset.alt); atual = { type: n.type, o: n.o }; pinta(); if (v.dataset.licao) Mm.desfazer(mem, v.dataset.licao); const l = n.type === g.o.type ? (gravar(), null) : aprender({ tipo: "grafico", acao: "trocou", atributos: g.atributos, de: g.o.type, para: n.type }); v.dataset.licao = l ? l.id : ""; $$("[data-voto]", v).forEach(z => z.setAttribute("aria-pressed", "false")); if (n.type === g.o.type) $(".licao", v).innerHTML = "<p>Voltou à primeira escolha, sem lição guardada.</p>"; else recado($(".licao", v), l); const f = $(`[data-alt="${de}"]`, e); if (f) f.focus({ preventScroll: true }); }
        if (b.hasAttribute("data-levar")) levar(atual.o, g.medida);
      });
      return { e, pinta };
    }
    const Vw = {};
    Vw.investigacao = function (raiz) {
      if (!api.need()) return; const host = document.createElement("div"); raiz.append(host);
      investigar(host, r => {
        const t = ds(), sec = html => { const e = document.createElement("section"); e.className = "sheet"; e.innerHTML = html; host.append(e); return e; };
        const fonte = source(); if (fonte.derivada) host.insertAdjacentHTML("beforeend", `<p class="hint origem">${esc(api.origemTxt(fonte))} Cada linha já é um resumo: para decidir, prefira olhar os dados de origem.</p>`);
        decisoes(host, r.decisoes, ["Comece por aqui. ", "Depois disso"]);
        if (r.graficos.length) {
          host.insertAdjacentHTML("beforeend", `<div class="head"><div><h2>Gráficos escolhidos</h2><p>Cada um responde a uma pergunta diferente. Trocar o tipo ou dizer se ajudou muda as próximas escolhas.</p></div></div>`); const g = document.createElement("div"); g.className = "gallery"; host.append(g);
          r.graficos.forEach(x => { const c = cartaoGrafico(x, t); g.append(c.e); c.pinta(); });
        }
        if (r.medidas.length) {
          const s = sec(`<h3>Medidas que eu criaria</h3><p>Contas refeitas dentro de cada grupo. Depois de criada, a medida aparece em todos os gráficos do site.</p><ul class="out">${r.medidas.map((x, i) => `<li><div><h4>${esc(x.medida.name)}</h4><p>${esc(x.formula || Me.formula(t, x.medida))}</p>${lista(x.porque)}${x.origem === "aprendida" ? '<p class="hint">Sugerida pelo que você já fez antes.</p>' : ""}${vago}</div><div class="row"><strong class="big">${esc(x.valorTexto || txt(x.valor))}</strong>${jaTem(x.medida) ? "<span>Já criada</span>" : `<button type="button" data-cria="${i}" aria-label="Criar a medida ${esc(x.medida.name)}">Criar</button>`}</div></li>`).join("")}</ul>`);
          s.addEventListener("click", e => { const b = e.target.closest("[data-cria]"); if (!b) return; const x = r.medidas[+b.dataset.cria], c = criarMedida(x.medida, x.chave), li = b.closest("li"); b.replaceWith(Object.assign(document.createElement("span"), { textContent: "Criada" })); recado($(".licao", li), c.l, `Medida criada como ${esc(q(c.m.name))}. `); });
        }
        if (r.tabelas.length) {
          const s = sec(`<h3>Tabelas que eu criaria</h3><p>Resumos prontos, com os totais fechando com a origem. Entram como fonte própria, fora das ligações, para nada ser contado duas vezes.</p><ul class="out">${r.tabelas.map((x, i) => `<li><div><h4>${esc(x.nome)}</h4><p>${esc(frase(x.oque))} ${lin(x.linhas)}, ${pl(x.colunas.length, "coluna", "colunas")}: ${esc(x.colunas.join(", "))}.</p>${lista(x.porque)}${vago}</div><div class="row"><button type="button" data-tab="${i}" aria-label="Criar a tabela ${esc(x.nome)}">Criar</button></div></li>`).join("")}</ul>`);
          s.addEventListener("click", e => { const u = e.target.closest("[data-usar]"); if (u) return api.usarFonte(u.dataset.usar); const b = e.target.closest("[data-tab]"); if (!b) return; const li = b.closest("li"); try { const c = criarTabela(An.criarTabela(r.tabelas[+b.dataset.tab].receita, contexto())); b.outerHTML = `<button type="button" data-usar="${esc(c.t.id)}">Analisar esta tabela</button>`; recado($(".licao", li), c.l, `Tabela criada como ${esc(q(c.t.name))}. `); } catch (x) { console.error(x); notice(`Não deu para criar a tabela: ${x.message}.`, true); } });
        }
        const PC = { medida: "Medir", agrupar: "Agrupar", tempo: "Tempo", identificar: "Identificar" };
        sec(`<h3>Colunas que usei e por quê</h3><div class="scroll"><table><thead><tr><th scope="col">Coluna</th><th scope="col">Para</th><th scope="col">Motivo</th></tr></thead><tbody>${r.colunas.escolhidas.map(c => `<tr><td><strong>${esc(c.nome)}</strong></td><td>${esc(PC[c.papel] || c.papel)}</td><td class="wrap">${c.porque.map(x => esc(frase(x))).join(" ")}</td></tr>`).join("")}</tbody></table></div>${r.colunas.descartadas.length ? `<details><summary>${pl(r.colunas.descartadas.length, "coluna deixada", "colunas deixadas")} de lado, com o motivo</summary><div class="scroll"><table><thead><tr><th scope="col">Coluna</th><th scope="col">Motivo</th></tr></thead><tbody>${r.colunas.descartadas.map(c => `<tr><td><strong>${esc(c.nome)}</strong></td><td class="wrap">${esc(frase(c.porque))}</td></tr>`).join("")}</tbody></table></div></details>` : ""}<p class="hint">Entendi alguma coluna errado? Corrija em <a href="#analista/estrutura">Estrutura</a>.</p>`);
        sec(`<details><summary>Ver o raciocínio passo a passo</summary><ol class="passos">${r.passos.map(p => `<li><strong>${esc(p.titulo)}.</strong> ${esc(p.texto)}</li>`).join("")}</ol></details>`);
      });
    };

    /* ---------- 2. Perguntar ---------- */
    const conversa = (st.conversa = []);
    const fonteTxt = () => { const s = source(); return `${st.source === "model" ? "tabelas relacionadas" : s.name}${st.filters.length ? `, com ${st.filters.map(f => D.filterLabel(s, f)).join("; ")}` : ""}`; };
    Vw.perguntar = function (raiz) {
      if (!api.need()) return; const caixa = document.createElement("section"); caixa.className = "sheet ask pergunta";
      caixa.innerHTML = `<h3><label for="perg">O que você quer saber?</label></h3><p>Escreva do seu jeito, citando as colunas ou os valores dos seus dados. Se eu não souber, digo que não sei.</p><form class="row"><input type="search" id="perg" autocomplete="off" maxlength="300" aria-describedby="pergaj"><button type="submit" class="main">Perguntar</button></form><div data-ex><p class="hint" id="pergaj">Montando exemplos com as suas colunas.</p></div>`;
      const campo = $("#perg", caixa), ex = $("[data-ex]", caixa), saida = document.createElement("div"), voz = document.createElement("p"); voz.className = "so-leitor"; voz.setAttribute("role", "status"); raiz.append(caixa, voz, saida);
      const fazer = texto => { const p = String(texto || "").trim(); if (!p) { campo.focus(); return notice("Escreva a pergunta antes.", true); } campo.value = p; soltarTudo(); conversa.unshift({ q: p }); conversa.length = Math.min(conversa.length, 20); pintar(); };
      const pintar = () => {
        saida.innerHTML = ""; const [p, ...r] = conversa; if (!p) return; const a = document.createElement("article"); a.className = "sheet resp"; saida.append(a); mostrar(a, p, true);
        if (!r.length) return; const h = document.createElement("section"); h.className = "sheet"; h.innerHTML = `<h3>Perguntas anteriores</h3>`; saida.append(h);
        r.forEach(x => { const d = document.createElement("details"); d.className = "dec"; d.innerHTML = `<summary><span class="t">${esc(x.q)}</span><span class="s">${esc(C.cut(x.r ? x.r.resposta : "", 130))}</span></summary><div></div>`; d.addEventListener("toggle", () => { if (d.open && !d.dataset.ok) { d.dataset.ok = 1; mostrar(d.lastElementChild, x); } }); h.append(d); });
      };
      const mostrar = (host, x, primeira) => { if (x.r) return corpo(host, x); busy(host, "Calculando a resposta.", () => { const c = contexto(); x.t = c.t; x.fonte = fonteTxt(); x.r = An.perguntar(x.q, c, x.intencao ? { intencao: x.intencao } : {}); if (primeira) voz.textContent = `Resposta: ${x.r.resposta}`; corpo(host, x); }); };
      function corpo(host, x) {
        const r = x.r, ac = r.acao || {}, F = r.filtros || [], s = source(), rot = F.map(f => D.filterLabel(x.t, f)), cria = ac.tipo === "criar_tabela" && ac.tabela, sab = r.sugestoes || [];
        host.innerHTML = `<p class="cat">${esc(x.q)}</p>${r.decisoes && r.decisoes.length ? "<h3>O que eu faria, em ordem</h3><div data-dec></div>" : `<p class="fala">${esc(r.resposta).replace(/\n/g, "<br>")}</p>`}
          ${r.numeros.length && !(r.decisoes && r.decisoes.length) ? statStrip(r.numeros.slice(0, r.tabela ? 5 : 8).map(n => [cap(n.rotulo), n.texto || txt(n.valor)])) : ""}
          ${r.avisos.length ? `<ul class="pq avisos">${r.avisos.map(a => `<li>${esc(frase(a))}</li>`).join("")}</ul>` : ""}
          <div data-graf></div>${cria ? `<h4>Primeiras linhas</h4>${tabela(previa(ac.tabela))}` : r.tabela ? (r.grafico ? `<details><summary>Ver em tabela</summary>${tabela(r.tabela)}</details>` : tabela(r.tabela)) : ""}
          ${r.faltou ? "" : `<details class="porque"><summary>O que entendi e por que respondi assim</summary><p>Li como ${esc(q(r.intencaoLabel.toLowerCase()))}${r.entendi ? `: ${esc(r.entendi)}` : ""}. Certeza da leitura: ${pct(r.confianca)}.</p>${r.porque.length ? lista(r.porque) : ""}<p class="hint">Sobre ${esc(x.fonte)}.${rot.length ? ` Filtros da pergunta: ${esc(rot.join("; "))}.` : ""}</p></details>`}
          ${sab.length && r.faltou ? `<ul class="asklist">${sab.map(z => `<li><button type="button" data-sug="${esc(z)}">${esc(z)}</button></li>`).join("")}</ul>` : ""}
          <div class="row">${ac.tipo === "criar_medida" ? (jaTem(ac.medida) ? "<span>Esta medida já existe.</span>" : '<button type="button" class="main" data-ac="medida">Criar esta medida</button>') : ""}${cria ? (x.criada && T(x.criada) ? `<button type="button" data-usar="${esc(x.criada)}">Analisar esta tabela</button>` : '<button type="button" class="main" data-ac="tabela">Criar esta tabela</button>') : ""}${ac.tipo === "ligar" ? '<button type="button" class="main" data-ac="ligar">Ligar estas tabelas</button>' : ""}${ac.tipo === "abrir" && ac.tela === "dados" ? '<a class="btn" href="#dados">Abrir Dados</a>' : ""}${ac.tipo === "abrir" && ac.tela === "analista" ? '<a class="btn" href="#analista">Ver a investigação completa</a>' : ""}${r.grafico ? '<button type="button" data-ac="explorar">Levar o gráfico para Explorar</button>' : ""}${F.length ? '<button type="button" data-ac="filtros">Aplicar estes filtros no site</button>' : ""}<button type="button" data-ac="errei" aria-expanded="false">Não era isso</button></div>
          <div data-outras hidden></div>${vago}`;
        if (r.grafico) desenhar($("[data-graf]", host), x.t, r.grafico, r.grafico.medida, r.grafico.filtrar ? F : null); if (r.grafico && $$("[data-graf] .hit", host).length === 1) { $("[data-graf]", host).innerHTML = ""; const x1 = $("[data-ac=explorar]", host); if (x1) x1.remove(); } // uma barra só não compara nada: o número acima já diz tudo
        const dh = $("[data-dec]", host); if (dh) decisoes(dh, r.decisoes, ["", "Depois disso"]);
        const L = [...host.children].filter(e => e.classList.contains("licao")).pop(), outras = $("[data-outras]", host); if (x.licao) recado(L, x.licao);
        host.onclick = e => {
          const b = e.target.closest("button"); if (!b) return; const k = b.dataset.ac;
          if (b.dataset.usar) return api.usarFonte(b.dataset.usar);
          if (b.dataset.sug !== undefined) { const f = r.faltou, v = b.dataset.sug, i = x.q.toLowerCase().indexOf(String(f).toLowerCase()); return fazer(i >= 0 && v.toLowerCase().includes(String(f).toLowerCase()) && !/[?]$/.test(v) ? x.q.slice(0, i) + v + x.q.slice(i + f.length) : v); }
          if (k === "medida") { if (!Me.valid(source(), ac.medida)) return notice("Esta medida usa colunas que não estão no conjunto em análise.", true); const c = criarMedida(ac.medida); b.replaceWith(Object.assign(document.createElement("span"), { textContent: `Criada como ${q(c.m.name)}. Já aparece nos gráficos.` })); recado(L, c.l); }
          if (k === "tabela") { const c = criarTabela(ac.tabela); x.criada = c.t.id; b.outerHTML = `<button type="button" data-usar="${esc(c.t.id)}">Analisar esta tabela</button>`; recado(L, c.l, `Tabela criada como ${esc(q(c.t.name))}. `); }
          if (k === "ligar") { ac.rels.forEach(z => { api.ligarRel(z, true); mudouRel(z, "", "sim", true); }); soltarTudo(); notice(`${pl(ac.rels.length, "ligação ativada", "ligações ativadas")}. Agora o conjunto em análise é o das tabelas relacionadas.`); render(true); }
          if (k === "explorar") levar(r.grafico, r.grafico.medida, r.grafico.filtrar ? F : null);
          if (k === "filtros") api.aplicarFiltros(F);
          if (k === "errei") { const ab = outras.hidden; outras.hidden = !ab; b.setAttribute("aria-expanded", ab); if (!ab) return; const alt = r.alternativas, ja = new Set([r.intencao, ...alt.map(a => a.intencao)]); outras.innerHTML = `<div class="verdict"><p><strong>O que você queria saber?</strong> ${liga ? "A sua resposta ensina: da próxima vez eu leio esta frase do jeito certo." : "O aprendizado está desligado: corrijo só esta resposta."}</p><ul class="asklist">${alt.map(a => `<li><button type="button" data-int="${a.intencao}">${esc(a.label)}</button></li>`).join("")}</ul><div class="row"><div class="f"><label for="outraint">Outra leitura</label><select id="outraint">${opts([["", "Escolha"], ...An.INTENCOES.filter(i => !ja.has(i)).map(i => [i, An.INTENCAO_ROTULOS[i]])], "")}</select></div><button type="button" data-int="">Responder assim</button></div></div>`; const f = $("[data-int]", outras); if (f) f.focus({ preventScroll: true }); }
          if (b.dataset.int !== undefined) { const i = b.dataset.int || $("#outraint", outras).value; if (!i) return notice("Escolha uma das leituras.", true); if (x.licao) Mm.desfazer(mem, x.licao.id); x.licao = aprender({ tipo: "intencao_corrigida", texto: x.q, intencao: i, mascara: r.mascara }); x.intencao = i; x.r = null; mostrar(host, x, true); }
        };
      }
      $("form", caixa).addEventListener("submit", e => { e.preventDefault(); fazer(campo.value); }); ex.addEventListener("click", e => { const b = e.target.closest("[data-sug]"); if (b) fazer(b.dataset.sug); }); pintar();
      const exemplos = document.createElement("div"); exemplos.hidden = true; ex.append(exemplos); // o andamento da investigação não interessa aqui
      investigar(exemplos, r => { ex.innerHTML = r.perguntas.length ? `<ul class="asklist" id="pergaj" aria-label="Exemplos com as suas colunas">${r.perguntas.map(p => `<li><button type="button" data-sug="${esc(p)}">${esc(p)}</button></li>`).join("")}</ul>` : '<p class="hint" id="pergaj">Cite uma coluna pelo nome para começar.</p>'; });
    };

    /* ---------- 3. Estrutura ---------- */
    const USO = { medida: "Medir", dimensao: "Agrupar", tempo: "Tempo", chave: "Identificar", ignorar: "Não usar" }, DEC = { ligar: "Eu ligaria", confirmar: "Confirme antes de ligar", nao_ligar: "Eu não ligaria" };
    const oQueMuda = (g, c) => [g.role ? `tratar como ${D.ROLES[g.role].toLowerCase()}` : "", g.agg ? `resumir por ${D.AGGS[g.agg].toLowerCase()} em vez de ${D.AGGS[c.agg] ? D.AGGS[c.agg].toLowerCase() : "soma"}` : "", g.use === false ? "deixar fora das análises" : g.use === true ? "usar nas análises" : ""].filter(Boolean).join(" e ");
    Vw.estrutura = function (raiz) {
      const host = document.createElement("div"); raiz.append(host); const reais = origem(), feitas = st.tables.filter(t => t.derivada && !reais.includes(t));
      busy(host, "Lendo a estrutura das tabelas.", () => {
        const x = An.entender({ tables: reais, rels: st.rels, base: st.base, source: st.source === "model" ? "model" : undefined, model: st.source === "model" ? st.model : null, memoria: mem, measures: [] }), tabs = [...x.tabelas, ...feitas.flatMap(t => An.entender({ tables: [t], rels: [], memoria: mem }).tabelas)];
        if (!liga) host.insertAdjacentHTML("beforeend", '<p class="hint">O aprendizado está desligado, então a correção do sentido das colunas fica bloqueada. Ligue em <a href="#analista/memoria">Memória</a> para corrigir.</p>');
        if (x.relacoes.length) {
          const s = document.createElement("section"); s.className = "sheet"; s.innerHTML = `<h3>Como as tabelas se ligam</h3><p>A principal é ${esc(q((T(x.base.id) || {}).name || ""))}: ${esc(frase(x.base.porque)).replace(/^./, c => c.toLowerCase())}</p>${x.relacoes.map((r, i) => `<div class="rel${r.rel.on ? "" : " off"}"><div class="cap"><h4>${esc(r.a)} com ${esc(r.b)}</h4><button type="button" data-rel="${i}">${r.rel.on ? "Desligar" : "Ligar"}</button></div><p>${esc(r.rel.pairs.map(p => (p.a === p.b ? p.a : `${p.a} igual a ${p.b}`)).join(" e "))}. <strong>${r.rel.on ? "Ligada." : "Desligada."}</strong></p><div class="verdict"><p><strong>${DEC[r.decisao]}</strong>, com ${pct(r.confianca)} de confiança.</p>${lista(r.porque)}${r.risco ? `<p>Risco: ${esc(frase(r.risco))}</p>` : ""}</div></div>`).join("")}<p class="hint">Para trocar as colunas da ligação, use a tela <a href="#relacoes">Relações</a>.</p>`; host.append(s);
          s.addEventListener("click", e => { const b = e.target.closest("[data-rel]"); if (!b) return; const r = x.relacoes[+b.dataset.rel].rel, era = !!r.on; api.ligarRel(r, !era); mudouRel(r, era ? "sim" : "nao", era ? "nao" : "sim", !era); render(true); });
        }
        tabs.forEach((tb, k) => {
          const t = T(tb.id), s = document.createElement("section"); s.className = "sheet"; s.innerHTML = `<h3>${esc(tb.nome)}: ${esc(tb.papelLabel.toLowerCase())}</h3><p>${esc(frase(tb.grao.texto))} ${esc(frase(tb.papelLabel + ", porque " + tb.porque))}</p>${t.derivada ? `<p class="hint">${esc(api.origemTxt(t))}</p>` : ""}${tb.problemas.length ? lista(tb.problemas, "pq avisos") : ""}
            <div class="scroll alto"><table><thead><tr><th scope="col">Coluna</th><th scope="col">O que é</th><th scope="col">Confiança</th><th scope="col">Uso</th><th scope="col">Por que li assim</th></tr></thead><tbody>${tb.colunas.map((c, i) => `<tr><td><strong>${esc(c.nome)}</strong></td><td><select data-sent="${i}" aria-label="O que é ${esc(c.nome)}"${liga ? "" : " disabled"}>${opts(An.SENTIDOS.map(z => [z, An.ROTULOS[z]]), c.sentido)}</select></td><td>${pct(c.confianca)}${c.confianca < .6 ? '<br><small class="warn">Confira</small>' : ""}</td><td>${USO[c.uso]}</td><td class="wrap">${c.porque.map(z => esc(frase(z))).join(" ")}${c.alertas.length ? `<br><strong>Atenção:</strong> ${c.alertas.map(z => esc(frase(z))).join(" ")}` : ""}${c.sugestao ? `<div class="sugere"><span>Sugiro ${esc(oQueMuda(c.sugestao, D.col(t, c.nome)))}: ${esc(frase(c.sugestao.porque))}</span> <button type="button" data-aplica="${i}" aria-label="Aplicar a sugestão em ${esc(c.nome)}">Aplicar</button></div>` : ""}</td></tr>`).join("")}</tbody></table></div>${k === 0 ? '<p class="hint">Corrigir “O que é” ensina: colunas com nome parecido, em outras planilhas, passam a ser lidas do seu jeito.</p>' : ""}${vago}`; host.append(s);
          s.addEventListener("change", e => { const i = e.target.dataset.sent; if (i === undefined) return; const c = tb.colunas[i], sel = e.target, L = [...s.children].pop(); adiar(`sent:${t.id}:${c.nome}`, c.sentido, sel.value, () => { const l = aprender({ tipo: "coluna_sentido", coluna: c.nome, tabela: t.name, sentido: sel.value }); if (!s.isConnected) return; recado(L, l); c.sentido = sel.value; const n = An.coluna(t, D.col(t, c.nome), mem); if (n.sentido !== sel.value) L.insertAdjacentHTML("beforeend", `<p>Mesmo assim continuo lendo como ${esc(n.sentidoLabel.toLowerCase())}, porque o tipo da coluna em <a href="#dados">Dados</a> não permite outra leitura.</p>`); else { const tr = sel.closest("tr"); tr.children[2].textContent = pct(n.confianca); tr.children[3].textContent = USO[n.uso]; } }, 900); });
          s.addEventListener("click", e => { const b = e.target.closest("[data-aplica]"); if (!b) return; const c = tb.colunas[+b.dataset.aplica], g = c.sugestao; api.ajustarColuna(t.id, c.nome, g); if (!g.aprendida) { if (g.agg) aprender({ tipo: "coluna_agg", coluna: c.nome, tabela: t.name, agg: g.agg, sentido: c.sentido }); if (g.use !== undefined) aprender({ tipo: "coluna_uso", coluna: c.nome, tabela: t.name, use: g.use, sentido: c.sentido }); } notice(`Feito em ${c.nome}: ${oQueMuda(g, {}).replace(/ em vez de.*/, "")}. As análises já usam o novo ajuste.`); render(true); });
        });
      });
    };

    /* ---------- 4. Memória ---------- */
    const quando = s => { const d = new Date(s); return isNaN(d) ? "" : d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }); };
    Vw.memoria = function (raiz) {
      const L = Mm.licoes(mem), copia = ler(CHAVE + "-ilegivel") !== null, m = (An.modelo() || {}).metricas || {}, sec = html => { const e = document.createElement("section"); e.className = "sheet"; e.innerHTML = html; raiz.append(e); return e; };
      if (falha) raiz.insertAdjacentHTML("beforeend", `<div class="verdict alerta"><p><strong>${esc(falha)}</strong></p></div>`); if (ilegivel) raiz.insertAdjacentHTML("beforeend", '<div class="verdict alerta"><p><strong>A memória guardada estava ilegível, então comecei uma nova.</strong> A cópia antiga ficou neste navegador com o nome “marchado-memoria-ilegivel”.</p></div>');
      const s1 = sec(`<h3>O que aprendi com você</h3><p>${esc(Mm.resumo(mem).texto)}</p><div class="row"><label><input type="checkbox" id="liga"${liga ? " checked" : ""}> Aprender com o meu uso</label></div><p class="hint">${liga ? "Aprendo quando você cria ou remove uma medida ou tabela, muda uma coluna ou uma ligação, troca um gráfico, avalia uma decisão ou corrige uma pergunta." : "Desligado: nada novo é guardado. O que já aprendi continua valendo até você apagar."}</p>
        ${L.length ? `<ul class="out licoes">${L.map(l => `<li><div><p class="fala">${esc(l.texto)}</p><p class="hint">${esc(quando(l.quando))}</p></div><button type="button" data-tira="${esc(l.id)}" aria-label="Desfazer: ${esc(l.texto)}">Desfazer</button></li>`).join("")}</ul><p class="hint">Desfazer tira a lição e refaz o ajuste a partir das que sobraram. Medidas e tabelas já criadas continuam onde estão.</p>` : ""}`);
      s1.addEventListener("click", e => { const b = e.target.closest("[data-tira]"); if (!b) return; const i = L.findIndex(l => l.id === b.dataset.tira); desfazer(b.dataset.tira); notice("Lição desfeita."); render(true); const f = $$("[data-tira]")[Math.min(i, L.length - 2)] || $("#liga"); if (f) f.focus({ preventScroll: true }); });
      $("#liga", s1).addEventListener("change", e => { soltarTudo(); liga = e.target.checked; try { localStorage.setItem(CHAVE_LIGA, liga ? "1" : "0"); } catch { falha = "O navegador bloqueou o armazenamento: esta escolha vale só até você fechar a aba."; } render(true); const f = $("#liga"); if (f) f.focus({ preventScroll: true }); });
      const s2 = sec(`<h3>Levar, trazer ou apagar</h3><p>O arquivo serve para usar a mesma memória em outro navegador ou computador.</p><div class="row"><button type="button" data-exp${L.length ? "" : " disabled"}>Exportar memória</button><button type="button" data-imp>Importar memória</button><button type="button" data-apg${L.length || copia ? "" : " disabled"}>Apagar tudo</button><input type="file" accept=".json,application/json" hidden></div><div data-conf hidden></div>`), arq = $("input[type=file]", s2), conf = $("[data-conf]", s2);
      const confirmar = (texto, botao, fim) => { conf.hidden = false; conf.innerHTML = `<div class="verdict"><p><strong>${texto}</strong></p><div class="row"><button type="button" class="main" data-sim>${botao}</button><button type="button" data-nao>Cancelar</button></div></div>`; $("[data-nao]", conf).onclick = () => { conf.hidden = true; $("[data-apg]", s2).focus(); }; $("[data-sim]", conf).onclick = fim; $("[data-nao]", conf).focus(); };
      s2.addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; if (b.hasAttribute("data-exp")) { C.save(`marchado-memoria-${api.stamp()}.json`, Mm.exportar(mem), "application/json"); notice("Memória exportada. Procure na pasta de downloads."); } if (b.hasAttribute("data-imp")) arq.click(); if (b.hasAttribute("data-apg")) confirmar(`Apagar ${L.length ? pl(L.length, "lição", "lições") : "a cópia da memória ilegível"}? Não dá para voltar atrás, a não ser por um arquivo exportado.`, "Apagar", () => { Mm.apagar(mem); try { localStorage.removeItem(CHAVE + "-ilegivel"); localStorage.removeItem("machado-memoria-ilegivel"); localStorage.removeItem("machado-memoria"); localStorage.removeItem("machado-aprender"); } catch { /* sem acesso não há cópia */ } ilegivel = false; gravar(); notice("Memória apagada. Voltei ao que sabia no começo."); render(true); }); });
      arq.addEventListener("change", async () => { const f = arq.files[0]; arq.value = ""; if (!f) return; let n; try { n = Mm.importar(await f.text()); } catch (x) { return notice(`Não importei: ${x.message}.`, true); } const poe = () => { mem = n; ilegivel = false; gravar(); notice(`${pl(n.licoes.length, "lição importada", "lições importadas")}.`); render(true); }; mem.licoes.length ? confirmar(`Importar troca ${pl(mem.licoes.length, "lição atual", "lições atuais")} por ${num(n.licoes.length)} do arquivo.`, "Trocar", poe) : poe(); });
      sec(`<h3>O que fica guardado</h3><ul class="pq"><li><strong>Fica:</strong> nomes de colunas e de tabelas, as escolhas que você fez, as perguntas que corrigiu, os títulos das decisões que avaliou e a definição das medidas.</li><li><strong>Pode aparecer:</strong> um valor dos seus dados dentro de um desses textos, como o nome de uma loja em uma pergunta, em uma decisão avaliada ou em uma medida do tipo “% Pago”.</li><li><strong>Não fica:</strong> nenhuma linha das suas planilhas e nenhum arquivo.</li><li><strong>Onde:</strong> só neste navegador, nesta máquina. Fechar a aba não apaga; o botão acima apaga. Quem usa este mesmo navegador pode ler.</li></ul>`);
      sec(`<h3>Que IA é esta</h3><p>Uma IA própria e pequena, treinada do zero para este site. Não é uma LLM: não conversa sobre qualquer assunto, não escreve textos livres e não conhece nada fora dos seus dados.</p><ul class="pq"><li>Três redes neurais pequenas fazem três coisas: dizem o que cada coluna é, o que a sua pergunta quer e que tipo de gráfico combina.</li><li>Nenhum número mostrado sai delas. Os totais, os testes e as previsões vêm da mesma estatística das outras telas.</li>${m.sentido && m.intencao ? `<li>Com nomes e frases que não viu no treino, acertou ${pct(m.sentido.separado)} dos sentidos de coluna e ${pct(m.intencao.separado)} das perguntas${m.sentido.prova && m.intencao.prova ? ` em exemplos gerados, e ${pct(m.sentido.prova)} e ${pct(m.intencao.prova)} em provas escritas à parte` : ""}. Ela erra: por isso mostra a confiança e aceita correção.</li>` : ""}<li>A escolha de gráficos foi treinada com regras de boa visualização, não com escolhas de pessoas. As suas escolhas ajustam essa base.</li></ul>`);
    };

    /* ---------- Entrada ---------- */
    const ABAS = [["investigacao", "Investigação"], ["perguntar", "Perguntar"], ["estrutura", "Estrutura"], ["memoria", "Memória"]];
    function ver(s) {
      const k = Vw[s] ? s : "investigacao"; soltarTudo(); head("Analista", "Uma IA pequena que roda aqui no navegador lê os seus dados e propõe o que fazer. Ela entende e escolhe; os números saem da estatística do site."); sub("analista", ABAS, k);
      if (!An.pronto()) return empty("O modelo da IA não foi carregado", "Falta o arquivo js/ia-modelo.js. As outras telas funcionam sem ele."); if (k !== "memoria" && !st.tables.length) return empty("Ainda não há dados", "Traga uma planilha ou abra o exemplo fictício para o Analista trabalhar.", "#dados", "Ir para Dados");
      if (k !== "memoria") source(); const raiz = node('<div class="analista"></div>');
      raiz.addEventListener("click", e => { const b = e.target.closest("[data-desfaz]"); if (!b) return; desfazer(b.dataset.desfaz); const v = b.closest(".voto"); if (v) { v.dataset.licao = ""; $$("[data-voto]", v).forEach(z => z.setAttribute("aria-pressed", "false")); } conversa.forEach(x => { if (x.licao && x.licao.id === b.dataset.desfaz) x.licao = null; }); b.closest(".licao").innerHTML = "<p>Desfeito. Essa lição não vale mais.</p>"; });
      Vw[k](raiz);
    }
    /** Aprende novos padrões e habilidades a partir de uma resposta ou arquivo de IA externa já decodificado. */
    function aprenderIA(texto, opcoes = {}) {
      if (!liga || !texto || !String(texto).trim()) return { total: 0, novas: 0, licoes: [] };
      let c = null; try { c = contexto(); } catch {}
      const extraidas = An.extrairLicoesIA(texto, c, opcoes);
      if (!extraidas.length) return { total: 0, novas: 0, licoes: [] };
      const antes = new Set(mem.licoes.map(l => `${l.tipo}:${(l.dados && l.dados.titulo) || ""}`));
      let novas = 0;
      for (const ev of extraidas) {
        const ch = `ia_externa:${ev.titulo}`;
        if (antes.has(ch)) continue;
        const antesLen = mem.licoes.length;
        try { Mm.aprender(mem, ev, c); } catch (e) { console.error(e); }
        if (mem.licoes.length > antesLen || mem.licoes.some(l => l.tipo === "ia_externa" && l.dados.titulo === ev.titulo)) {
          antes.add(ch); novas++;
        }
      }
      if (novas) gravar();
      return { total: extraidas.length, novas, licoes: extraidas };
    }
    return { ver, aprender, aprenderIA, mudouColuna, mudouRel, trocouGrafico, ajustouGrafico };
  };
})(window);
