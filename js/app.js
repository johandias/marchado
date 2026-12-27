"use strict";
/* =========================================================================
   Marchado: aplicação
   Estado, navegação e telas. O cálculo mora em stats/data/insights.
   ========================================================================= */
(function () {
  const S = Stats, D = Data, C = Charts, A = Insights, Me = Measures, Dc = Dic, { esc, num, pct, short } = C;
  const $ = (q, r = document) => r.querySelector(q), $$ = (q, r = document) => [...r.querySelectorAll(q)], main = $("#conteudo");
  const st = { tables: [], rels: [], base: null, source: null, filters: [], open: null, model: null, ds: null, measures: [], paradas: [], provisorias: new Map(), o: {} };
  /* Medidas entram nos seletores como "medida:<id>", ao lado dos nomes de coluna. */
  const MP = "medida:", asM = v => (typeof v === "string" && v.startsWith(MP) ? Me.get(st.measures, v.slice(MP.length)) || st.provisorias.get(v.slice(MP.length)) || null : null), mKey = m => MP + m.id;
  const mOpts = () => st.measures.map(m => [mKey(m), m.name]), mfmt = m => v => (v === null || v === undefined || !isFinite(v) ? "n/d" : m.fmt === "pct" ? pct(v, 1) : short(v));
  const MCHARTS = ["bar", "line", "heat"]; // medida é razão: não se reparte em fatias de um total
  const T = id => st.tables.find(t => t.id === id), pl = (n, a, b) => `${num(n)} ${n === 1 ? a : b}`;
  const lin = n => pl(n, "linha", "linhas"), colu = n => pl(n, "coluna", "colunas");

  let noticeTimer, noticeAt = 0; function notice(msg, err) { const n = $("#aviso"); clearTimeout(noticeTimer); noticeAt = Date.now(); n.hidden = !msg; n.className = "notice" + (err ? " err" : ""); n.textContent = msg || ""; if (msg && !err) noticeTimer = setTimeout(() => (n.hidden = true), 9000); }
  const opts = (list, val) => list.map(o => { const [v, l] = Array.isArray(o) ? o : [o, o]; return `<option value="${esc(v)}"${String(v) === String(val) ? " selected" : ""}>${esc(l)}</option>`; }).join("");
  let fid = 0; const field = (label, key, list, val) => { const id = "f" + ++fid; return `<div class="f"><label for="${id}">${esc(label)}</label><select id="${id}" data-k="${key}">${opts(list, val)}</select></div>`; };
  const names = cs => cs.map(c => c.name), pick = (cur, list, def) => (list.includes(cur) ? cur : def !== undefined && list.includes(def) ? def : list[0]);
  const node = html => { const t = document.createElement("template"); t.innerHTML = html.trim(); const e = t.content.firstElementChild; main.append(e); return e; };
  const head = (title, text, extra = "") => node(`<div class="head"><div><h2>${title}</h2>${text ? `<p>${text}</p>` : ""}</div>${extra}</div>`);
  const empty = (t, p, href, l) => node(`<div class="empty"><h2>${t}</h2><p>${p}</p>${href ? `<a href="${href}">${l}</a>` : ""}</div>`);
  /** Mostra que está calculando antes de ocupar o navegador. */
  const busy = (host, msg, fn) => { host.innerHTML = `<p class="muted" role="status">${esc(msg)}</p>`; setTimeout(() => { if (!host.isConnected) return; host.innerHTML = ""; try { fn(); } catch (e) { console.error(e); host.innerHTML = `<p class="notice err">Não foi possível concluir: ${esc(e.message)}. Tente outras colunas.</p>`; } }, 40); };
  const bind = (host, o, run) => host.addEventListener("change", e => { const k = e.target.dataset.k; if (!k) return; o[k] = e.target.type === "number" ? +e.target.value : e.target.value; run(k); });

  /* ---------- Fonte ativa ---------- */
  function invalidate() { st.model = null; st.ds = null; }
  /** Tabela criada pelo Analista resume outra: vale como fonte própria, mas não vira principal nem se liga sozinha, senão o mesmo valor contaria duas vezes. */
  const origem = () => { const r = st.tables.filter(t => !t.derivada); return r.length ? r : st.tables; };
  /** O que a IA aprende com uma escolha da pessoa. Sem os arquivos da IA, o resto do site segue igual. */
  const ensina = (como, ...a) => { try { return Tela ? Tela[como](...a) : null; } catch (e) { console.error(e); return null; } };
  function source() {
    if (!st.tables.length) return null; const active = st.rels.some(r => r.on && T(r.a) && T(r.b));
    if (!T(st.base)) st.base = D.suggestBase(origem(), st.rels).id; if (st.source === "model" ? !active : !T(st.source)) st.source = active ? "model" : [...origem()].sort((a, b) => b.n - a.n)[0].id;
    if (st.source !== "model") return T(st.source); if (!st.model) st.model = D.buildModel(origem(), st.rels, st.base); return st.model;
  }
  function ds() { if (st.ds) return st.ds; const s = source(); if (!s) return null; const ms = [...st.measures, ...st.paradas]; st.measures = ms.filter(m => Me.valid(s, m)); st.paradas = ms.filter(m => !Me.valid(s, m)); /* a medida que não cabe nesta fonte volta quando a fonte dela voltar */ st.filters = st.filters.filter(f => D.col(s, f.col)); const f = D.filter(s, st.filters); st.ds = { ...f, cols: f.cols }; return st.ds; }
  const cache = new WeakMap(), memo = (t, k, fn) => { let m = cache.get(t); if (!m) cache.set(t, (m = {})); return k in m ? m[k] : (m[k] = fn()); };

  function contextBar(view) {
    const bar = $("#contexto"); if (!st.tables.length || ["dados", "relacoes"].includes(view)) { bar.hidden = true; st.fd = null; return; } bar.hidden = false;
    const s = source(), t = ds(), fc = s.cols.filter(c => c.use && (c.kind === "num" || c.kind === "date" || (c.kind === "cat" && c.unique > 1)));
    const on = st.rels.some(r => r.on), src = [...(on ? [["model", "Tabelas relacionadas"]] : []), ...st.tables.map(x => [x.id, x.name])];
    const chips = st.filters.map((f, i) => `<span class="chip"><button type="button" data-ed="${i}">${esc(D.filterLabel(s, f))}</button><button type="button" data-rm="${i}" aria-label="Remover filtro ${esc(D.filterLabel(s, f))}">×</button></span>`).join("");
    bar.innerHTML = field("Analisando", "source", src, st.source) + (fc.length ? field("Filtrar por", "fcol", [["", "Escolha a coluna"], ...names(fc)], (st.fd && st.fd.col) || "") : "") +
      `<div class="chips">${chips}${st.filters.length > 1 ? '<button type="button" data-clear>Limpar filtros</button>' : ""}</div><span class="size">${lin(t.n)}${t.n !== s.n ? ` de ${num(s.n)}` : ""}, ${colu(t.cols.length)}</span><div class="fpanel" hidden></div>`;
    const panel = $(".fpanel", bar), close = () => { st.fd = null; panel.hidden = true; panel.innerHTML = ""; const sel = $('[data-k="fcol"]', bar); if (sel) sel.value = ""; };
    const vals = name => { const c = D.col(s, name), m = new Map(); for (const v of c.values) { const k = v === null ? "" : String(v); m.set(k, (m.get(k) || 0) + 1); } return m; };
    const open = name => {
      const c = D.col(s, name); if (!c) return close(); const cur = st.filters.find(f => f.col === name);
      st.fd = c.kind === "cat"
        ? { col: name, kind: "cat", q: "", sel: new Set(cur && cur.values ? cur.values : cur ? [cur.value] : [...vals(name).keys()]) }
        : { col: name, kind: c.kind, op: (cur && cur.op) || "gte", a: cur && cur.a !== undefined ? cur.a : null, b: cur && cur.b !== undefined ? cur.b : null };
      paint();
    };
    const hits = () => { const d = st.fd, all = [...vals(d.col).keys()].sort((a, b) => String(a).localeCompare(String(b), "pt-BR", { numeric: true })), q = d.q.trim().toLowerCase(); return { all, hit: q ? all.filter(v => v.toLowerCase().includes(q)) : all }; };
    const listHTML = () => { const d = st.fd, cnt = vals(d.col), { hit } = hits(), show = hit.slice(0, 400); return show.map(v => `<label><input type="checkbox" data-v="${esc(v)}"${d.sel.has(v) ? " checked" : ""}> <span>${esc(v === "" ? "(vazio)" : v)}</span> <span class="muted">${num(cnt.get(v))}</span></label>`).join("") + (hit.length > show.length ? `<p class="hint">Mostrando 400 de ${num(hit.length)} valores. Use a busca para achar o resto.</p>` : "") + (hit.length ? "" : "<p class=\"hint\">Nenhum valor com esse texto.</p>"); };
    const mark = () => { const d = st.fd, { all } = hits(), c = $("[data-count]", panel); if (c) c.textContent = `${num(d.sel.size)} de ${num(all.length)} marcados`; };
    function paint() {
      const d = st.fd; if (!d) return close(); const c = D.col(s, d.col); panel.hidden = false;
      if (d.kind === "cat") {
        const { all } = hits();
        panel.innerHTML = `<div class="frow"><strong>${esc(d.col)}</strong><input type="search" data-fq placeholder="Procurar valor" value="${esc(d.q)}" aria-label="Procurar valor em ${esc(d.col)}"><button type="button" data-all>Marcar todos</button><button type="button" data-none>Desmarcar todos</button><span class="muted" data-count>${num(d.sel.size)} de ${num(all.length)} marcados</span></div><div class="fvals" role="group" aria-label="Valores de ${esc(d.col)}">${listHTML()}</div><div class="frow"><button type="button" class="main" data-apply>Aplicar filtro</button><button type="button" data-cancel>Fechar</button><span class="hint">Marcar todos é o mesmo que não filtrar esta coluna.</span></div>`;
      } else {
        const dt = d.kind === "date", v = c.values.filter(x => x !== null), lo = Math.min(...v), hi = Math.max(...v), shw = x => (dt ? D.fmtDate(x) : num(x));
        const inp = (k, val) => dt ? `<input type="date" data-n="${k}" value="${val === null || val === undefined || !isFinite(val) ? "" : new Date(+val).toISOString().slice(0, 10)}">` : `<input type="text" inputmode="decimal" data-n="${k}" value="${val === null || val === undefined ? "" : esc(String(val))}">`;
        panel.innerHTML = `<div class="frow"><strong>${esc(d.col)}</strong>${field("Condição", "fop", Object.entries(D.OPS), d.op)}<div class="f"><span>${d.op === "entre" ? "De" : "Valor"}</span>${inp("a", d.a)}</div>${d.op === "entre" ? `<div class="f"><span>Até</span>${inp("b", d.b)}</div>` : ""}<button type="button" class="main" data-apply>Aplicar filtro</button><button type="button" data-cancel>Fechar</button></div><p class="hint">${v.length ? `Esta coluna vai de ${shw(lo)} a ${shw(hi)}.` : "Coluna sem valores."}</p>`;
      }
    }
    /* As colunas de data estão em UTC, e a data final vale até o último instante do dia, mesmo quando a coluna tem hora. */
    const DIA = 864e5, ini = v => Math.floor(v / DIA) * DIA, fim = v => ini(v) + DIA - 1;
    const diaTodo = (d, c) => (d.op === "entre" ? { col: d.col, op: "entre", a: ini(Math.min(d.a, d.b)), b: fim(Math.max(d.a, d.b)) } : d.op === "eq" && c.values.some(v => v !== null && v % DIA) ? { col: d.col, op: "entre", a: ini(d.a), b: fim(d.a) } : { col: d.col, op: d.op, a: d.op === "lte" ? fim(d.a) : ini(d.a), b: null });
    const apply = () => {
      const d = st.fd; if (!d) return; const rest = st.filters.filter(f => f.col !== d.col);
      if (d.kind === "cat") { const { all } = hits(); if (!d.sel.size) return notice("Marque pelo menos um valor.", true); st.filters = d.sel.size === all.length ? rest : [...rest, { col: d.col, values: [...d.sel] }]; }
      else { if (d.a === null || (d.op === "entre" && d.b === null)) return notice("Informe o valor da comparação.", true); st.filters = [...rest, d.kind === "date" ? diaTodo(d, D.col(s, d.col)) : { col: d.col, op: d.op, a: d.a, b: d.b }]; }
      st.fd = null; st.ds = null; render();
    };
    bar.onchange = e => {
      const k = e.target.dataset.k;
      if (k === "source") { st.source = e.target.value; st.filters = []; st.fd = null; st.ds = null; return render(); }
      if (k === "fcol") return e.target.value ? open(e.target.value) : close();
      if (k === "fop" && st.fd) { st.fd.op = e.target.value; return paint(); }
      if (e.target.dataset.v !== undefined && st.fd) { const v = e.target.dataset.v; e.target.checked ? st.fd.sel.add(v) : st.fd.sel.delete(v); return mark(); }
      if (e.target.dataset.n && st.fd) { const raw = e.target.value.trim(), c = D.col(s, st.fd.col); st.fd[e.target.dataset.n] = raw === "" ? null : st.fd.kind === "date" ? Date.parse(raw + "T00:00:00Z") : D.toNumber(raw, c.fmt); }
    };
    bar.oninput = e => { if (e.target.dataset.fq !== undefined && st.fd) { st.fd.q = e.target.value; const box = $(".fvals", panel); if (box) box.innerHTML = listHTML(); } };
    bar.onclick = e => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.rm !== undefined) { st.filters.splice(+b.dataset.rm, 1); st.fd = null; st.ds = null; render(); }
      else if (b.dataset.ed !== undefined) open(st.filters[+b.dataset.ed].col);
      else if (b.hasAttribute("data-clear")) { st.filters = []; st.fd = null; st.ds = null; render(); }
      else if (b.hasAttribute("data-all") && st.fd) { hits().hit.forEach(v => st.fd.sel.add(v)); $$("input[data-v]", panel).forEach(i => (i.checked = true)); mark(); }
      else if (b.hasAttribute("data-none") && st.fd) { hits().hit.forEach(v => st.fd.sel.delete(v)); $$("input[data-v]", panel).forEach(i => (i.checked = false)); mark(); }
      else if (b.hasAttribute("data-cancel")) close();
      else if (b.hasAttribute("data-apply")) apply();
    };
    if (st.fd) { const sel = $('[data-k="fcol"]', bar); if (sel) sel.value = st.fd.col; paint(); }
  }


  /* ---------- Entrada ---------- */
  const nomeLivre = nome => { let n = nome, k = 2; while (st.tables.some(x => x.name === n)) n = `${nome} (${k++})`; return n; };
  /** Guarda a tabela que o Analista montou, sem mexer na fonte, nas ligações nem nos filtros em uso. */
  function addDerivada(t) { t.name = nomeLivre(t.name); const s = source(), F = [...st.filters, ...((t.derivada.receita || {}).filtros || [])]; t.derivada.recorte = [...new Set(F.map(f => D.filterLabel(s, f)))]; st.tables.push(t); return t; }
  const origemTxt = t => { const d = t.derivada; return `Criada pelo Analista a partir de ${d.de}${d.por.length ? `, por ${d.por.map((p, i) => (d.receita.periodo && i === d.por.length - 1 && D.PERIODS[p] ? D.PERIODS[p].toLowerCase() : p)).join(" e ")}` : ""}${d.recorte && d.recorte.length ? `, com ${d.recorte.join("; ")}` : ""}. É uma foto daquele momento: mudar a origem não a atualiza.`; };
  function addTables(list) {
    for (const t of list) { t.name = nomeLivre(t.name); st.tables.push(t); }
    const sug = D.suggestRelations(origem()); st.rels = [...st.rels, ...sug.filter(s => !st.rels.some(r => (r.a === s.a && r.b === s.b) || (r.a === s.b && r.b === s.a)))];
    st.base = D.suggestBase(origem(), st.rels).id; st.open = list[0].id; const on = st.rels.filter(r => r.on).length; st.source = on ? "model" : null; st.filters = []; invalidate();
    notice(`${pl(list.length, "tabela lida", "tabelas lidas")}.${on ? ` ${pl(on, "ligação encontrada", "ligações encontradas")} entre elas: confira em Relações.` : ""}`); if (route().view !== "dados") location.hash = "#dados"; else render();
  }
  async function readFiles(files) {
    const got = [], bad = []; notice(`Lendo ${pl(files.length, "arquivo", "arquivos")}.`);
    for (const f of files) { try { const r = D.parseFile(f.name, await f.arrayBuffer(), { Papa, XLSX }); if (!r.length) throw new Error("não há linhas de dados"); got.push(...r); } catch (e) { bad.push(`${f.name}: ${e.message}`); } }
    if (got.length) addTables(got); if (bad.length) notice(`Não consegui ler ${bad.join("; ")}.`, true);
  }
  function example() { const te = new TextEncoder(); addTables(Object.entries(buildExample(S.rng)).flatMap(([n, s]) => D.parseFile(n, te.encode(s), { Papa, XLSX }))); }
  /** O que o site é, para quem chega sem contexto. */
  function purpose() {
    node(`<section class="sheet purpose"><h2>Para que serve o Marchado</h2><p class="lede">Uma ferramenta de análise de dados que roda inteira no seu navegador. Você traz a planilha ou o resultado da consulta; ele entende as colunas, liga as tabelas, mede, testa cada padrão contra o acaso, explica em português o que encontrou e projeta o que vem pela frente.</p>
      <div class="three">
        <div><h3>Análise que conclui</h3><p>Distribuições, diferenças entre grupos, correlações com correção para múltiplos testes, agrupamentos, tendência, sazonalidade, registros fora do padrão, oito modelos de previsão testados no seu próprio histórico e estimativa supervisionada com validação cruzada. Cada achado vem com o tamanho do efeito, o quanto pode ser acaso e o que fazer a seguir.</p></div>
        <div><h3>Os dados ficam com você</h3><p>Não existe servidor, conta nem nuvem. O arquivo é lido e calculado nesta página, e fechar a aba apaga os dados. Ficam guardados neste navegador só o tema, as preferências que o Analista aprendeu com você e, se você salvar, a chave da IA externa. Funciona sem internet, inclusive abrindo o arquivo direto do disco. Quando você quiser a leitura de uma IA, a tela IA monta um pacote em que as colunas escolhidas viram rótulos; a tabela que liga rótulo e valor não vai junto, e a resposta é decodificada aqui.</p></div>
        <div><h3>Pronto para usar no trabalho</h3><p>Todo gráfico tem a tabela equivalente, exportação em SVG, PNG, Excel, CSV e JSON, e um relatório em uma página que abre em qualquer navegador e imprime em PDF. Medidas como soma de resultado dividida por soma de meta são recalculadas em cada agrupamento.</p></div>
      </div>
      <p class="hint">Há uma IA própria e pequena aqui dentro, treinada do zero para este site. Ela não é uma LLM: entende as colunas e as perguntas e escolhe o que mostrar. Quem calcula é a estatística, com o método descrito em cada achado.</p></section>`);
  }
  function dropZone(compact) {
    const e = node(compact ? `<div class="drop compact"><div class="row"><p>Solte mais arquivos aqui para juntar outras tabelas.</p><button type="button" data-a="file">Adicionar arquivos</button></div><input type="file" multiple hidden accept=".xlsx,.xls,.xlsm,.csv,.tsv,.txt,.json"></div>`
      : `<div class="drop"><h2>Solte aqui suas planilhas</h2><p>Pode ser mais de uma. O Marchado lê as tabelas, descobre como elas se ligam e mostra o que há de relevante nelas.</p><div class="row"><button type="button" class="main" data-a="file">Escolher arquivos</button><button type="button" data-a="ex">Abrir exemplo fictício com 4 tabelas</button></div><input type="file" multiple hidden accept=".xlsx,.xls,.xlsm,.csv,.tsv,.txt,.json"></div>`);
    const inp = $("input", e); e.addEventListener("click", x => { const a = x.target.dataset.a; if (a === "file") inp.click(); if (a === "ex") example(); }); inp.addEventListener("change", () => { const f = [...inp.files]; inp.value = ""; if (f.length) readFiles(f); });
  }
  addEventListener("dragover", e => { e.preventDefault(); const d = $(".drop"); if (d) d.classList.add("over"); }); addEventListener("dragleave", e => { if (!e.relatedTarget) { const d = $(".drop"); if (d) d.classList.remove("over"); } });
  addEventListener("drop", e => { e.preventDefault(); const d = $(".drop"); if (d) d.classList.remove("over"); if (e.dataTransfer.files.length) readFiles([...e.dataTransfer.files]); });

  const V = {};
  /** Coluna alterada entra como tabela nova na lista: o que foi calculado sobre a anterior deixa de valer sozinho. */
  const trocarTabela = t => { const n = { ...t, cols: t.cols.map(c => ({ ...c })) }; st.tables = st.tables.map(x => (x.id === t.id ? n : x)); return n; };
  V.dados = function () {
    if (!st.tables.length) { dropZone(false); node(`<div class="after"><p><strong>Lê</strong> Excel (cada aba vira uma tabela), CSV e JSON. Entende 1.234,56 e 1,234.56, datas em vários formatos e acentos de CSV exportado pelo Excel.</p><p><strong>Dados de banco:</strong> exporte o resultado da consulta em CSV ou Excel, ou use o bloco separado de SQL Server abaixo.</p></div>`); pythonCard(); purpose(); sqlBlock(); return; }
    const on = st.rels.filter(r => r.on).length; head("Dados", "Confira como cada coluna foi entendida. Mudar o tipo refaz todas as análises.", `<div class="row"><a class="btn" href="${st.rels.length ? "#relacoes" : "#achados"}">${st.rels.length ? `Conferir ${pl(on, "ligação", "ligações")}` : "Ver achados"}</a></div>`); dropZone(true); if (!T(st.open)) st.open = st.tables[0].id;
    const box = node(`<section class="sheet"><h3>${pl(st.tables.length, "tabela", "tabelas")}</h3><ul class="tables">${st.tables.map(t => `<li><span class="nm">${esc(t.name)}<small>${lin(t.n)}, ${colu(t.cols.length)}${t.derivada ? `. ${esc(origemTxt(t))}` : ""}</small></span><button type="button" data-open="${t.id}" aria-pressed="${t.id === st.open}">Ver colunas</button><button type="button" data-del="${t.id}" aria-label="Remover ${esc(t.name)}">Remover</button></li>`).join("")}</ul></section>`);
    box.addEventListener("click", e => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.open) { st.open = b.dataset.open; render(); } if (b.dataset.del) { st.tables = st.tables.filter(t => t.id !== b.dataset.del); st.rels = st.rels.filter(r => r.a !== b.dataset.del && r.b !== b.dataset.del); invalidate(); render(); } });
    pythonCard();
    let t = T(st.open); const cs = node(`<section class="sheet"><h3>Colunas de ${esc(t.name)}</h3><p>Desmarque o que não deve entrar nas análises.</p><div class="scroll"><table><thead><tr><th scope="col">Usar</th><th scope="col">Coluna</th><th scope="col">Tipo</th><th scope="col">Preenchido</th><th scope="col" class="r">Distintos</th><th scope="col">Exemplos</th><th scope="col">Somar ou tirar média</th></tr></thead><tbody>${t.cols.map((c, i) => `<tr><td><input type="checkbox" data-use="${i}" aria-label="Usar ${esc(c.name)}"${c.use ? " checked" : ""}></td><td><strong>${esc(c.name)}</strong></td><td><select data-role="${i}" aria-label="Tipo de ${esc(c.name)}">${opts(Object.entries(D.ROLES), c.role)}</select></td><td><span class="meter" aria-hidden="true"><i style="width:${(1 - c.missing) * 100}%"></i></span>${pct(1 - c.missing, 1)}</td><td class="r">${num(c.unique)}</td><td>${[...new Set(c.values.filter(v => v !== null).slice(0, 60))].slice(0, 3).map(v => esc(C.cut(c.kind === "date" ? D.fmtDate(v) : c.kind === "num" ? num(v) : v, 20))).join("; ")}</td><td>${c.role === "numeric" ? `<select data-agg="${i}" aria-label="Como resumir ${esc(c.name)}">${opts([["sum", "Somar"], ["mean", "Média"]], c.agg)}</select>` : ""}</td></tr>`).join("")}</tbody></table></div></section>`);
    cs.addEventListener("change", e => { const d = e.target.dataset, i = d.role || d.use || d.agg; if (i === undefined) return; const antes = t.cols[i]; t = trocarTabela(t); if (d.role !== undefined) { const c = t.cols[d.role]; D.setRole(c, e.target.value); D.annotate(t); if (c.invalid) notice(`${pl(c.invalid, "valor de", "valores de")} ${c.name} não ${c.invalid === 1 ? "cabe" : "cabem"} nesse tipo e ${c.invalid === 1 ? "ficou" : "ficaram"} de fora.`); } else if (d.use !== undefined) t.cols[d.use].use = e.target.checked; else if (d.agg !== undefined) t.cols[d.agg].agg = e.target.value; invalidate(); if (!t.derivada) ensina("mudouColuna", t, antes, t.cols[i]); if (d.role !== undefined) { const id = `[data-role="${d.role}"]`; render(); const f = $(id); if (f) f.focus({ preventScroll: true }); } });
    node(`<section class="sheet"><h3>Primeiras linhas de ${esc(t.name)}</h3><div class="scroll"><table><thead><tr>${t.cols.map(c => `<th scope="col"${c.kind === "num" ? ' class="r"' : ""}>${esc(c.name)}</th>`).join("")}</tr></thead><tbody>${Array.from({ length: Math.min(12, t.n) }, (_, i) => `<tr>${t.cols.map(c => `<td${c.kind === "num" ? ' class="r"' : ""}>${esc(C.cut(c.values[i] === null ? "" : c.kind === "date" ? D.fmtDate(c.values[i]) : c.kind === "num" ? num(c.values[i]) : c.values[i], 40))}</td>`).join("")}</tr>`).join("")}</tbody></table></div></section>`);
    sqlBlock();
  };

  /* ---------- Relações ---------- */
  function relMap(rels) {
    const dep = new Map([[st.base, 0]]), edges = [], left = [...rels]; for (let g = 0; g < 60; g++) { const i = left.findIndex(r => dep.has(r.a) !== dep.has(r.b)); if (i < 0) break; const r = left.splice(i, 1)[0], [f, t] = dep.has(r.a) ? [r.a, r.b] : [r.b, r.a]; dep.set(t, dep.get(f) + 1); edges.push({ f, t, r }); }
    const lv = []; for (const [id, d] of dep) (lv[d] = lv[d] || []).push(id); const h = Math.max(...lv.map(l => l.length)) * 86 + 10, bw = 210, gap = 250, W = lv.length * bw + (lv.length - 1) * gap + 4, pos = new Map(); lv.forEach((l, d) => l.forEach((id, i) => pos.set(id, { x: 2 + d * (bw + gap), y: (h - l.length * 86) / 2 + i * 86 + 12 })));
    return `<div class="scroll" style="border:0"><svg class="map" style="min-width:${W}px;max-width:${W}px" viewBox="0 0 ${W} ${h}" role="img" aria-label="Mapa das tabelas ligadas a ${esc(T(st.base).name)}">${edges.map(({ f, t, r }) => { const a = pos.get(f), b = pos.get(t), x1 = a.x + bw, y1 = a.y + 31, y2 = b.y + 31; return `<path d="M${x1} ${y1}C${x1 + 90} ${y1} ${b.x - 110} ${y2} ${b.x} ${y2}"/><text class="k" text-anchor="end" x="${b.x - 10}" y="${y2 - 8}">${esc(C.cut(r.pairs.map(p => (r.a === f ? p.a : p.b)).join(" + "), 32))}</text>`; }).join("")}${[...pos].map(([id, p]) => `<g class="${id === st.base ? "b" : ""}"><rect x="${p.x}" y="${p.y}" width="${bw}" height="62" rx="4"/><text class="n" x="${p.x + 14}" y="${p.y + 26}">${esc(C.cut(T(id).name, 24))}</text><text x="${p.x + 14}" y="${p.y + 46}">${lin(T(id).n)}</text></g>`).join("")}</svg></div>`;
  }
  const CARD = { "1:1": (a, b) => `Uma linha de ${a} corresponde a uma de ${b}.`, "N:1": (a, b) => `Várias linhas de ${a} apontam para uma de ${b}. Nada se duplica ao juntar.`, "1:N": (a, b) => `Uma linha de ${a} tem várias em ${b}.`, "N:N": (a, b) => `A chave se repete nos dois lados: ${a} e ${b}. Acrescente outra coluna à chave, se houver, ou deixe resumir.` };
  V.relacoes = function () {
    const tabs = origem(), sig = r => (r.on ? "sim" : "nao") + JSON.stringify(r.pairs); if (tabs.length < 2) return empty("Relações pedem ao menos duas tabelas", st.tables.length ? "Adicione outro arquivo, ou uma planilha com mais abas, que tenha uma coluna em comum com a primeira." : "Comece trazendo seus arquivos.", "#dados", "Ir para Dados");
    source(); head("Relações entre tabelas", "Ligue as tabelas por uma ou mais colunas. O conjunto combinado alimenta todas as análises.");
    const logOf = r => r.on && st.model && st.model.log.find(l => l.rel === r.id); // "vários pares" só importa quando o lado que entra repete a chave
    const on = st.rels.filter(r => r.on), m = node(`<section class="sheet"><h3>Conjunto combinado</h3><div class="row">${field("Tabela principal", "base", tabs.map(t => [t.id, t.name]), st.base)}</div></section>`); m.addEventListener("change", e => { st.base = e.target.value; invalidate(); render(); });
    if (on.length) { m.insertAdjacentHTML("beforeend", relMap(on)); try { const x = st.model || (st.model = D.buildModel(tabs, st.rels, st.base)), b = T(st.base), out = tabs.filter(t => !x.joined.includes(t.name)); m.insertAdjacentHTML("beforeend", `<div class="verdict"><p><strong>${lin(x.n)} e ${colu(x.cols.length)}.</strong> ${x.n === b.n ? `Mantém exatamente as linhas de ${esc(b.name)}.` : `${esc(b.name)} tinha ${lin(b.n)}.`}</p>${x.log.map(l => `<p>${esc(l.table)}: ${l.skipped ? "não entrou, " + esc(l.skipped) : l.mode === "aggregate" ? `resumida por chave antes de juntar, ${num(l.matched)} de ${num(l.before)} linhas com par` : l.mode === "expand" ? `linhas repetidas para cada par, de ${num(l.before)} para ${num(l.after)}` : l.mode === "anti" ? `mantidas só as ${num(l.after)} linhas sem par` : `${num(l.matched)} de ${num(l.before)} linhas com par`}.</p>`).join("")}${x.cols.some(c => c.use && c.repeated && c.kind === "num") ? `<p>Valores que se repetem (como ${esc(x.cols.find(c => c.use && c.repeated && c.kind === "num").name)}) usam média, nunca soma, e contam uma vez por unidade nos testes.</p>` : ""}${out.length ? `<p>Fora do conjunto: ${esc(out.map(t => t.name).join(", "))}.</p>` : ""}</div><div class="row"><a class="btn" href="#achados">Ver achados do conjunto</a></div>`); } catch (e) { st.model = null; m.insertAdjacentHTML("beforeend", `<div class="verdict"><p><strong>Não foi possível juntar:</strong> ${esc(e.message)}.</p></div>`); } } else m.insertAdjacentHTML("beforeend", `<p>Nenhuma ligação ativa. Ative uma abaixo ou crie a sua.</p>`);
    const box = node(`<section class="sheet"><h3>Ligações</h3></section>`); st.rels.forEach((r, k) => {
      const a = T(r.a), b = T(r.b), i = D.inspect(a, b, r.pairs), used = i.uniqueA || i.uniqueB, na = `“${a.name}”`, nb = `“${b.name}”`, orphan = (n, ex, t) => (n ? `<p>${lin(n)} de ${esc(t)} sem par${ex.length ? `. Por exemplo: ${esc(ex.slice(0, 3).join(", "))}` : ""}.</p>` : "");
      const e = document.createElement("div"); e.className = "rel" + (r.on ? "" : " off"); e.innerHTML = `<div class="cap"><h4>${esc(a.name)} com ${esc(b.name)}</h4><label class="on"><input type="checkbox" data-on${r.on ? " checked" : ""}> Usar esta ligação</label></div><div class="body"><div class="pairs">${r.pairs.map((p, j) => `<div><select data-p="${j}" data-s="a" aria-label="Coluna de ${esc(a.name)}">${opts(names(a.cols), p.a)}</select> <span>igual a</span> <select data-p="${j}" data-s="b" aria-label="Coluna de ${esc(b.name)}">${opts(names(b.cols), p.b)}</select>${r.pairs.length > 1 ? `<button type="button" data-rmp="${j}">Tirar coluna</button>` : ""}</div>`).join("")}</div><div class="row"><button type="button" data-add>Acrescentar coluna à chave</button>${field("Quais linhas manter", "type", [["left", "Todas da principal"], ["inner", "Só as que têm par"], ["anti", "Só as que não têm par"]], r.type)}${(logOf(r) ? !["aggregate", "expand"].includes(logOf(r).mode) : i.uniqueA && i.uniqueB) ? "" : field("Quando houver vários pares", "many", [["aggregate", "Resumir antes de juntar"], ["expand", "Repetir as linhas"]], r.many)}<button type="button" data-del>Excluir ligação</button></div><div class="verdict"><p>${esc(CARD[i.card](na, nb))}</p>${orphan(i.orphansA, i.exA, a.name)}${orphan(i.orphansB, i.exB, b.name)}${!i.matchA ? "<p><strong>Nenhum valor coincide.</strong> Confira se escolheu as colunas certas.</p>" : ""}${r.many === "expand" && !used ? `<p><strong>Repetir geraria ${lin(i.expand)}</strong> e inflaria as somas.</p>` : ""}</div></div>`;
      const ch = () => { r.auto = false; invalidate(); render(); }; e.addEventListener("change", x => { const d = x.target.dataset, antes = sig(r); if (d.on !== undefined) { r.on = x.target.checked; if (r.on) st.source = "model"; } else if (d.p !== undefined) r.pairs[d.p][d.s] = x.target.value; else if (d.k) r[d.k] = x.target.value; if (d.on !== undefined || (d.p !== undefined && r.on)) ensina("mudouRel", r, antes, sig(r), r.on); ch(); });
      e.addEventListener("click", x => { const d = x.target.dataset, antes = sig(r), par = () => r.on && ensina("mudouRel", r, antes, sig(r), true); if (d.add !== undefined) { const ua = r.pairs.map(p => p.a), ub = r.pairs.map(p => p.b), ca = a.cols.find(c => !ua.includes(c.name) && b.cols.some(q => q.name === c.name && !ub.includes(q.name))) || a.cols.find(c => !ua.includes(c.name)), cb = ca && (b.cols.find(q => q.name === ca.name && !ub.includes(q.name)) || b.cols.find(q => !ub.includes(q.name))); if (!ca || !cb) return notice("Todas as colunas de uma das tabelas já estão na chave.", true); r.pairs.push({ a: ca.name, b: cb.name }); par(); ch(); } else if (d.rmp !== undefined) { r.pairs.splice(+d.rmp, 1); par(); ch(); } else if (d.del !== undefined) { ensina("mudouRel", r, antes, "nada", false); st.rels.splice(k, 1); invalidate(); render(); } }); box.append(e);
    });
    if (!st.rels.length) box.insertAdjacentHTML("beforeend", "<p>Nenhuma coluna em comum foi encontrada automaticamente. Se você sabe qual é a ligação, crie abaixo.</p>");
    const n = node(`<section class="sheet"><h3>Criar ligação</h3><div class="row">${field("Tabela", "a", tabs.map(t => [t.id, t.name]), tabs[0].id)}${field("Com a tabela", "b", tabs.map(t => [t.id, t.name]), tabs[1].id)}<button type="button" data-new>Criar ligação</button></div></section>`);
    $("[data-new]", n).addEventListener("click", () => { const a = T($("[data-k=a]", n).value), b = T($("[data-k=b]", n).value); if (a === b) return notice("Escolha duas tabelas diferentes.", true); if (st.rels.some(r => [r.a, r.b].includes(a.id) && [r.a, r.b].includes(b.id))) return notice("Essas tabelas já têm uma ligação. Acrescente a coluna nela.", true); const ca = a.cols.find(c => b.cols.some(q => q.name === c.name)) || a.cols[0], cb = b.cols.find(q => q.name === ca.name) || b.cols[0]; st.rels.push({ id: "m" + Date.now(), a: a.id, b: b.id, pairs: [{ a: ca.name, b: cb.name }], type: "left", many: "aggregate", on: true, auto: false }); if (ca.name === cb.name) { const r = st.rels[st.rels.length - 1]; ensina("mudouRel", r, "nada", sig(r), true); } st.source = "model"; invalidate(); render(); });
  };

  const need = () => { if (ds()) { if (ds().n) return true; empty("O filtro não deixou nenhuma linha", "Remova um dos filtros acima para voltar a ver as análises."); return false; } empty("Ainda não há dados", "Traga uma planilha ou abra o exemplo fictício para ver esta tela funcionando.", "#dados", "Ir para Dados"); return false; };
  const factDates = t => A.dates(t).filter(c => !c.ref).concat(A.dates(t).filter(c => c.ref)).sort((a, b) => !!a.ref - !!b.ref || b.unique - a.unique);

  /* ---------- Medidas ---------- */
  /** Entra na lista com nome livre. Tudo que cria medida passa por aqui. */
  function addMedida(m) { const b = m.name; let k = 2; while (st.measures.some(x => x.name === m.name)) m.name = `${b} (${k++})`; st.measures.push(m); return m; }
  V.medidas = function () {
    if (!st.tables.length) return empty("Ainda não há dados", "Traga uma planilha ou abra o exemplo para criar medidas sobre ela.", "#dados", "Ir para Dados");
    const s = source(), t = ds();
    head("Medidas", "Uma medida é uma conta refeita dentro de cada grupo. Somar uma coluna de porcentagem não dá a porcentagem do conjunto, e tirar a média dela dá o mesmo peso a uma meta de 50.000 e a outra de 90: a medida divide de novo a cada barra, ponto ou célula do gráfico.");
    const box = node(`<section class="sheet"><h3>Suas medidas</h3></section>`);
    if (!st.measures.length) box.insertAdjacentHTML("beforeend", "<p>Nenhuma medida ainda. Pegue uma das sugeridas abaixo ou monte a sua.</p>");
    else {
      box.insertAdjacentHTML("beforeend", `<div class="scroll"><table><thead><tr><th scope="col">Medida</th><th scope="col">Conta</th><th scope="col" class="r">No conjunto</th><th scope="col">Tirar</th></tr></thead><tbody>${st.measures.map(m => `<tr><td><strong>${esc(m.name)}</strong>${m.warn ? `<br><small class="warn">${esc(m.warn)}</small>` : ""}</td><td class="wrap">${esc(Me.formula(s, m))}</td><td class="r">${esc(mfmt(m)(Me.total(t, m)))}</td><td><button type="button" data-rm="${esc(m.id)}" aria-label="Remover ${esc(m.name)}">Remover</button></td></tr>`).join("")}</tbody></table></div><p class="hint">Aparecem em Explorar, em Análises no Tempo, em Previsões e nos números do topo de Achados.</p>`);
      box.addEventListener("click", e => { const b = e.target.closest("[data-rm]"); if (!b) return; const m = Me.get(st.measures, b.dataset.rm); st.measures = st.measures.filter(x => x !== m); ensina("aprender", { tipo: "medida_removida", medida: m, chave: m.chave }); render(); });
    }
    const nn = names(A.nums(s)), cn = names(s.cols.filter(c => c.use && c.kind === "cat" && c.unique >= 2 && c.unique <= 300)), kn = names(s.cols.filter(c => c.use && c.kind === "cat" && c.unique >= 2));
    const sug = memo(s, "sug" + st.measures.length, () => Me.suggest(s, st.measures));
    if (sug.length) {
      const g = node(`<section class="sheet"><h3>Sugeridas para estes dados</h3><p>Vieram dos nomes e dos valores das colunas. Confira a conta antes de usar.</p><ul class="out">${sug.map((m, i) => `<li><div><h4>${esc(m.name)}</h4><p>${esc(Me.formula(s, m))}</p><p class="muted">${esc(m.why)}</p>${m.warn ? `<p class="warn">${esc(m.warn)}</p>` : ""}</div><div class="row"><strong class="big">${esc(mfmt(m)(Me.total(t, m)))}</strong><button type="button" data-use="${i}">Usar</button></div></li>`).join("")}</ul></section>`);
      g.addEventListener("click", e => { const b = e.target.closest("[data-use]"); if (!b) return; ensina("aprender", { tipo: "medida_criada", medida: addMedida(sug[+b.dataset.use]) }); render(); });
    }
    if (!nn.length && !cn.length) return;
    const o = (st.o.md = st.o.md || {});
    o.kind = Me.KINDS[o.kind] ? o.kind : "ratio"; o.fmt = o.fmt === "pct" ? "pct" : "num"; o.aggA = o.aggA || "sum"; o.aggB = o.aggB || "sum";
    o.a = pick(o.a, nn); o.b = pick(o.b, nn, nn[1]); o.cat = pick(o.cat, cn); o.key = pick(o.key, kn);
    const vals = o.cat ? [...new Set(D.col(s, o.cat).values.filter(v => v !== null))].slice(0, 300) : [];
    if (!vals.includes(o.val)) o.val = vals[0];
    const build = () => (o.kind === "rate" ? { kind: "rate", cat: o.cat, value: o.val, fmt: o.fmt } : o.kind === "per" ? { kind: "per", a: o.a, aggA: o.aggA, b: o.key, fmt: o.fmt } : { kind: o.kind, a: o.a, aggA: o.aggA, b: o.b, aggB: o.aggB, fmt: o.fmt });
    const auto = m => (m.kind === "rate" ? `% ${m.value}` : m.kind === "per" ? `${m.a} por ${m.b}` : m.kind === "diff" ? `${m.a} menos ${m.b}` : `${m.a} por ${m.b}`);
    const f = node(`<section class="sheet"><h3>Montar uma medida</h3><div class="row" id="mctl"></div><p class="result" aria-live="polite"></p><div class="row"><button type="button" class="main" data-add>Adicionar medida</button></div></section>`), ctl = $("#mctl", f);
    const drawM = () => {
      const k = o.kind, ok = (k === "rate" && o.cat) || (k === "per" && o.a && o.key) || (["ratio", "avgratio", "diff"].includes(k) && o.a && o.b && o.a !== o.b);
      ctl.innerHTML = field("Tipo de conta", "kind", Object.entries(Me.KINDS), k)
        + (k === "rate" ? field("Coluna", "cat", cn, o.cat) + field("Igual a", "val", vals, o.val)
          : k === "per" ? field("Somar", "a", nn, o.a) + field("Cálculo", "aggA", Object.entries(Me.AGGS), o.aggA) + field("Por quantos", "key", kn, o.key)
            : field("Coluna A", "a", nn, o.a) + (k === "avgratio" ? "" : field("Cálculo de A", "aggA", Object.entries(Me.AGGS), o.aggA)) + field("Coluna B", "b", nn, o.b) + (k === "avgratio" ? "" : field("Cálculo de B", "aggB", Object.entries(Me.AGGS), o.aggB)))
        + field("Mostrar como", "fmt", Object.entries(Me.FMTS), o.fmt)
        + `<div class="f"><label for="mnome">Nome</label><input type="text" id="mnome" data-k="name" value="${esc(o.name || "")}" placeholder="${ok ? esc(auto(build())) : ""}"></div>`;
      const m = ok ? Me.make(build()) : null, v = m ? Me.total(t, m) : null;
      $(".result", f).innerHTML = m ? `${esc(mfmt(m)(v))}<small>${esc(Me.formula(s, m))}${v === null ? ". Não deu para calcular com estas colunas." : ""}</small>` : "<small>Escolha duas colunas diferentes.</small>";
      $("[data-add]", f).disabled = !m || v === null;
    };
    f.addEventListener("input", e => { if (e.target.dataset.k === "name") o.name = e.target.value; });
    bind(f, o, k => { if (k === "cat") o.val = undefined; drawM(); });
    $("[data-add]", f).addEventListener("click", () => { const m = Me.make(build()); m.name = (o.name || "").trim() || auto(m); addMedida(m); ensina("aprender", { tipo: "medida_criada", medida: m }); o.name = ""; notice(`Medida ${m.name} criada. Ela já aparece nos gráficos.`); render(); });
    drawM();
  };

  /* ---------- Achados ---------- */
  /* ---------- Ajuste dos gráficos dos achados ---------- */
  const EFIELDS = {
    scatter: t => [["num", "Medida vertical", names(A.nums(t))], ["num2", "Medida horizontal", names(A.nums(t))], ["split", "Separar por", [["", "Sem separação"], ...names(A.cats(t, 6))]]],
    box: t => [["tipo", "Gráfico", [["box", "Caixas"], ["bar", "Barras com a média"]]], ["num", "Número", names(A.nums(t))], ["cat", "Categoria", names(A.cats(t, 40))]],
    hist: t => [["num", "Número", names(A.nums(t))]],
    line: t => [["num", "Medida", [["", "Quantidade de linhas"], ...names(A.nums(t)), ...mOpts()]], ["agg", "Cálculo", Object.entries(D.AGGS)], ["date", "Data", names(factDates(t))], ["period", "Período", Object.entries(D.PERIODS)]],
    cross: t => [["cat", "Linhas", names(A.cats(t, 40))], ["split", "Colunas", names(A.cats(t, 40))]],
    win: t => [["num", "Medida", names(A.nums(t).filter(c => !c.repeated))], ["cat", "Repartir por", names(A.cats(t, 40))], ["L", "Voltar", [1, 2, 3, 4, 6, 7, 8, 12, 24].map(v => [v, String(v)])], ["p", "Unidade", Object.entries(D.PERIODS)]],
  };
  /** Uma frase com o que a conta diz sobre as colunas que estão no gráfico agora. */
  function quickStat(t, k, o) {
    try {
      if (k === "scatter") { const P = A.pair(t, D.col(t, o.num2), D.col(t, o.num)), r = P.x.length >= 4 ? S.pearson(P.x, P.y) : null, rho = P.x.length >= 4 ? S.spearman(P.x, P.y) : null; return r ? `Pearson ${num(r.r)}, Spearman ${rho ? num(rho.r) : "n/d"}, ${num(P.x.length)} pares, ${A.pLabel(r.p)}. Sem correção para vários testes: olhe como exploração.` : "Poucos pares preenchidos para medir a relação."; }
      if (k === "box") { const d = memo(t, "diff", () => A.differences(t)).find(x => x.num === o.num && x.cat === o.cat); return d ? `Kruskal-Wallis ${A.pLabel(d.q)} após correção, ômega² = ${num(d.omega2)}: ${q2(o.cat)} acompanha ${pct(d.omega2)} da variação de ${q2(o.num)}.` : "Sem teste pronto para esse par: veja as caixas."; }
      if (k === "cross") { const P = A.pair(t, D.col(t, o.cat), D.col(t, o.split)), r = S.cramer(P.x, P.y); return r ? `V de Cramér corrigido ${num(r.v)}, ${A.pLabel(r.p)}, ${num(r.n)} observações. Quanto mais perto de 1, mais uma coluna determina a outra.` : "Não deu para medir a associação entre essas duas."; }
      if (k === "hist") { const d = S.describe(A.unitValues(D.col(t, o.num)).v); return d ? `Média ${num(d.mean)}, mediana ${num(d.median)}, desvio ${num(d.sd)}, ${num(d.n)} valores.` : ""; }
    } catch { return ""; }
    return "";
  }
  const q2 = s => `\u201c${s}\u201d`;
  /** Monta o gráfico de composição: percentual de cada coluna dentro de cada linha. */
  function crossChart(t, o) {
    const a = D.col(t, o.cat), b = D.col(t, o.split); if (!a || !b) return { error: "Escolha duas categorias." };
    const P = A.pair(t, a, b), rows = [...new Set(P.x)].slice(0, 25), cols = [...new Set(P.y)].slice(0, 25);
    if (!rows.length || !cols.length) return { error: "Sem valores preenchidos nas duas colunas." };
    const M = rows.map(r => { const tot = P.x.filter(v => v === r).length; return cols.map(c => (tot ? P.x.reduce((s, v, i) => s + (v === r && P.y[i] === c), 0) / tot : null)); });
    return { title: `Composição de ${b.name} em cada ${a.name}`, sub: "Percentual dentro da linha", spec: { type: "heat", mode: "seq", rows, cols, values: M, fmt: v => pct(v) } };
  }
  /** Caixa de ajuste embaixo do gráfico de um achado: trocar colunas, janela e período sem sair da página. */
  function tweak(host, t, f, redraw) {
    const e = f.edit, fields = EFIELDS[e.kind]; if (!fields) return;
    const o = { tipo: e.kind, ...e }, orig = { ...o };
    const box = document.createElement("details"); box.className = "tweak"; host.append(box);
    const paint = first => {
      const L = fields(t).filter(x => x[2].length), changed = L.some(([k]) => String(o[k]) !== String(orig[k]));
      box.innerHTML = `<summary>Ajustar este gráfico</summary><div class="row">${L.map(([k, lb, list]) => field(lb, k, list, o[k])).join("")}</div><p class="hint">${changed ? "Gráfico ajustado por você." : "Troque as colunas e refaça a mesma conta com outro par."}</p>`;
      if (first) return;
      let r = null, stat = "", card = null;
      if (e.kind === "win") { const x = A.driverOne(t, o.num, o.cat, { date: o.date, p: o.p, L: +o.L }); card = x ? A.driverCard(x) : null; r = card ? card.chart : { error: "Não dá para repartir essa medida nessa janela." }; }
      else if (e.kind === "cross") { r = crossChart(t, o); stat = quickStat(t, e.kind, o); }
      else { r = makeChart(t, { type: o.tipo, num: o.num || "", num2: o.num2, cat: o.cat, split: o.split, date: o.date, agg: o.agg || "mean", period: o.period, top: 12 }); stat = quickStat(t, e.kind, o); }
      redraw(r, changed, stat, card);
    };
    box.addEventListener("change", ev => { const k = ev.target.dataset.k; if (!k) return; const era = o[k]; o[k] = ev.target.value; const open = box.open, g = { ...o, type: o.tipo === "cross" ? "heat" : o.tipo }; paint(false); box.open = open; const foco = $(`[data-k="${k}"]`, box); if (foco) foco.focus({ preventScroll: true }); if (k === "tipo") ensina("trocouGrafico", "achado", t, g, era); else ensina("ajustouGrafico", "achado", t, g); });
    paint(true); box.open = false;
  }
  function figures(t) {
    const derived = new Set(memo(t, "cor", () => A.correlations(t)).valid.filter(p => p.derived).map(p => p.b)), mixed = new Set(memo(t, "long", () => Me.longFormat(t)).flatMap(l => l.cols.map(c => c.col))), win = A.window(t);
    const rows = (a, b) => { const o = []; for (let i = 0; i < t.n; i++) { const v = win.d.values[i]; if (v !== null && v >= a && v < b) o.push(i); } return o; };
    const K = st.measures.slice(0, 3).map(m => ({ name: m.name, base: m.kind === "diff" ? "no conjunto" : "no conjunto todo", fmt: mfmt(m), on: idx => Me.value(t, m, idx) }));
    // soma de uma razão, ou de valores que misturam unidades, não é um indicador: fica de fora
    for (const c of A.nums(t).filter(x => !x.repeated && !derived.has(x.name) && !mixed.has(x.name) && !(x.ratio && x.agg === "sum")).sort((a, b) => (b.agg === "sum") - (a.agg === "sum") || b.filled - a.filled)) {
      if (K.length >= 4) break;
      K.push({ name: `${c.name} (${c.agg === "sum" ? "soma" : "média"})`, base: c.agg === "sum" ? "total" : "média", fmt: short, on: idx => { const v = []; for (const i of idx) if (c.values[i] !== null) v.push(c.values[i]); return v.length ? D.aggregate(v, c.agg) : null; } });
    }
    if (!K.length) return; const all = Me.all(t);
    node(`<dl class="figures">${K.map(k => { let s = k.base; if (win) { const a = k.on(rows(win.beg, win.mid)), b = k.on(rows(win.mid, win.end)); if (a && b !== null && isFinite(a / b)) s = `${b >= a ? "+" : "\u2212"}${pct(Math.abs(b / a - 1), 1)} ${A.janela(win.L, win.unit)} contra ${A.janelaAnt(win.L, win.unit)}`; } return `<div><dt>${esc(k.name)}</dt><dd>${esc(k.fmt(k.on(all)))}<small>${esc(s)}</small></dd></div>`; }).join("")}</dl>`);
  }
  /** Os números da medição ficam ao lado do gráfico, não no meio do texto. */
  const statStrip = L => `<ul class="stats">${L.filter(x => x && x[1] !== undefined && x[1] !== null && x[1] !== "").map(([k, v]) => `<li><span>${esc(k)}</span> <b>${esc(String(v))}</b></li>`).join("")}</ul>`;
  /** Resumo executivo: o que foi encontrado, o que preocupa e por onde começar, antes dos achados um a um. */
  function resumo(t, F, Q) { node(`<div class="verdict lead-sum">${sumParts(t, F, Q).join("")}</div>`); }
  /* ---------- Modo apresentação ---------- */
  function openPresentation() {
    if (!need()) return;
    const t = ds();
    const ctx = { t, S, D, A, Me, Dc, C, st, measures: st.measures || [], sourceLabel: st.source === "model" ? "Tabelas relacionadas" : (source() && source().name) || t.name };
    const built = (typeof Apresentacao !== "undefined" && Apresentacao.montar) ? Apresentacao.montar(ctx) : { slides: [], nome: t.name };
    const slides = built.slides || [];
    if (!slides.length) return notice("Não foi possível montar a apresentação.", true);

    let i = 0;
    const overlay = document.createElement("div");
    overlay.className = "apresentacao";
    overlay.setAttribute("role", "dialog");
    overlay.setAttribute("aria-label", "Apresentação dos achados");
    overlay.innerHTML = `
      <div class="ap-top">
        <div class="ap-brand"><img src="assets/logo-mark.svg" alt=""><span>marchado</span><small>Modo apresentação</small></div>
        <div class="ap-actions">
          <span class="ap-counter" data-ap-counter></span>
          <button type="button" class="ap-btn" data-ap-full>Tela cheia</button>
          <button type="button" class="ap-btn primary" data-ap-close>Fechar</button>
        </div>
      </div>
      <div class="ap-stage"><div class="ap-slide" data-ap-slide></div></div>
      <div class="ap-nav">
        <div class="ap-nav-row">
          <button type="button" class="ap-nav-btn" data-ap-prev aria-label="Slide anterior">&#8249;</button>
          <div class="ap-thumbs" data-ap-thumbs></div>
          <button type="button" class="ap-nav-btn" data-ap-next aria-label="Próximo slide">&#8250;</button>
        </div>
      </div>`;
    document.body.append(overlay);
    document.body.style.overflow = "hidden";

    const stage = overlay.querySelector("[data-ap-slide]");
    const thumbs = overlay.querySelector("[data-ap-thumbs]");
    const counter = overlay.querySelector("[data-ap-counter]");
    const btnPrev = overlay.querySelector("[data-ap-prev]");
    const btnNext = overlay.querySelector("[data-ap-next]");
    const btnFull = overlay.querySelector("[data-ap-full]");
    const btnClose = overlay.querySelector("[data-ap-close]");

    function chartHTML(chart, h) {
      if (!chart || !chart.spec) return "";
      const H = h || 260;
      const spec = { ...chart.spec, height: chart.spec.height || H, alt: chart.title || "Gráfico" };
      let svg = "";
      try { svg = C.draw(spec, 860).svg; } catch (e) { svg = `<p class="hint">Não foi possível renderizar este gráfico.</p>`; }
      return `<div class="ap-chart"><h3>${esc(chart.title || "")}</h3>${chart.sub ? `<p>${esc(chart.sub)}</p>` : ""}<div class="ap-chart-plot">${svg}</div></div>`;
    }

    function renderSlide() {
      const s = slides[i];
      counter.textContent = `${i + 1} / ${slides.length}`;
      btnPrev.disabled = i === 0;
      btnNext.disabled = i === slides.length - 1;
      thumbs.querySelectorAll(".ap-thumb").forEach((b, idx) => b.setAttribute("aria-current", idx === i ? "true" : "false"));
      const activeThumb = thumbs.children[i];
      if (activeThumb && activeThumb.scrollIntoView) activeThumb.scrollIntoView({ block: "nearest", inline: "nearest" });

      let html = "";
      if (s.kind === "cover") {
        html = `<div class="ap-slide-inner">
          <p class="ap-kicker">${esc(s.kicker)}</p>
          <h2 class="ap-title">${esc(s.title)}</h2>
          <p class="ap-lead">${esc(s.lead)}</p>
          <div class="ap-cover-grid">${(s.meta||[]).map(m => `<div class="ap-meta"><span class="k">${esc(m.label)}</span><span class="v">${esc(m.value)}</span></div>`).join("")}</div>
          <div class="ap-foot"><span>Marchado · análise local no navegador</span><span>${esc(new Date().toLocaleDateString("pt-BR"))}</span></div>
        </div>`;
      } else if (s.kind === "context") {
        html = `<div class="ap-slide-inner">
          <p class="ap-kicker">${esc(s.kicker)}</p>
          <h2 class="ap-title">${esc(s.title)}</h2>
          <p class="ap-lead">${esc(s.lead)}</p>
          <div class="ap-body single" style="margin-top:22px">
            <div class="ap-groups">${(s.grupos||[]).map(g => `<div class="ap-group"><h4>${esc(g.label)}</h4><ul>${g.items.map(it=>`<li>${esc(it)}</li>`).join("")}</ul></div>`).join("")}</div>
          </div>
          <div class="ap-foot"><span>${esc(s.note || "")}</span><span>Slide ${i+1}</span></div>
        </div>`;
      } else if (s.kind === "numbers") {
        const kpis = (s.numbers||[]).map(n => `<div class="ap-kpi"><span class="k">${esc(n.label)}</span><span class="v">${esc(n.value)}</span><span class="n">${esc(n.note||"")}</span></div>`).join("");
        html = `<div class="ap-slide-inner">
          <p class="ap-kicker">${esc(s.kicker)}</p>
          <h2 class="ap-title">${esc(s.title)}</h2>
          <p class="ap-lead">${esc(s.lead)}</p>
          <div class="ap-kpis">${kpis}</div>
          <div class="ap-body single" style="margin-top:18px;grid-template-columns:1fr">${chartHTML(s.chart, 240)}</div>
          <div class="ap-foot"><span>Indicadores calculados a partir da base carregada</span><span>Slide ${i+1}</span></div>
        </div>`;
      } else if (s.kind === "correlations") {
        const items = (s.items||[]).length
          ? `<div class="ap-corr-list">${s.items.map(it => `<div class="ap-corr"><div><strong>${esc(it.a)} × ${esc(it.b)}</strong><span>${esc(it.texto)}</span></div><div class="ap-pill">${esc(it.forca)}</div></div>`).join("")}</div>`
          : `<div class="ap-card" style="margin-top:22px"><p>Nenhuma correlação forte se destacou com os critérios estatísticos usados. Isso sugere relações mais fracas ou mais complexas entre as variáveis.</p></div>`;
        html = `<div class="ap-slide-inner">
          <p class="ap-kicker">${esc(s.kicker)}</p>
          <h2 class="ap-title">${esc(s.title)}</h2>
          <p class="ap-lead">${esc(s.lead)}</p>
          <div class="ap-body" style="grid-template-columns:${s.chart ? '1fr 1fr' : '1fr'}">
            <div>${items}</div>
            ${s.chart ? `<div>${chartHTML(s.chart, 260)}</div>` : ""}
          </div>
          <div class="ap-foot"><span>Correlação não implica causalidade</span><span>Slide ${i+1}</span></div>
        </div>`;
      } else if (s.kind === "conclusion") {
        html = `<div class="ap-slide-inner">
          <p class="ap-kicker">${esc(s.kicker)}</p>
          <h2 class="ap-title">${esc(s.title)}</h2>
          <p class="ap-lead">${esc(s.lead)}</p>
          <div class="ap-conclusions">${(s.conclusoes||[]).map(c => `<div class="ap-conc"><div class="n">${c.n}</div><h3>${esc(c.title)}</h3><p>${esc(c.text)}</p>${c.act ? `<p class="act">Próximo passo: ${esc(c.act)}</p>` : ""}</div>`).join("")}</div>
          <div class="ap-foot"><span>${esc(s.foot||"")}</span><span>Marchado</span></div>
        </div>`;
      } else {
        html = `<div class="ap-slide-inner"><p class="ap-kicker">Slide</p><h2 class="ap-title">${esc(s.title||"")}</h2><p class="ap-lead">${esc(s.lead||"")}</p></div>`;
      }
      stage.className = "ap-slide " + (s.kind === "cover" ? "ap-slide-cover" : "");
      stage.innerHTML = html;
    }

    slides.forEach((s, idx) => {
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ap-thumb";
      b.innerHTML = `<span class="n">Slide ${idx + 1}</span><span class="t">${esc(s.title || "")}</span>`;
      b.addEventListener("click", () => { i = idx; renderSlide(); });
      thumbs.append(b);
    });

    function go(delta) { const n = Math.max(0, Math.min(slides.length - 1, i + delta)); if (n !== i) { i = n; renderSlide(); } }
    function close() {
      document.removeEventListener("keydown", onKey);
      if (document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
      overlay.remove();
      document.body.style.overflow = "";
    }
    async function toggleFull() {
      try {
        if (!document.fullscreenElement) { await (overlay.requestFullscreen ? overlay.requestFullscreen() : Promise.reject()); }
        else { await document.exitFullscreen(); }
      } catch (e) { notice("O navegador não permitiu entrar em tela cheia.", true); }
    }
    function onKey(e) {
      if (e.key === "Escape") { e.preventDefault(); close(); }
      else if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === " ") { e.preventDefault(); go(1); }
      else if (e.key === "ArrowLeft" || e.key === "PageUp") { e.preventDefault(); go(-1); }
      else if (e.key === "Home") { e.preventDefault(); i = 0; renderSlide(); }
      else if (e.key === "End") { e.preventDefault(); i = slides.length - 1; renderSlide(); }
      else if (e.key.toLowerCase() === "f") { e.preventDefault(); toggleFull(); }
    }

    btnPrev.addEventListener("click", () => go(-1));
    btnNext.addEventListener("click", () => go(1));
    btnClose.addEventListener("click", close);
    btnFull.addEventListener("click", toggleFull);
    overlay.addEventListener("click", e => { if (e.target === overlay.querySelector(".ap-stage")) go(1); });
    document.addEventListener("keydown", onKey);
    document.addEventListener("fullscreenchange", () => { btnFull.textContent = document.fullscreenElement ? "Sair da tela cheia" : "Tela cheia"; });

    renderSlide();
    // enter fullscreen automatically as requested
    toggleFull();
  }

  V.achados = function () {
    if (!need()) return; const t = ds(), wait = node(`<p class="muted" role="status">Procurando padrões em ${lin(t.n)}.</p>`);
    setTimeout(() => { if (!wait.isConnected) return; const F = memo(t, "find", () => A.findings(t)), Q = memo(t, "qual", () => A.quality(t)); wait.remove(); const cats = [...new Set(F.map(f => f.cat))], cur = cats.includes(st.o.fcat) ? st.o.fcat : "";
      const h = head("Achados", F.length ? `${pl(F.length, "achado", "achados")}, do mais ao menos relevante. Abra “Como foi medido” para ver a conta e a margem de dúvida.` : "Leitura consolidada da base, com números, correlações e conclusões.", `<div class="row">${F.length ? field("Mostrar", "fcat", [["", "Todos os assuntos"], ...cats.map(c => [c, `${c} (${F.filter(f => f.cat === c).length})`])], cur) : ""}<button type="button" class="main" data-apresentacao>Modo apresentação</button></div>`);
      h.addEventListener("change", e => { if (e.target.dataset.k === "fcat") { st.o.fcat = e.target.value; render(); } });
      h.addEventListener("click", e => { const b = e.target.closest("[data-apresentacao]"); if (b) openPresentation(); });
      figures(t); resumo(t, F, Q);
      if (!F.length) node(`<div class="empty"><h3>Nenhum padrão forte o bastante</h3><p>Com ${lin(t.n)}, nada se destacou do acaso. Confira os tipos das colunas em Dados ou investigue por conta própria em Explorar.</p></div>`);
      F.filter(f => !cur || f.cat === cur).forEach((f, i) => {
        const e = node(`<article class="find ${i === 0 ? "lead" : ""} ${f.chart ? "" : "solo"}"><div><p class="cat">${esc(f.cat)}</p><h3>${esc(f.title)}</h3><p class="say">${esc(f.text)}</p><p class="act">${esc(f.act)}</p><details><summary>Como foi medido</summary><p class="how">${esc(f.how)}</p></details></div></article>`);
        if (!f.chart) return;
        const h = document.createElement("div"); h.style.maxWidth = "none"; e.append(h);
        const cbox = document.createElement("div"); h.append(cbox);
        const draw = (r, changed, stat, card) => {
          cbox.innerHTML = "";
          if (!r || r.error) { cbox.innerHTML = `<p class="muted">${esc((r && r.error) || "Não deu para montar este gráfico.")}</p>`; return; }
          C.card(cbox, { ...r, level: 4 });
          if (r.stats) cbox.insertAdjacentHTML("beforeend", statStrip(r.stats));
          if (stat) cbox.insertAdjacentHTML("beforeend", `<p class="hint">${esc(stat)}</p>`);
          /* janela refeita: o texto do achado é recalculado junto, senão deixaria de valer */
          if (card) { $("h3", e).textContent = card.title; $(".say", e).textContent = card.text; $(".act", e).textContent = card.act; $(".how", e).textContent = card.how; }
          else if (changed) $(".cat", e).textContent = `${f.cat} · gráfico ajustado por você`;
        };
        draw(f.chart, false, "");
        if (f.edit) tweak(h, t, f, draw);
      });
      node(`<section class="sheet"><h3>Qualidade dos dados</h3>${Q.length ? `<div class="scroll"><table><thead><tr><th scope="col">Coluna</th><th scope="col">Situação</th><th scope="col">O que significa</th></tr></thead><tbody>${Q.map(x => `<tr><td><strong>${esc(x.col)}</strong></td><td>${esc(x.what)}</td><td class="wrap">${esc(x.text)}</td></tr>`).join("")}</tbody></table></div>` : "<p>Sem vazios relevantes, valores ilegíveis ou linhas repetidas.</p>"}</section>`); }, 30);
  };

  /* ---------- Explorar ---------- */
  const TYPES = { bar: "Barras", line: "Linha no tempo", stacked: "Barras empilhadas", share: "Empilhadas em 100%", scatter: "Dispersão", box: "Caixas por grupo", hist: "Histograma", heat: "Mapa de calor", pareto: "Pareto", tree: "Área proporcional" };
  const topCats = (t, name, k) => { const m = new Map(); for (const v of (D.col(source(), name) || D.col(t, name)).values) if (v !== null) m.set(v, (m.get(v) || 0) + 1); return [...m].sort((a, b) => b[1] - a[1]).slice(0, k).map(e => e[0]); }; // ordem vem do conjunto sem filtro: a cor segue a categoria
  const sortCat = a => { const M = "jan fev mar abr mai jun jul ago set out nov dez".split(" "), k = v => { const m = String(v).toLowerCase().slice(0, 3); return M.includes(m) ? M.indexOf(m) : -1; }; return a.every(v => k(v) >= 0) ? [...a].sort((x, y) => k(x) - k(y)) : a.every(v => /^\d/.test(v)) ? [...a].sort((x, y) => String(x).localeCompare(String(y), "pt-BR", { numeric: true })) : a; };
  /** Série de uma coluna ou de uma medida: a medida é recalculada dentro de cada período. */
  const ser = (t, date, key, agg, period) => { const mm = asM(key); return D.series(t, date, mm ? null : key || null, agg, period, mm ? idx => Me.value(t, mm, idx) : null); };
  function makeChart(t, o) {
    const mm = asM(o.num), lab = A.labelCol(t), m = mm ? null : o.num ? D.col(t, o.num) : null, how = mm ? "measure" : m ? o.agg : "count";
    const mn = mm ? mm.name : m && how !== "count" ? `${D.AGGS[how]} de ${m.name}` : "Quantidade de linhas", fmt = mm ? mfmt(mm) : undefined;
    const warn = mm ? (mm.warn ? mm.warn + " " : "") : m && m.repeated && how === "sum" ? `Atenção: ${m.name} se repete em várias linhas, então a soma conta o mesmo valor mais de uma vez. ` : "";
    if (mm && !MCHARTS.includes(o.type)) return { error: `${mm.name} é uma divisão, então não se reparte em fatias nem em faixas. Use barras, linha no tempo ou mapa de calor.` };
    const val = idx => (mm ? Me.value(t, mm, idx) : D.aggregate(idx.map(i => (m ? m.values[i] : 1)), how));
    const cell = (f1, v1, f2, v2) => { const idx = [], c1 = D.col(t, f1), c2 = f2 && D.col(t, f2); for (let i = 0; i < t.n; i++) if (c1.values[i] === v1 && (!c2 || c2.values[i] === v2) && (!m || m.values[i] !== null)) idx.push(i); return idx.length ? val(idx) : null; };
    const ranked = () => [...D.groupIdx(t, o.cat, m && m.name)].map(([k, idx]) => ({ label: k, value: val(idx), n: idx.length })).filter(x => x.value !== null).sort((a, b) => b.value - a.value);
    if (o.type === "bar") { const g = ranked(), s = g.slice(0, o.top); return { title: `${mn} por ${o.cat}`, sub: warn + (g.length > s.length ? `${s.length} maiores de ${num(g.length)}` : ""), spec: { type: "bar", fmt, items: s.map(i => ({ ...i, tip: `${i.label}\n${mm ? fmt(i.value) : num(i.value)}\n${lin(i.n)}` })), catLabel: o.cat, valLabel: mn, ...(mm ? (mm.ref ? { ref: { label: mm.fmt === "pct" ? "meta" : "referência", value: mm.ref } } : {}) : how === "mean" && m ? { ref: { label: "média geral", value: S.mean(m.values.filter(v => v !== null)) } } : {}) } }; }
    if (o.type === "pareto" || o.type === "tree") { const g = ranked().filter(i => i.value > 0); if (["mean", "median", "min", "max"].includes(how)) return { error: "Participação no total só faz sentido com soma ou contagem. Troque o cálculo." }; if (!g.length) return { error: "Não há valores positivos para mostrar." }; const s = g.slice(0, o.top); if (g.length > s.length && o.type === "tree") s.push({ label: "Outros", rest: true, value: S.sum(g.slice(o.top).map(i => i.value)) }); return { title: `${o.type === "pareto" ? "Concentração" : "Composição"} de ${m ? m.name : "linhas"} por ${o.cat}`, sub: warn + (g.length > o.top && o.type === "pareto" ? `Só os ${o.top} maiores de ${num(g.length)}; percentuais sobre eles` : ""), spec: { type: o.type, items: s } }; }
    if (o.type === "line") { if (!o.date) return { error: "É preciso ter uma coluna de data." }; const full = ser(t, o.date, o.num, how, o.period); if (!full) return { error: "Não há datas preenchidas com essa medida." }; if (!o.split) return { title: `${mn} por ${D.PERIODS[o.period].toLowerCase()}`, sub: warn + (full.partial ? "O último período está incompleto" : ""), spec: { type: "line", fmt, labels: full.labels, series: [{ name: mn, values: full.values }] } }; const ks = topCats(t, o.split, 5), lines = ks.map((k, i) => { const q = ser(D.filter(t, [{ col: o.split, value: k }]), o.date, o.num, how, o.period), mp = new Map(q ? q.at.map((a, j) => [a, q.values[j]]) : []); return { name: k, color: `var(--s${i + 1})`, values: full.at.map(a => (mp.has(a) ? mp.get(a) : how === "sum" || how === "count" ? 0 : null)) }; }); return { title: `${mn} por ${D.PERIODS[o.period].toLowerCase()} e ${o.split}`, sub: warn + (D.col(t, o.split).unique > 5 ? "As 5 categorias com mais linhas" : ""), spec: { type: "line", fmt, labels: full.labels, series: lines } }; }
    if (o.type === "stacked" || o.type === "share") { if (!o.split || o.split === o.cat) return { error: "Escolha em “Dividir por” uma categoria diferente." }; if (!["sum", "count"].includes(how)) return { error: "Empilhar só faz sentido com soma ou contagem. Troque o cálculo." }; const rows = ranked().slice(0, o.top).map(g => g.label), ks = topCats(t, o.split, 5), ser = ks.map((k, i) => ({ name: k, color: `var(--s${i + 1})`, values: rows.map(r => cell(o.cat, r, o.split, k) || 0) })); if (D.col(t, o.split).unique > 5) { const tot = rows.map(r => cell(o.cat, r) || 0); ser.push({ name: "Outros", color: "var(--mute)", values: tot.map((v, i) => Math.max(0, v - S.sum(ser.map(s => s.values[i])))) }); } return { title: `${o.type === "share" ? "Composição de " + (m ? m.name : "linhas") : mn} por ${o.cat} e ${o.split}`, sub: warn, spec: { type: "stacked", pct: o.type === "share", cats: rows, series: ser, catLabel: o.cat } }; }
    if (o.type === "heat") { if (!o.split || o.split === o.cat) return { error: "Escolha em “Dividir por” uma categoria diferente." }; const rows = topCats(t, o.cat, 15), cols = sortCat(topCats(t, o.split, 12)); return { title: `${mn} por ${o.cat} e ${o.split}`, sub: warn + "Quanto mais forte a cor, maior o valor", spec: { type: "heat", mode: "seq", rows, cols, values: rows.map(r => cols.map(c => cell(o.cat, r, o.split, c))) } }; }
    if (!m) return { error: "Escolha uma medida numérica." };
    if (o.type === "hist") { const u = A.unitValues(m).v; return { title: `Distribuição de ${m.name}`, sub: m.unit ? `Cada unidade de ${m.unit} conta uma vez` : "Quantas linhas em cada faixa", spec: A.histSpec(u, m.name) }; }
    if (o.type === "box") { const { groups } = A.groupsOf(t, m, D.col(t, o.cat)), g = groups.slice(0, o.top); return { title: `${m.name} por ${o.cat}`, sub: "Caixa: metade central. Traço grosso: mediana", spec: { type: "box", groups: A.boxGroups(g, lab), xLabel: m.name } }; }
    if (o.type === "scatter") { if (!o.num2 || o.num2 === o.num) return { error: "Escolha em “Medida horizontal” uma coluna diferente." }; const x = D.col(t, o.num2), p = A.pair(t, x, m), r = S.pearson(p.x, p.y); let gs = [], gc = null, why = ""; if (o.split) { const c = D.col(t, o.split); if (c.unique > 5) why = `. ${o.split} tem categorias demais para colorir`; else if (p.by && !A.fixedIn(t, c, p.by)) why = `. Sem cores: cada unidade de ${p.unit} tem mais de um valor de ${o.split}`; else { gs = topCats(t, o.split, 5); gc = c; } } return { title: `${m.name} conforme ${x.name}`, sub: (r ? `r = ${num(r.r)}, ${pl(r.n, "ponto", "pontos")}` : "") + why, spec: { type: "scatter", points: p.x.map((v, i) => ({ x: v, y: p.y[i], label: lab ? lab.values[p.idx[i]] : "", g: gc ? gc.values[p.idx[i]] : undefined })), groups: gs, xLabel: x.name, yLabel: m.name, fit: r } }; }
  }
  function defaults(t) { const n = A.nums(t), c = A.cats(t, 60).sort((a, b) => (a.unique > 12) - (b.unique > 12)), d = factDates(t), sum = n.find(x => x.agg === "sum" && !x.repeated && /valor|total|receita|fatur|vend|custo/i.test(x.name)) || n.find(x => x.agg === "sum" && !x.repeated) || n[0]; return { n, c, d, sum }; }
  /** Par que ensina algo: significativo, sem ser quase a mesma coluna repetida. */
  const telling = v => v.find(p => !p.derived && p.q < 0.05 && Math.abs(p.r) < 0.97) || v.find(p => !p.derived) || v[0];
  function ready(t) { // perguntas comuns, respondidas com as colunas que mais discriminam
    const { n, c, d, sum } = defaults(t), diff = memo(t, "diff", () => A.differences(t)), cor = memo(t, "cor", () => A.correlations(t)).valid.filter(p => !p.derived), per = d[0] && D.bestPeriod(d[0]), small = c.filter(x => x.unique <= 5), base = { agg: sum ? sum.agg : "count", num: sum ? sum.name : "", top: 12, period: per, date: d[0] && d[0].name, split: "" }, L = [], put = o => L.push({ ...base, ...o });
    for (const m of st.measures.slice(0, 2)) { if (c[0]) put({ type: "bar", num: mKey(m), cat: c[0].name }); if (d[0]) put({ type: "line", num: mKey(m) }); }
    if (d[0]) { put({ type: "line" }); if (small[0]) put({ type: "line", split: small[0].name }); } if (c[0]) put({ type: "bar", cat: c[0].name }); const best = diff.find(x => x.q < 0.05); if (best) put({ type: "box", num: best.num, cat: best.cat }); const cp = telling(cor); if (cp) { const by = A.pair(t, D.col(t, cp.a), D.col(t, cp.b)).by, g = small.find(x => !by || A.fixedIn(t, x, by)); put({ type: "scatter", num: cp.b, num2: cp.a, split: g ? g.name : "" }); }
    const c2 = c.find(x => x !== c[0] && x.unique <= 15); if (c[0] && c2 && base.agg === "sum") put({ type: "share", cat: c[0].name, split: c2.name }); if (c[0] && c2) put({ type: "heat", cat: c[0].unique >= c2.unique ? c[0].name : c2.name, split: c[0].unique >= c2.unique ? c2.name : c[0].name }); const many = c.filter(x => x.unique >= 6).sort((a, b) => a.unique - b.unique)[0]; if (many && base.agg === "sum") { put({ type: "pareto", cat: many.name, top: 25 }); put({ type: "tree", cat: many.name }); } if (sum) put({ type: "hist" });
    return L;
  }
  /** Perguntas prontas montadas com as colunas do conjunto, para quem prefere digitar a escolher em selects. */
  function questions(t) {
    const { n, c, d, sum } = defaults(t), per = d[0] && D.bestPeriod(d[0]), Q = [], add = (q, o) => { if (Q.length < 600) Q.push({ q, o }); };
    const ms = [...st.measures.map(m => ({ key: mKey(m), name: m.name, measure: true, agg: "sum" })), ...n.map(x => ({ key: x.name, name: x.name, agg: x.agg }))];
    const how = m => (m.measure ? "" : m.agg === "sum" ? "Total de " : "Média de ");
    for (const m of ms.slice(0, 10)) {
      for (const g of c.slice(0, 12)) add(`${how(m)}${m.name} por ${g.name}`, { type: "bar", num: m.key, agg: m.agg, cat: g.name });
      if (d[0]) { add(`${how(m)}${m.name} ao longo do tempo`, { type: "line", num: m.key, agg: m.agg, date: d[0].name, period: per });
        for (const g of c.slice(0, 6)) add(`${m.name} ao longo do tempo por ${g.name}`, { type: "line", num: m.key, agg: m.agg, date: d[0].name, period: per, split: g.name }); }
      if (!m.measure) { add(`Distribuição de ${m.name}`, { type: "hist", num: m.key });
        for (const g of c.slice(0, 8)) add(`Comparar ${m.name} entre ${g.name}`, { type: "box", num: m.key, cat: g.name }); }
      for (const g of c.slice(0, 6)) for (const g2 of c.slice(0, 6)) if (g !== g2) add(`${m.name} por ${g.name} e ${g2.name}`, { type: "heat", num: m.key, agg: m.agg, cat: g.name, split: g2.name });
    }
    for (const g of c.slice(0, 12)) {
      add(`Quantas linhas por ${g.name}`, { type: "bar", num: "", agg: "count", cat: g.name });
      if (sum) { add(`Quem concentra ${sum.name} em ${g.name}`, { type: "pareto", num: sum.name, agg: sum.agg, cat: g.name });
        add(`Participação de cada ${g.name} em ${sum.name}`, { type: "tree", num: sum.name, agg: sum.agg, cat: g.name });
        for (const g2 of c.slice(0, 6)) if (g !== g2) add(`Composição de ${g2.name} dentro de ${g.name}`, { type: "share", num: sum.name, agg: sum.agg, cat: g.name, split: g2.name }); }
    }
    for (let i = 0; i < Math.min(8, n.length); i++) for (let j = i + 1; j < Math.min(8, n.length); j++) add(`Relação entre ${n[i].name} e ${n[j].name}`, { type: "scatter", num: n[j].name, num2: n[i].name });
    return Q;
  }
  const fold = s => String(s).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  /** Caixa de perguntas: digita, filtra e monta o gráfico. */
  function askBox(t, apply) {
    const Q = questions(t); if (!Q.length) return;
    const s = node(`<section class="sheet ask"><h3>Pergunte em uma linha</h3><p>Digite o que quer ver e escolha uma das sugestões. Elas são montadas com as suas colunas.</p><div class="row"><input type="search" id="ask" placeholder="Ex.: ${esc(Q[0].q.toLowerCase())}" autocomplete="off" aria-describedby="askhelp"><button type="button" data-clear-ask hidden>Limpar</button></div><ul class="asklist" id="asklist"></ul><p class="hint" id="askhelp">${num(Q.length)} perguntas prontas. Montar uma delas não apaga nada: o gráfico abaixo muda junto.</p></section>`);
    const inp = $("#ask", s), list = $("#asklist", s), clr = $("[data-clear-ask]", s);
    const show = () => {
      const w = fold(inp.value).split(/\s+/).filter(x => x.length > 1);
      const hit = (w.length ? Q.filter(x => { const f = fold(x.q); return w.every(k => f.includes(k)); }) : Q).slice(0, 8);
      clr.hidden = !inp.value;
      list.innerHTML = hit.length ? hit.map((x, i) => `<li><button type="button" data-i="${Q.indexOf(x)}">${esc(x.q)}</button></li>`).join("") : `<li class="muted">Nada com esse texto. Tente o nome de uma coluna.</li>`;
    };
    inp.addEventListener("input", show);
    clr.addEventListener("click", () => { inp.value = ""; show(); inp.focus(); });
    list.addEventListener("click", e => { const b = e.target.closest("[data-i]"); if (!b) return; apply(Q[+b.dataset.i]); });
    show();
  }
  V.explorar = function () {
    if (!need()) return; const t = ds(), { n, c, d, sum } = defaults(t); head("Explorar", "Monte um gráfico escolhendo as colunas, ou parta de um dos prontos.");
    const o = (st.o.ex = st.o.ex || { type: "bar", top: 12 }), nn = names(n), cn = names(c), dn = names(d); const fix = () => { if (asM(o.num) && !MCHARTS.includes(o.type)) o.num = ""; o.num = asM(o.num) ? o.num : o.num === "" ? "" : pick(o.num, nn, sum && sum.name) || ""; o.num2 = pick(o.num2, nn, nn.find(x => x !== o.num)); o.cat = pick(o.cat, cn); o.split = cn.includes(o.split) ? o.split : ""; o.date = pick(o.date, dn); o.agg = o.agg || (sum ? sum.agg : "count"); o.period = o.period || (d[0] ? D.bestPeriod(d[0]) : "month"); }; fix();
    askBox(t, x => { for (const k of ["type", "num", "num2", "cat", "split", "date", "period", "agg", "top"]) delete o[k]; Object.assign(o, { top: 12 }, x.o); draw(); box.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); });
    const box = node(`<section class="sheet"><h3>Seu gráfico</h3><div class="row" id="ctl"></div><div id="big"></div></section>`), ctl = $("#ctl"), big = $("#big");
    const draw = () => { fix(); const y = o.type, usesCat = !["line", "scatter", "hist"].includes(y); ctl.innerHTML = field("Gráfico", "type", Object.entries(TYPES), y) + field(y === "scatter" ? "Medida vertical" : "Medida", "num", [...(["scatter", "hist", "box"].includes(y) ? [] : [["", "Quantidade de linhas"]]), ...nn, ...(MCHARTS.includes(y) ? mOpts() : [])], o.num) + (y === "scatter" ? field("Medida horizontal", "num2", nn, o.num2) : "") + (["scatter", "hist", "box"].includes(y) || !o.num || asM(o.num) ? "" : field("Cálculo", "agg", Object.entries(D.AGGS), o.agg)) + (usesCat ? field("Categoria", "cat", cn, o.cat) : "") + (y === "line" ? field("Data", "date", dn, o.date) + field("Período", "period", Object.entries(D.PERIODS), o.period) : "") + (["line", "stacked", "share", "heat", "scatter"].includes(y) ? field("Dividir por", "split", [["", "Sem divisão"], ...cn], o.split) : "") + (["bar", "stacked", "share", "box", "pareto", "tree"].includes(y) ? field("Mostrar", "top", [[8, "8 maiores"], [12, "12 maiores"], [25, "25 maiores"], [50, "50 maiores"]], o.top) : ""); big.innerHTML = ""; const r = usesCat && !cn.length ? { error: "Não há coluna de categoria. Ajuste os tipos em Dados." } : makeChart(t, { ...o, num: o.num || "", top: +o.top }); if (r.error) big.innerHTML = `<p class="muted">${esc(r.error)}</p>`; else C.card(big, { ...r, level: 4 }); };
    ctl.addEventListener("change", e => { const k = e.target.dataset.k, era = o.type; o[k] = e.target.value; if (k === "num" && o.num && !asM(o.num)) o.agg = D.col(t, o.num).agg; draw(); if (k === "type") ensina("trocouGrafico", "explorar", t, o, era); const f = $(`[data-k="${k}"]`, ctl); if (f) f.focus(); }); if (["scatter", "hist", "box"].includes(o.type) && !o.num) o.num = nn[0] || ""; draw();
    const L = ready(t); if (!L.length) return; node(`<div class="head"><div><h2>Gráficos prontos</h2></div></div>`); const g = node(`<div class="gallery"></div>`); L.forEach(x => { const r = makeChart(t, x); if (!r || r.error) return; const e = document.createElement("section"); e.className = "sheet"; g.append(e); C.card(e, r); const b = document.createElement("button"); b.type = "button"; b.textContent = "Ajustar este gráfico"; b.addEventListener("click", () => { Object.assign(o, x); draw(); box.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); }); e.append(b); });
  };

  /* ---------- Análises ---------- */
  const sub = (view, items, cur) => node(`<nav class="sub" aria-label="Seções">${items.map(([k, l]) => `<a href="#${view}/${k}"${k === cur ? ' aria-current="page"' : ""}>${l}</a>`).join("")}</nav>`);
  const SA = [["perfil", "Perfil"], ["correlacoes", "Correlações"], ["associacoes", "Associações"], ["grupos", "Grupos"], ["tempo", "Tempo"], ["anomalias", "Anomalias"], ["segmentos", "Segmentos"]], An = {};
  V.analises = function (s) { if (!need()) return; const k = An[s] ? s : "perfil"; head("Análises", ""); sub("analises", SA, k); An[k](ds()); };
  const miss = (t, p) => node(`<div class="empty"><h3>${t}</h3><p>${p}</p><a href="#dados">Conferir os tipos em Dados</a></div>`);
  An.perfil = function (t) {
    const N = A.nums(t).map(c => { const v = A.unitValues(c).v; return { c, v, d: S.describe(v) }; }).filter(x => x.d), K = t.cols.filter(c => c.use && c.kind === "cat" && c.filled), H = A.dates(t);
    if (N.length) node(`<section class="sheet"><h3>Números</h3><p>A faixa da média é o intervalo de 95% de confiança.${N.some(x => x.c.unit) ? " Atributos repetidos contam uma vez por unidade." : ""}</p><div class="scroll"><table><thead><tr>${["Coluna", "Forma", "Valores", "Média", "Faixa da média", "Mediana", "Desvio", "Mínimo", "Máximo", "Zeros"].map((h, i) => `<th scope="col"${i > 1 ? ' class="r"' : ""}>${h}</th>`).join("")}</tr></thead><tbody>${N.map(({ c, v, d }) => { const b = S.histogram(v, 14), mx = Math.max(...b.map(x => x.count)); return `<tr><td><strong>${esc(c.name)}</strong></td><td><span class="mini" role="img" aria-label="Assimetria ${num(d.skew)}">${b.slice(0, 40).map(x => `<i style="height:${x.count / mx * 100}%"></i>`).join("")}</span></td><td class="r">${num(d.n)}</td><td class="r">${num(d.mean)}</td><td class="r">${num(d.ciLo)} a ${num(d.ciHi)}</td><td class="r">${num(d.median)}</td><td class="r">${num(d.sd)}</td><td class="r">${num(d.min)}</td><td class="r">${num(d.max)}</td><td class="r">${pct(d.zeros, 1)}</td></tr>`; }).join("")}</tbody></table></div></section>`);
    if (K.length) node(`<section class="sheet"><h3>Categorias e códigos</h3><div class="scroll"><table><thead><tr><th scope="col">Coluna</th><th scope="col" class="r">Distintos</th><th scope="col">Mais frequentes</th></tr></thead><tbody>${K.map(c => { const m = new Map(); c.values.forEach(v => v !== null && m.set(v, (m.get(v) || 0) + 1)); const top = [...m].sort((a, b) => b[1] - a[1]).slice(0, 3); return `<tr><td><strong>${esc(c.name)}</strong></td><td class="r">${num(m.size)}</td><td class="wrap">${m.size === c.filled ? "Todos diferentes" : top.map(([v, q]) => `${esc(C.cut(v, 26))} (${pct(q / c.filled, 1)})`).join(", ")}</td></tr>`; }).join("")}</tbody></table></div></section>`);
    if (H.length) node(`<section class="sheet"><h3>Datas</h3><div class="scroll"><table><thead><tr><th scope="col">Coluna</th><th scope="col">Primeira</th><th scope="col">Última</th></tr></thead><tbody>${H.map(c => { const v = S.sorted(c.values.filter(x => x !== null)); return `<tr><td><strong>${esc(c.name)}</strong></td><td>${D.fmtDate(v[0])}</td><td>${D.fmtDate(v[v.length - 1])}</td></tr>`; }).join("")}</tbody></table></div></section>`);
  };
  An.correlacoes = function (t) {
    const c = memo(t, "cor", () => A.correlations(t)); if (!c.valid.length) return miss("Faltam colunas numéricas", "A correlação compara pelo menos duas colunas de números com 5 ou mais linhas em comum."); const o = (st.o.co = st.o.co || { m: "rho" }), get = (a, b) => c.pairs.find(p => (p.a === a && p.b === b) || (p.a === b && p.b === a)); let sel = get(o.a, o.b); if (!sel || sel.r === null) sel = telling(c.valid);
    const two = node(`<div class="two"><section class="sheet"></section><section class="sheet"></section></div>`), [L, R] = two.children; L.insertAdjacentHTML("beforeend", `<div class="row" style="margin-top:0">${field("Medida", "m", [["rho", "Spearman (aceita curvas)"], ["r", "Pearson (linha reta)"]], o.m)}</div>`); $("select", L).addEventListener("change", e => { o.m = e.target.value; render(); });
    const P = C.card(L, { title: "Correlação entre as colunas", sub: "Clique em um quadro para ver os pontos", spec: { type: "heat", mode: "div", pick: true, rows: c.cols, cols: c.cols, values: c.cols.map(a => c.cols.map(b => { if (a === b) return 1; const p = get(a, b); return p && p.r !== null ? p[o.m] : null; })) } }); P.addEventListener("click", e => { const g = e.target.closest("[data-r]"); if (!g) return; const a = c.cols[g.dataset.r], b = c.cols[g.dataset.c]; if (a !== b) { o.a = a; o.b = b; render(true); } });
    const r = makeChart(t, { type: "scatter", num: sel.b, num2: sel.a, agg: "mean" }); C.card(R, r); R.insertAdjacentHTML("beforeend", `<p class="hint">Pearson ${num(sel.r)}${sel.lo !== null ? ` (95%: ${num(sel.lo)} a ${num(sel.hi)})` : ""}, Spearman ${num(sel.rho)}, ${A.pLabel(sel.q)} após correção. ${sel.derived ? "Uma coluna é conta feita com a outra." : sel.q < 0.05 ? "Dificilmente é acaso, mas associação não prova causa." : "Pode ser acaso: não conclua nada a partir deste par."}${sel.unit ? ` Cada ponto é uma unidade de ${esc(sel.unit)}.` : ""}</p>`);
    const tb = node(`<section class="sheet"><h3>Pares em ordem de força</h3><div class="scroll"><table><thead><tr><th scope="col">Par</th><th scope="col" class="r">Spearman</th><th scope="col" class="r">Pearson</th><th scope="col" class="r">Observações</th><th scope="col">Leitura</th><th scope="col">Ver</th></tr></thead><tbody>${c.valid.slice(0, 40).map((p, i) => `<tr><td>${esc(p.a)} e ${esc(p.b)}</td><td class="r">${num(p.rho)}</td><td class="r">${num(p.r)}</td><td class="r">${num(p.n)}</td><td>${p.derived ? "Conta embutida" : p.q >= 0.05 ? "Pode ser acaso" : Math.abs(p.rho) >= .7 ? "Forte" : Math.abs(p.rho) >= .4 ? "Moderada" : "Fraca"}</td><td><button type="button" data-i="${i}" aria-label="Ver pontos de ${esc(p.a)} e ${esc(p.b)}">Pontos</button></td></tr>`).join("")}</tbody></table></div></section>`); tb.addEventListener("click", e => { const b = e.target.closest("[data-i]"); if (b) { const p = c.valid[b.dataset.i]; o.a = p.a; o.b = p.b; render(); } });
  };
  An.associacoes = function (t) {
    const g = memo(t, "assoc", () => A.assoc(t));
    if (g.pairs.length < 1) return miss("Faltam colunas para cruzar", "É preciso ter pelo menos duas colunas em uso, de qualquer tipo, com linhas preenchidas em comum.");
    const o = (st.o.as = st.o.as || {}); let sel = g.find(o.a, o.b) || g.pairs[0];
    const tipo = x => (x.ka === "num" && x.kb === "num" ? "número e número" : x.ka === "cat" && x.kb === "cat" ? "categoria e categoria" : "número e categoria");
    const two = node(`<div class="two"><section class="sheet"></section><section class="sheet"></section></div>`), [L, R] = two.children;
    L.insertAdjacentHTML("afterbegin", `<p>Mede o quanto saber uma coluna já diz da outra, de 0 a 1, com a conta certa para cada tipo: Spearman entre números, ômega² entre número e categoria, V de Cramér entre categorias. Clique em um quadro para abrir o par.</p>`);
    const P = C.card(L, { title: "Força de associação", sub: "0 = independentes, 1 = uma determina a outra", spec: { type: "heat", mode: "seq", pick: true, rows: g.names, cols: g.names, values: g.matrix, fmt: v => (v === null ? "" : v >= 0.995 ? "1" : num(v, 2)) } });
    P.addEventListener("click", e => { const q = e.target.closest("[data-r]"); if (!q) return; const a = g.names[q.dataset.r], b = g.names[q.dataset.c]; if (a !== b && g.find(a, b)) { o.a = a; o.b = b; render(true); } });
    /* o par escolhido ganha o gráfico que serve ao tipo dele */
    const num1 = sel.ka === "num" ? sel.a : sel.kb === "num" ? sel.b : null, cat1 = sel.ka === "cat" ? sel.a : sel.kb === "cat" ? sel.b : null;
    let r;
    if (sel.ka === "num" && sel.kb === "num") r = makeChart(t, { type: "scatter", num: sel.b, num2: sel.a, agg: "mean" });
    else if (sel.ka === "cat" && sel.kb === "cat") r = crossChart(t, { cat: sel.a, split: sel.b });
    else r = makeChart(t, { type: "box", num: num1, cat: cat1, top: 12 });
    if (r && !r.error) C.card(R, r); else R.insertAdjacentHTML("beforeend", `<p class="muted">${esc((r && r.error) || "Não deu para montar o gráfico deste par.")}</p>`);
    const forte = sel.v >= 0.7 ? "muito forte" : sel.v >= 0.4 ? "clara" : sel.v >= 0.2 ? "fraca" : "quase nula";
    R.insertAdjacentHTML("beforeend", `<p class="hint"><strong>${esc(sel.a)} e ${esc(sel.b)}</strong> (${tipo(sel)}): força ${num(sel.v)}, associação ${forte}. ${esc(sel.test)}, ${A.pLabel(sel.q)} após correção para vários testes, ${num(sel.n)} observações.${sel.omega2 !== undefined ? ` A categoria acompanha ${pct(sel.omega2)} da variação do número.` : ""} ${sel.q < 0.05 ? "Dificilmente é acaso, mas associação não prova causa." : "Pode ser acaso: não conclua nada a partir deste par."}</p>`);
    node(`<section class="sheet"><h3>Pares em ordem de força</h3><p>Com correção para vários testes: quanto mais pares, mais fácil um parecer forte por sorte.</p><div class="scroll"><table><thead><tr><th scope="col">Par</th><th scope="col">Tipos</th><th scope="col" class="r">Força</th><th scope="col">Teste</th><th scope="col">Significância</th><th scope="col" class="r">Observações</th><th scope="col">Ver</th></tr></thead><tbody>${g.pairs.slice(0, 40).map(x => `<tr><td>${esc(x.a)} e ${esc(x.b)}</td><td>${tipo(x)}</td><td class="r">${num(x.v)}</td><td>${esc(x.test)}</td><td>${A.pLabel(x.q)}</td><td class="r">${num(x.n)}</td><td><button type="button" data-a="${esc(x.a)}" data-b="${esc(x.b)}">Abrir</button></td></tr>`).join("")}</tbody></table></div></section>`)
      .addEventListener("click", e => { const b = e.target.closest("[data-a]"); if (!b) return; o.a = b.dataset.a; o.b = b.dataset.b; render(true); scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" }); });
  };
  An.grupos = function (t) {
    const n = names(A.nums(t)), c = names(A.cats(t, 60)); if (!n.length || !c.length) return miss("Faltam colunas", "A comparação de grupos usa um número e uma categoria com até 60 valores."); const best = memo(t, "diff", () => A.differences(t))[0], o = (st.o.gr = st.o.gr || {}); if (!n.includes(o.num) || !c.includes(o.cat)) { o.num = best ? best.num : n[0]; o.cat = best ? best.cat : c[0]; } if (!c.includes(o.cat2) || o.cat2 === o.cat) o.cat2 = "";
    const s = node(`<section class="sheet"><div class="row" style="margin-top:0">${field("Comparar", "num", n, o.num)}${field("Entre grupos de", "cat", c, o.cat)}${field("Cruzar também com", "cat2", [["", "Sem cruzamento"], ...c.filter(x => x !== o.cat)], o.cat2)}</div></section>`); bind(s, o, () => render(true)); const nc = D.col(t, o.num), { groups, unit } = A.groupsOf(t, nc, D.col(t, o.cat)), ok = groups.filter(g => g.v.length >= 3), r = ok.length > 1 ? S.compareGroups(ok.map(g => g.v)) : null;
    s.insertAdjacentHTML("beforeend", `<div class="verdict"><p><strong>${!r ? "Não dá para testar: são necessários ao menos dois grupos com 3 valores." : r.p < 0.05 ? (r.omega2 >= .14 ? "Há diferença grande entre os grupos." : r.omega2 >= .06 ? "Há diferença moderada entre os grupos." : "Há diferença, mas pequena.") : "Não dá para afirmar que os grupos são diferentes."}</strong></p>${r ? `<p>${esc(o.cat)} acompanha ${pct(r.omega2, 1)} da variação de ${esc(o.num)}. Kruskal-Wallis ${A.pLabel(r.p)}, ANOVA ${A.pLabel(r.pAnova)}, ${num(r.n)} observações${unit ? `, contando cada unidade de ${esc(unit)} uma vez` : ""}.</p>` : ""}</div>`);
    const h = node(`<section class="sheet"></section>`), g = groups.slice(0, 25); C.card(h, { title: `${o.num} por ${o.cat}`, sub: groups.length > 25 ? `25 maiores medianas de ${groups.length} grupos` : "Caixa: metade central. Traço grosso: mediana", spec: { type: "box", groups: A.boxGroups(g, A.labelCol(t)), xLabel: o.num } }); if (o.cat2) { const x = makeChart(t, { type: "heat", num: o.num, agg: nc.agg === "sum" ? "median" : "mean", cat: o.cat, split: o.cat2 }); if (!x.error) C.card(node(`<section class="sheet"></section>`), x); }
    pyBlock(main, "testes", "Testes extras com Python (opcional)", `Com o serviço local e o <code>scipy</code>, o Marchado roda também a ANOVA clássica, o teste de Levene (variâncias iguais) e o de Shapiro-Wilk (normalidade) nos grupos de ${esc(o.cat)}. Servem para checar se as condições da ANOVA valem; o Kruskal-Wallis acima não depende delas.`, async saida => {
      const j = await Py.post("/testes", { grupos: ok.map(g => g.v) });
      if (j.erro) { saida.innerHTML = `<p class="notice err">${esc(j.erro)}${j.instalar ? ` Instale com: ${esc(j.instalar)}` : ""}</p>`; return; }
      const sh = j.shapiro || [], feitos = sh.filter(x => x.p !== null && x.p !== undefined), fora = feitos.filter(x => x.p < 0.05).length;
      saida.innerHTML = C.tableHTML({ head: ["Teste", "Estatística", "p", "Leitura"], rows: [
        ["Kruskal-Wallis", j.kruskal && j.kruskal.H !== undefined ? num(j.kruskal.H) : "n/d", j.kruskal && j.kruskal.p !== undefined ? A.pLabel(j.kruskal.p) : "n/d", "não exige normalidade; é o que o Marchado usa"],
        ["ANOVA", j.anova && j.anova.F !== undefined ? num(j.anova.F) : "n/d", j.anova && j.anova.p !== undefined ? A.pLabel(j.anova.p) : "n/d", "compara médias supondo normal e variâncias iguais"],
        ["Levene", j.levene && j.levene.W !== undefined ? num(j.levene.W) : "n/d", j.levene && j.levene.p !== undefined ? A.pLabel(j.levene.p) : "n/d", j.levene && j.levene.p < 0.05 ? "variâncias diferentes: prefira Kruskal-Wallis" : "variâncias compatíveis"],
        ["Shapiro-Wilk", feitos.length ? `${feitos.length} de ${sh.length} grupos` : "n/d", feitos.length ? `${fora} com p < 0,05` : "n/d", !feitos.length ? "grupos sem variação: o teste não se aplica" : fora ? "parte dos grupos não é normal: prefira Kruskal-Wallis" : "nada contra a normalidade"],
      ] }) + `<p class="hint">Calculado pelo scipy em ${num(j.n)} observações de ${num(j.grupos)} grupos, nesta máquina. Quando ANOVA e Kruskal-Wallis discordam, vale a conclusão do Kruskal-Wallis.</p>`;
    });
  };
  An.tempo = function (t) {
    const d = names(factDates(t)), n = names(A.nums(t)); if (!d.length) return miss("Não há coluna de data", "Se alguma coluna contém datas, marque o tipo dela como Data."); const df = defaults(t), o = (st.o.te = st.o.te || {}); if (!d.includes(o.date)) { o.date = d[0]; o.period = D.bestPeriod(D.col(t, d[0])); } if (o.num !== "" && !n.includes(o.num) && !asM(o.num)) { o.num = df.sum ? df.sum.name : ""; o.agg = df.sum ? df.sum.agg : "count"; }
    const mm = asM(o.num);
    const s = node(`<section class="sheet"><div class="row" style="margin-top:0">${field("Data", "date", d, o.date)}${field("Medida", "num", [["", "Quantidade de linhas"], ...n, ...mOpts()], o.num)}${o.num && !mm ? field("Cálculo", "agg", Object.entries(D.AGGS), o.agg) : ""}${field("Período", "period", Object.entries(D.PERIODS), o.period)}</div></section>`); bind(s, o, k => { if (k === "num" && o.num && !asM(o.num)) o.agg = D.col(t, o.num).agg; if (k === "date") o.period = D.bestPeriod(D.col(t, o.date)); render(true); }); const r = ser(t, o.date, o.num, o.agg, o.period); if (!r) return s.insertAdjacentHTML("beforeend", "<p>Não há datas preenchidas com essa medida.</p>");
    const y = r.partial ? r.values.slice(0, -1) : r.values, sea = D.SEASON[o.period], dec = S.decompose(y, sea), tr = S.trend(dec ? y.map((v, i) => v - dec.seasonal[i % sea]) : y), nm = mm ? mm.name : o.num ? `${D.AGGS[o.agg]} de ${o.num}` : "Quantidade de linhas", per = D.PERIODS[o.period].toLowerCase(), w = sea > 1 && y.length >= 2 * sea ? sea : Math.min(sea > 1 ? sea : 3, Math.max(3, Math.floor(y.length / 4))), ma = r.values.map((_, i) => (i >= w - 1 && y.length >= 8 ? S.mean(r.values.slice(i - w + 1, i + 1)) : null));
    C.card(s, { title: `${nm} por ${per}`, sub: (mm && mm.warn ? mm.warn + " " : "") + (r.partial ? "O último período está incompleto e não entra nos testes" : ""), spec: { type: "line", fmt: mm ? mfmt(mm) : undefined, labels: r.labels, series: [{ name: nm, values: r.values }, ...(ma.some(v => v !== null) ? [{ name: `Média móvel de ${w}`, values: ma, color: "var(--s2)", thin: true }] : [])] } });
    s.insertAdjacentHTML("beforeend", `<div class="verdict"><p><strong>${!tr ? "Poucos períodos para medir tendência." : tr.p < 0.05 ? `Tendência de ${tr.slope > 0 ? "alta" : "queda"}: cerca de ${num(Math.abs(tr.slope))} por ${per}.` : "Sem tendência clara."}</strong>${tr ? ` Mann-Kendall ${A.pLabel(tr.p)}.` : ""}</p>${dec ? `<p>${dec.strength >= .5 ? "Época marcada" : dec.strength >= .3 ? "Alguma influência da época" : "Pouca influência da época"}: responde por ${pct(dec.strength)} da variação em torno da tendência.</p>` : sea > 1 ? `<p>Para medir o efeito da época são necessários ${2 * sea} períodos; há ${y.length}.</p>` : ""}${r.gaps ? `<p>${pl(r.gaps, "período sem registro foi incluído", "períodos sem registro foram incluídos")} ${["sum", "count"].includes(r.how) ? "como zero" : "por interpolação"}.</p>` : ""}</div>`);
    if (["month", "quarter"].includes(o.period) || (dec && sea <= 12)) { const two = node(`<div class="two"></div>`), box = () => { const e = document.createElement("section"); e.className = "sheet"; two.append(e); return e; }; if (dec) { const q = dec.seasonal.map((v, i) => ({ label: A.seasonName(r.at[i], o.period), value: v, k: o.period === "day" ? (new Date(r.at[i]).getUTCDay() + 6) % 7 : new Date(r.at[i]).getUTCMonth() })).sort((a, b) => a.k - b.k); C.card(box(), { title: "Efeito da época", sub: `Diferença em relação à média, por ${per}`, spec: { type: "bar", items: q } }); } if (o.period === "month") { const ys = [...new Set(r.at.map(a => new Date(a).getUTCFullYear()))].slice(-4); if (ys.length > 1) C.card(box(), { title: "Um ano sobre o outro", sub: nm, spec: { type: "line", labels: "jan fev mar abr mai jun jul ago set out nov dez".split(" "), series: ys.map((yy, k) => ({ name: String(yy), color: `var(--s${k + 1})`, values: Array.from({ length: 12 }, (_, m) => { const i = r.at.indexOf(Date.UTC(yy, m, 1)); return i < 0 ? null : r.values[i]; }) })) } }); } if (!two.children.length) two.remove(); }
  };
  An.anomalias = function (t) {
    const a = memo(t, "anom", () => A.anomalies(t)); if (!A.nums(t).length) return miss("Faltam colunas numéricas", "A busca por anomalias compara números."); if (!a.rows.length) return node(`<div class="empty"><h3>Nada foge do padrão</h3><p>Nenhum valor passou do limite. A busca exige pelo menos 12 valores por coluna.</p></div>`);
    node(`<section class="sheet"><h3>${pl(a.rows.length, "registro fora do padrão", "registros fora do padrão")}</h3><p>Do mais distante ao mais próximo do limite. Fora do padrão não quer dizer errado: confira na origem.</p><div class="scroll"><table><thead><tr><th scope="col">${esc(a.labelName)}</th><th scope="col">Linha de dados</th><th scope="col">Por que chamou atenção</th></tr></thead><tbody>${a.rows.slice(0, 200).map(r => `<tr><td><strong>${esc(r.label)}</strong></td><td>${num(r.i + 1)}</td><td class="wrap">${esc(r.why.join("; "))}</td></tr>`).join("")}</tbody></table></div>${a.rows.length > 200 ? `<p class="hint">Mostrando 200. A planilha em Exportar traz todos.</p>` : ""}</section>`); if (a.per.length) C.card(node(`<section class="sheet"></section>`), { title: "Onde estão os valores fora do padrão", sub: "Registros por coluna", spec: { type: "bar", items: a.per.sort((x, y) => y.count - x.count).map(p => ({ label: p.col, value: p.count })) } });
  };
  An.segmentos = function (t) {
    const ent = A.entities(t), o = (st.o.se = st.o.se || {}), un = [...names(ent).map(x => [x, `Cada ${x}`]), ["", "Cada linha"]]; if (o.unit === undefined || (o.unit && !names(ent).includes(o.unit))) o.unit = ent.length ? (ent.find(c => c.role === "name") || ent[0]).name : ""; const e = o.unit ? memo(t, "ent" + o.unit, () => D.byEntity(t, o.unit)) : t, all = A.nums(e).filter(c => c.missing < .4), cn = names(all); if (cn.length < 2) return miss("Faltam colunas numéricas", "Os segmentos são formados a partir de pelo menos duas colunas de números."); const key = o.unit + "|" + cn.join(); if (o.key !== key) { o.key = key; const bad = new Set(A.correlations(e).valid.filter(p => p.derived || Math.abs(p.rho) > .97).map(p => p.b)); o.cols = cn.filter(x => !bad.has(x)).slice(0, 6); if (o.cols.length < 2) o.cols = cn.slice(0, 2); o.k = 0; }
    const s = node(`<section class="sheet"><h3>Formar grupos parecidos</h3><p>Junta quem se parece nas colunas marcadas, todas com o mesmo peso.</p><div class="row">${field("O que agrupar", "unit", un, o.unit)}${field("Quantidade de grupos", "k", [[0, "Automática"], 2, 3, 4, 5], o.k)}</div><div class="row" role="group" aria-label="Colunas usadas">${cn.slice(0, 14).map(c => `<label><input type="checkbox" value="${esc(c)}"${o.cols.includes(c) ? " checked" : ""}> ${esc(c)}</label>`).join("")}</div></section>`), out = node("<div></div>");
    s.addEventListener("change", x => { if (x.target.dataset.k) o[x.target.dataset.k] = x.target.value; else { const c = $$("input:checked", s).map(i => i.value); if (c.length < 2) { x.target.checked = true; return notice("Mantenha pelo menos duas colunas.", true); } o.cols = c; } render(true); });
    busy(out, "Formando grupos.", () => { const cs = o.cols.map(c => D.col(e, c)); let idx = []; for (let i = 0; i < e.n; i++) if (cs.every(c => c.values[i] !== null)) idx.push(i); const tot = idx.length; if (idx.length > 5000) idx = S.shuffle(idx.length, S.rng(3)).slice(0, 5000).map(i => idx[i]); const X = idx.map(i => cs.map(c => c.values[i])), r = X.length >= 10 ? S.segment(X, +o.k || undefined) : null; if (!r) { out.innerHTML = `<div class="empty"><h3>Poucas unidades completas</h3><p>São ${num(tot)} com todas as colunas preenchidas. É preciso ter ao menos 10.</p></div>`; return; }
      const sz = Array(r.k).fill(0); r.labels.forEach(l => sz[l]++); const ord = sz.map((_, i) => i).sort((a, b) => sz[b] - sz[a]), nm = i => `Grupo ${ord.indexOf(i) + 1}`, lab = o.unit ? D.col(e, o.unit) : A.labelCol(t), q = r.silhouette, all = cs.map((_, j) => S.mean(X.map(x => x[j]))), avg = ord.map(g => cs.map((_, j) => S.mean(X.filter((_, i) => r.labels[i] === g).map(x => x[j]))));
      const desc = ord.map(g => { const z = cs.map((c, j) => ({ n: c.name, z: r.centers[g][j] })).sort((a, b) => Math.abs(b.z) - Math.abs(a.z)).filter(v => Math.abs(v.z) > .35).slice(0, 4), side = (l, f) => { const n = z.filter(f).map(v => v.n); return n.length ? `${l} da média: ${n.join(", ")}` : ""; }; return [side("Acima", v => v.z > 0), side("Abaixo", v => v.z < 0)].filter(Boolean).join(". ") || "Perto da média em tudo"; });
      out.innerHTML = `<div class="two"><section class="sheet"><h3>${r.k} grupos, separação ${q >= .5 ? "nítida" : q >= .35 ? "razoável" : "fraca"}</h3><p>${q >= .35 ? "Os grupos são distinguíveis nos dados." : "Os dados formam um contínuo. Use os grupos como faixas, não como tipos distintos."} Silhueta ${num(q)} de 1.</p><ul class="tables">${ord.map((g, i) => `<li><span class="nm">Grupo ${i + 1}: ${pl(sz[g], o.unit ? "unidade" : "linha", o.unit ? "unidades" : "linhas")}<small>${esc(desc[i])}</small></span></li>`).join("")}</ul></section><section class="sheet"></section></div><section class="sheet"><h3>Média de cada grupo</h3>${C.tableHTML({ head: ["", ...cs.map(c => c.name)], rows: [...avg.map((a, i) => [`Grupo ${i + 1}`, ...a.map(v => num(v))]), ["Todos", ...all.map(v => num(v))]] })}</section>`;
      C.card($$(".sheet", out)[1], { title: "Mapa dos grupos", sub: `Quem está perto se parece. O mapa resume ${pct(r.explained[0] + (r.explained[1] || 0))} das diferenças`, spec: { type: "scatter", bare: true, groups: ord.map(nm), points: idx.map((i, k) => ({ x: r.points[k][0], y: r.points[k][1], g: nm(r.labels[k]), tip: `${lab ? lab.values[i] : `linha ${i + 1}`}\n${nm(r.labels[k])}\n${cs.map((c, j) => `${c.name}: ${num(X[k][j])}`).join("\n")}` })) } }); });
  };

  /* ---------- Previsões ---------- */
  V.previsoes = function (s) { if (!need()) return; const k = s === "coluna" ? "coluna" : "periodos"; head("Previsões", "Todo modelo é testado em dados que ele não viu. O erro do teste aparece junto do resultado."); sub("previsoes", [["periodos", "Próximos períodos"], ["coluna", "Estimar uma coluna"]], k); (k === "coluna" ? predict : future)(ds()); };
  /** Previsão: números grandes, veredito honesto, cenários, perfil do ciclo e quando a meta é alcançada. */
  function future(t) {
    const d = names(factDates(t)), n = names(A.nums(t)), df = defaults(t); if (!d.length) return miss("Não há coluna de data", "Prever o futuro exige saber quando cada coisa aconteceu.");
    const o = (st.o.fu = st.o.fu || {}); if (!d.includes(o.date)) { o.date = d[0]; o.period = D.bestPeriod(D.col(t, d[0])); o.h = 6; }
    if (o.num !== "" && !n.includes(o.num) && !asM(o.num)) { o.num = df.sum ? df.sum.name : ""; o.agg = df.sum ? df.sum.agg : "count"; }
    const mm = asM(o.num), PO = Object.keys(D.PERIODS), PL = { day: "dias", week: "semanas", month: "meses", quarter: "trimestres", year: "anos" }, WDO = ["domingo", "segunda", "terça", "quarta", "quinta", "sexta", "sábado"];
    const s = node(`<section class="sheet"><div class="row" style="margin-top:0">${field("Prever", "num", [["", "Quantidade de linhas"], ...n, ...mOpts()], o.num)}${o.num && !mm ? field("Cálculo", "agg", Object.entries(D.AGGS), o.agg) : ""}${field("Data", "date", d, o.date)}${field("Agrupar por", "period", Object.entries(D.PERIODS), o.period)}${field("Quantos à frente", "h", [3, 6, 12, 24], o.h)}</div><div></div></section>`), out = s.lastElementChild;
    bind(s, o, k => { if (k === "num" && o.num && !asM(o.num)) o.agg = D.col(t, o.num).agg; if (k === "date") o.period = D.bestPeriod(D.col(t, o.date)); if (k !== "goal") render(true); });
    const serie = p => { const q = ser(t, o.date, o.num, o.agg, p); return q ? (q.partial ? q.values.slice(0, -1) : q.values) : []; };
    const alt = () => { for (const p of PO.slice(PO.indexOf(o.period) + 1)) if (serie(p).length >= 10) return p; for (const p of PO.slice(0, PO.indexOf(o.period)).reverse()) if (serie(p).length >= 10) return p; return null; };
    const swap = (host, p, why) => { const b = document.createElement("button"); b.type = "button"; b.textContent = `Agrupar por ${D.PERIODS[p].toLowerCase()}`; b.title = why; b.addEventListener("click", () => { o.period = p; render(true); }); host.append(b); };
    busy(out, "Testando modelos no passado.", () => {
      const r = ser(t, o.date, o.num, o.agg, o.period), y = r ? (r.partial ? r.values.slice(0, -1) : r.values) : [], sea = D.SEASON[o.period], f = S.forecast(y, +o.h, sea), a2 = alt();
      if (f.error) { out.innerHTML = `<div class="verdict"><p><strong>${esc(f.error)}</strong> Junte os dados em períodos maiores ou traga mais histórico.</p><div class="row"></div></div>`; if (a2) swap($(".row", out), a2, "Mais períodos para testar"); return; }
      const at = r.at.slice(0, y.length), fut = []; for (let i = 0, a = at[at.length - 1]; i < +o.h; i++) fut.push((a = D.nextPeriod(a, o.period)));
      const per = D.PERIODS[o.period].toLowerCase(), pers = PL[o.period], nm = mm ? mm.name : o.num ? `${D.AGGS[o.agg]} de ${o.num}` : "Quantidade de linhas", H = y.length, last = y[H - 1], cum = ["sum", "count"].includes(r.how);
      const V = mm ? mfmt(mm) : short, tot = S.sum(f.values), lo = S.sum(f.lo), hi = S.sum(f.hi), fim = f.values[f.values.length - 1];
      const shift = sea > 1 ? sea * Math.ceil(+o.h / sea) : +o.h, cyc = sea > 1 && H >= shift, prev = cyc ? S.sum(y.slice(H - shift, H - shift + +o.h)) : H >= +o.h ? S.sum(y.slice(-o.h)) : null; // com época, o justo é comparar com os mesmos períodos do ciclo anterior
      const mv = S.mean(y.map(Math.abs)) || 1, rel = f.mape !== null ? f.mape : f.mae / mv, grau = rel < 0.1 ? "boa" : rel < 0.25 ? "razoável" : rel < 0.5 ? "fraca" : "muito fraca", ruim = rel >= 0.25;
      const flat = f.values.every(v => Math.abs(v - f.values[0]) < 1e-9);
      /* números grandes primeiro: o que vai acontecer, com que margem e o quanto confiar */
      out.insertAdjacentHTML("beforeend", `<dl class="figures">
        <div><dt>${cum ? `Total previsto, próximos ${o.h} ${pers}` : `${esc(nm)} em ${D.periodLabel(fut[fut.length - 1], o.period)}`}</dt><dd>${esc(V(cum ? tot : fim))}<small>${prev > 0 ? `${tot >= prev ? "+" : "\u2212"}${pct(Math.abs(tot / prev - 1), 1)} contra ${cyc ? "o mesmo trecho do ciclo anterior" : `os ${o.h} ${pers} anteriores`}` : "sem trecho anterior do mesmo tamanho para comparar"}</small></dd></div>
        <div><dt>Faixa provável</dt><dd>${esc(V(cum ? lo : f.lo[f.lo.length - 1]))} a ${esc(V(cum ? hi : f.hi[f.hi.length - 1]))}<small>8 em cada 10 vezes o valor cai nesta faixa</small></dd></div>
        <div><dt>Erro do modelo no teste</dt><dd>${f.mape !== null ? pct(f.mape, 1) : num(f.mae)}<small>${esc(V(f.mae))} por ${per}, em ${num(f.tested)} previsões sobre o passado</small></dd></div>
        <div><dt>Confiança</dt><dd>${grau[0].toUpperCase() + grau.slice(1)}<small>${f.gain === null || f.gain <= 0.02 ? "não é melhor que repetir o último valor" : `${pct(f.gain)} melhor que repetir o último valor`}</small></dd></div></dl>`);
      const chart = document.createElement("div"); out.append(chart);
      C.card(chart, { title: `${nm}: próximos ${o.h} ${pers}`, sub: "Linha vermelha: previsão. Área sombreada: faixa provável", spec: { type: "line", height: 330, fmt: mm ? mfmt(mm) : undefined, labels: [...at, ...fut].map(a => D.periodLabel(a, o.period)), split: H, band: { from: H - 1, skip: true, lo: [last, ...f.lo], hi: [last, ...f.hi] }, series: [{ name: "Histórico", values: [...y, ...fut.map(() => null)], color: "var(--s1)" }, { name: "Previsão", values: [...y.map((v, i) => (i === H - 1 ? v : null)), ...f.values], color: "var(--hl)" }] } });
      const vd = document.createElement("div"); vd.className = "verdict"; out.append(vd);
      vd.innerHTML = `<p><strong>${ruim ? `Previsão ${grau}: use como ordem de grandeza, não para decidir ${per} a ${per}.` : `Previsão ${grau}: dá para planejar com ela, dentro da faixa acima.`}</strong></p>
        <p>Venceu ${esc(f.model.toLowerCase())}${flat ? ", que repete um valor estável: no teste, nenhum padrão de subida, queda ou época previu melhor" : ""}. Cada modelo previu o passado sem ver o que vinha depois, e ganhou quem errou menos.</p>
        ${r.partial ? "<p>O último período está incompleto e ficou de fora da conta.</p>" : ""}
        <p>A previsão supõe que o futuro repita o comportamento do histórico. Não sabe de promoções, contratos, feriados novos ou mudanças planejadas.</p>
        ${ruim && a2 ? `<div class="row"><span>Com menos ruído a previsão costuma melhorar:</span></div>` : ""}`;
      if (ruim && a2) swap($(".row", vd), a2, "Períodos maiores somam o ruído e costumam prever melhor");
      /* cenários: a faixa vira três números com nome */
      node(`<section class="sheet"><h3>Cenários para os próximos ${o.h} ${pers}</h3><p>Os três saem da mesma previsão: o do meio é o valor esperado, os outros dois são as pontas da faixa provável.</p>${C.tableHTML({ head: ["Cenário", cum ? "Total" : "Último valor", "Por " + per, "O que significa"], rows: [["Pessimista", V(cum ? lo : f.lo[f.lo.length - 1]), V((cum ? lo : S.sum(f.lo)) / +o.h), "1 em cada 10 vezes vem abaixo disto"], ["Esperado", V(cum ? tot : fim), V(tot / +o.h), "o meio da faixa, onde o modelo aposta"], ["Otimista", V(cum ? hi : f.hi[f.hi.length - 1]), V((cum ? hi : S.sum(f.hi)) / +o.h), "1 em cada 10 vezes vem acima disto"]] })}</section>`);
      /* perfil do ciclo: onde o tempo realmente muda o resultado */
      if (sea > 1 && sea <= 12 && H >= sea * 2) {
        const g = new Map(); for (let i = 0; i < H; i++) { const k = A.seasonName(at[i], o.period); (g.get(k) || g.set(k, []).get(k)).push(y[i]); }
        const ks = [...g.keys()], md = S.mean(y), ss = v => v.reduce((a, b) => a + (b - md) ** 2, 0), tot2 = ss(y), bet = ks.reduce((a, k) => a + g.get(k).length * (S.mean(g.get(k)) - md) ** 2, 0), eta = tot2 > 0 ? bet / tot2 : 0;
        const ord = o.period === "day" ? ks.sort((a, b) => WDO.indexOf(a) - WDO.indexOf(b)) : ks;
        const h3 = node(`<section class="sheet"><h3>Perfil do ciclo</h3><p>Média de ${esc(nm)} por ${per} do ciclo, no histórico inteiro. ${eta >= 0.15 ? `O ${per} do ciclo responde por ${pct(eta)} da variação: vale planejar diferente em cada um.` : `O ${per} do ciclo responde por apenas ${pct(eta)} da variação: a diferença entre eles é pequena perto do ruído do dia a dia.`}</p></section>`);
        C.card(h3, { title: `${nm} por ${per} do ciclo`, sub: `Média de ${num(H / sea, 1)} ciclos`, spec: { type: "bar", fmt: mm ? mfmt(mm) : undefined, items: ord.map(k => ({ label: k, value: S.mean(g.get(k)) })) } });
      }
      /* meta: quando chega lá */
      const gb = node(`<section class="sheet"><h3>Quando chega na meta</h3><p>Informe o valor que você quer alcançar e veja se a previsão chega lá no prazo.</p><div class="row"><div class="f"><label for="metaf">Valor da meta</label><input id="metaf" type="text" inputmode="decimal" value="${o.goal === undefined || o.goal === null ? "" : esc(String(o.goal))}"></div><button type="button" class="main" data-meta>Calcular</button></div><p class="out-meta"></p></section>`);
      const mout = $(".out-meta", gb), calc = () => {
        const raw = $("#metaf", gb).value.trim(); if (!raw) { mout.textContent = ""; return; } const g = D.toNumber(raw, "br"); if (g === null) { mout.textContent = "Não entendi esse valor."; return; } o.goal = raw;
        let acc = 0, hit = -1, cumv = f.values.map(v => (acc += v));
        const seq = cum ? cumv : f.values, up = g >= (cum ? 0 : last);
        for (let i = 0; i < seq.length; i++) if (up ? seq[i] >= g : seq[i] <= g) { hit = i; break; }
        const faixa = cum ? f.hi.map((v, i) => f.hi.slice(0, i + 1).reduce((a, b) => a + b, 0)) : f.hi, pior = cum ? f.lo.map((v, i) => f.lo.slice(0, i + 1).reduce((a, b) => a + b, 0)) : f.lo;
        let opt = -1, pes = -1; for (let i = 0; i < seq.length; i++) { if (opt < 0 && (up ? faixa[i] >= g : faixa[i] <= g)) opt = i; if (pes < 0 && (up ? pior[i] >= g : pior[i] <= g)) pes = i; }
        mout.innerHTML = hit >= 0
          ? `<strong>A previsão alcança ${esc(V(g))} em ${esc(D.periodLabel(fut[hit], o.period))}</strong>, no ${hit + 1}º ${per} à frente.${opt >= 0 && opt !== hit ? ` No cenário otimista, já em ${esc(D.periodLabel(fut[opt], o.period))}.` : ""}${pes >= 0 && pes !== hit ? ` No pessimista, só em ${esc(D.periodLabel(fut[pes], o.period))}.` : pes < 0 ? " No cenário pessimista, não chega dentro do prazo." : ""}`
          : `<strong>A previsão não alcança ${esc(V(g))} nos próximos ${o.h} ${pers}.</strong>` + (opt >= 0 ? ` Só no cenário otimista, em ${esc(D.periodLabel(fut[opt], o.period))}.` : ` Nem no cenário otimista: ${cum ? `o total chega a ${esc(V(hi))}` : `o teto da faixa chega a ${esc(V(f.hi[f.hi.length - 1]))}`}.`);
      };
      $("[data-meta]", gb).addEventListener("click", calc); $("#metaf", gb).addEventListener("keydown", e => { if (e.key === "Enter") { e.preventDefault(); calc(); } }); if (o.goal) calc();
      node(`<section class="sheet"><h3>Modelos testados</h3><p>Todos fizeram as mesmas ${num(f.tested)} previsões sobre o passado, sem ver o que vinha depois. O erro médio é a distância entre o previsto e o que de fato aconteceu.</p>${C.tableHTML({ head: ["Modelo", "Erro médio", "Erro médio em %"], rows: f.ranking.map(m => [m.name + (m.name === f.model ? " (escolhido)" : ""), num(m.mae), m.mape === null ? "n/d" : pct(m.mape, 1)]) })}</section>`);
      pyBlock(main, "prever", "Modelo extra com Python (opcional)", `Se você tiver o serviço local rodando com <code>statsmodels</code>, o Marchado ajusta também um SARIMAX sobre a mesma série e mostra a projeção dele ao lado desta. É um modelo com mais graus de liberdade que os oito testados aqui; vale como segunda opinião, não como veredito.`, async saida => {
        const j = await Py.post("/prever", { serie: y, h: +o.h, sazonalidade: sea });
        if (j.erro) { saida.innerHTML = `<p class="notice err">${esc(j.erro)}${j.instalar ? ` Instale com: ${esc(j.instalar)}` : ""}</p>`; return; }
        saida.innerHTML = "";
        C.card(saida, { title: `${nm}: ${j.modelo}`, sub: "Projeção do serviço local, para comparar com a daqui", spec: { type: "line", height: 300, fmt: mm ? mfmt(mm) : undefined, labels: [...at, ...fut].map(a => D.periodLabel(a, o.period)), split: H, band: { from: H - 1, skip: true, lo: [last, ...j.baixo], hi: [last, ...j.alto] }, series: [{ name: "Histórico", values: [...y, ...fut.map(() => null)], color: "var(--s1)" }, { name: "SARIMAX", values: [...y.map((v, i) => (i === H - 1 ? v : null)), ...j.valores], color: "var(--s3)" }, { name: "Previsão do Marchado", values: [...y.map(() => null), ...f.values], color: "var(--hl)", dash: true, thin: true }] } });
        saida.insertAdjacentHTML("beforeend", `<p class="hint">${esc(j.observacao || "")} AIC ${num(j.aic)}. Total previsto pelo SARIMAX: ${esc(V(S.sum(j.valores)))}, contra ${esc(V(tot))} aqui. Os dois saem do mesmo histórico: quando divergem muito, é sinal de que a série não dá para prever com confiança.</p>`);
      });
    });
  }
  function predict(t) {
    const targets = [...A.nums(t).filter(c => c.unique > 5), ...A.cats(t, 8).filter(c => c.role === "categorical")]; if (!targets.length) return miss("Não há coluna para estimar", "É preciso ter um número com valores variados ou uma categoria com até 8 opções."); const o = (st.o.pr = st.o.pr || {}), tn = names(targets); if (!tn.includes(o.y)) { const f = A.nums(t).find(c => c.agg === "mean" && !c.repeated && c.unique > 5); o.y = f ? f.name : tn[0]; o.off = []; } const y = D.col(t, o.y);
    /* linhas certas: alvo repetido por entidade usa uma linha por entidade, senão o modelo decoraria a resposta */
    let rows = Array.from({ length: t.n }, (_, i) => i); if (y.ref) rows = A.unitValues(y).idx; const same = c => { if (!y.ref || c.ref === y.ref) return true; const m = new Map(); for (let i = 0; i < t.n; i++) { const u = y.ref[i]; if (u < 0) continue; if (!m.has(u)) m.set(u, c.values[i]); else if (m.get(u) !== c.values[i]) return false; } return true; }, der = new Set(memo(t, "cor", () => A.correlations(t)).valid.filter(p => p.derived && (p.a === o.y || p.b === o.y)).flatMap(p => [p.a, p.b])), catOK = new Set(names(A.cats(t, 40))), skip = [], F = [];
    for (const c of t.cols) { if (c === y || !c.use) continue; if (der.has(c.name)) { skip.push(`${c.name} (é conta feita com ${o.y})`); continue; } if (!same(c)) continue; const v = rows.map(i => c.values[i]), u = new Set(v).size; if (u < 2) continue; if (c.kind === "num") F.push({ name: c.name, kind: "num", values: v }); else if (c.kind === "date") { if (A.dates(t).some(d => d !== c && d.unique > c.unique && A.sameMonth(t, d, c))) continue; if (c.unique > 12) F.push({ name: `mês de ${c.name}`, kind: "cat", monthOf: c.name, values: v.map(x => (x === null ? null : A.seasonName(x, "month"))) }, { name: c.name, kind: "num", date: true, values: v }); } else if (catOK.has(c.name) && u <= Math.max(12, rows.length / 8)) F.push({ name: c.name, kind: "cat", values: v }); } if (y.kind === "cat") for (const c of A.cats(t, 40)) { const i = F.findIndex(f => f.name === c.name), r = i >= 0 && S.cramer(...(p => [p.x, p.y])(A.pair(t, y, c))); if (r && r.v > .985) { skip.push(`${c.name} (já determina ${o.y})`); F.splice(i, 1); } }
    const s = node(`<section class="sheet"><h3>Estimar uma coluna a partir das outras</h3><p>Mostra o que mais pesa no resultado e permite simular casos.</p><div class="row">${field("Coluna a estimar", "y", tn, o.y)}</div>${F.length ? `<div class="row" role="group" aria-label="Colunas usadas na estimativa">${F.map(f => `<label><input type="checkbox" value="${esc(f.name)}"${o.off.includes(f.name) ? "" : " checked"}> ${esc(f.name)}</label>`).join("")}</div><p class="hint">Desmarque o que você não saberia no momento de estimar: usar uma informação que só existe depois produz um acerto falso.${skip.length ? ` Já ficaram de fora: ${esc(skip.join(", "))}.` : ""}${y.ref ? ` Usa uma linha por unidade de ${esc(y.unit)}.` : ""}</p><div class="row"><button type="button" class="main" data-go>Treinar e testar</button></div>` : `<p class="hint">Nenhuma outra coluna serve para estimar ${esc(o.y)}.</p>`}</section>`), out = node("<div></div>"); s.addEventListener("change", e => { if (e.target.dataset.k === "y") { o.y = e.target.value; o.off = []; render(true); } else o.off = $$("input[type=checkbox]:not(:checked)", s).map(i => i.value); }); if (!F.length) return;
    $("[data-go]", s).addEventListener("click", () => { const fs = F.filter(f => !o.off.includes(f.name)); if (!fs.length) return notice("Marque pelo menos uma coluna.", true); busy(out, "Treinando e testando dois modelos. Pode levar alguns segundos.", () => {
      const cls = y.kind === "cat", r = S.supervised(fs, rows.map(i => y.values[i]), cls ? "class" : "reg"); if (r.error) { out.innerHTML = `<div class="empty"><h3>Não dá para treinar</h3><p>${esc(r.error)}${y.ref ? ` Como ${esc(o.y)} é sempre igual dentro de cada ${esc(y.unit)}, sobram só ${pl(rows.length, "caso independente", "casos independentes")}.` : ""}</p></div>`; return; } const w = r.scores[r.winner], b = r.scores.base, nm = { linear: "linear", forest: "floresta de decisão" };
      out.innerHTML = `<section class="sheet"><h3>${!r.useful ? `As colunas marcadas não ajudam a estimar ${esc(o.y)}` : cls ? `Acerta ${pct(w.acc)} dos casos que não viu` : `Explica ${pct(w.r2)} da variação em casos que não viu`}</h3><div class="verdict"><p>${cls ? `Chutar sempre a categoria mais comum acertaria ${pct(b.acc)}. Dando o mesmo peso a cada categoria, o acerto é de ${pct(w.bal)}, contra ${pct(b.bal)} do chute.` : `Erra em média ${num(w.mae)}. Usar sempre a média erraria ${num(b.mae)}.`}</p><p>Venceu o modelo ${nm[r.winner]}, ${cls ? `com ${pct(w.bal)} contra ${pct(r.scores[r.winner === "linear" ? "forest" : "linear"].bal)}` : `com erro quadrático de ${num(w.rmse)} contra ${num(r.scores[r.winner === "linear" ? "forest" : "linear"].rmse)}`} do outro. Validação cruzada em ${lin(r.n)}${r.total > r.n ? ` sorteadas de ${num(r.total)}` : ""}.</p>${r.useful ? "" : "<p>Falta alguma informação que explique o resultado, ou ele é em grande parte imprevisível. Não use esta estimativa para decidir.</p>"}</div></section><div class="two"><section class="sheet"></section><section class="sheet"></section></div>`; const [, L, R] = $$(".sheet", out);
      C.card(L, { title: "O que mais pesa", sub: "Quanto o erro cresce ao embaralhar cada coluna", spec: { type: "bar", fmt: v => pct(v, 1), items: r.importance.slice(0, 12).map(i => ({ label: i.name, value: i.value })) } });
      if (cls) { const M = r.classes.map(a => r.classes.map(c => { const q = r.predicted.filter(p => p.obs === a); return q.length ? q.filter(p => p.pred === c).length / q.length : null; })); C.card(R, { title: "Onde acerta e onde confunde", sub: "Linha: real. Coluna: estimado", spec: { type: "heat", mode: "seq", rows: r.classes, cols: r.classes, values: M, fmt: v => pct(v) } }); } else { const lab = A.labelCol(t); C.card(R, { title: "Estimado contra real", sub: "Quanto mais perto da diagonal, melhor", spec: { type: "scatter", diag: true, points: r.predicted.map(p => ({ x: p.obs, y: p.pred, label: lab ? lab.values[rows[p.i]] : "" })), xLabel: `${o.y} real`, yLabel: "estimado" } }); }
      if (!r.useful) return;
      /* o produto já define categoria e preço: no simulador, quem é definido por outra coluna acompanha, para não montar um caso impossível */
      const det = (a, b) => { const m = new Map(); for (let i = 0; i < a.values.length; i++) { const k = a.values[i]; if (k === null) continue; if (!m.has(k)) m.set(k, b.values[i]); else if (m.get(k) !== b.values[i]) return null; } return m.size > 1 ? m : null; };
      const D2 = fs.map((b, j) => (b.monthOf && fs.some(f => f.name === b.monthOf) ? [] : fs.map((a, i) => ({ i, m: i !== j && a.kind === "cat" && !a.monthOf ? det(a, b) : null })).filter(x => x.m))), isRoot = j => !(fs[j].monthOf && fs.some(f => f.name === fs[j].monthOf)) && D2[j].every(x => j < x.i && D2[x.i].some(q => q.i === j)), link = new Map(); fs.forEach((f, j) => { if (isRoot(j)) return; if (f.monthOf) { const i = fs.findIndex(q => q.name === f.monthOf); if (i >= 0) return link.set(j, { i, get: v => A.seasonName(v, "month") }); } const x = D2[j].find(q => isRoot(q.i)); if (x) link.set(j, { i: x.i, get: v => x.m.get(v) }); });
      const imp = new Map(r.importance.map(i => [i.name, i.value])), root = fs.map((_, j) => j).filter(j => !link.has(j)), weight = j => Math.max(imp.get(fs[j].name) || 0, ...[...link].filter(([, l]) => l.i === j).map(([k]) => imp.get(fs[k].name) || 0)), top = root.sort((a, b) => weight(b) - weight(a)).slice(0, 8).map(j => fs[j]), along = top.map(f => [f.name, [...link].filter(([, l]) => fs[l.i] === f).map(([k]) => fs[k].name)]).filter(x => x[1].length), follow = v => { for (const [j, l] of link) { const z = l.get(v[l.i]); if (z !== undefined && z !== null) v[j] = z; } return v; }, def = fs.map(f => { const v = f.values.filter(x => x !== null); if (f.kind === "num") return S.median(v); const m = new Map(); v.forEach(x => m.set(x, (m.get(x) || 0) + 1)); return [...m].sort((a, b) => b[1] - a[1])[0][0]; });
      const sim = node(`<section class="sheet"><h3>Simular um caso</h3><p>Começa pelo caso típico.${along.map(([a, b]) => ` Ao mudar ${esc(a)}, ${b.length > 1 ? `acompanham ${esc(b.slice(0, -1).join(", "))} e ${esc(b[b.length - 1])}` : `acompanha ${esc(b[0])}`}.`).join("")}${along.some(([a]) => !fs.find(f => f.name === a).date) ? " Para variar uma dessas por conta própria, desmarque a coluna que a define e treine de novo." : ""}</p><div class="sim">${top.map((f, k) => { const i = fs.indexOf(f), id = `sim${k}`; return `<div class="f"><label for="${id}">${esc(f.name)}</label>${f.kind === "cat" ? `<select id="${id}" data-i="${i}">${opts([...new Set(f.values.filter(v => v !== null))].sort((a, b) => String(a).localeCompare(String(b), "pt-BR")), def[i])}</select>` : f.date ? `<input type="date" id="${id}" data-i="${i}" data-d value="${new Date(def[i]).toISOString().slice(0, 10)}">` : `<input type="number" step="any" id="${id}" data-i="${i}" value="${+def[i].toPrecision(6)}">`}</div>`; }).join("")}</div><p class="result" aria-live="polite"></p></section>`); out.append(sim);
      const upd = () => { const v = def.slice(); let far = []; $$("[data-i]", sim).forEach(e => { const f = fs[e.dataset.i], x = f.kind === "cat" ? e.value : f.date ? Date.parse(e.value) : parseFloat(e.value); if (f.kind !== "cat" && !isFinite(x)) return; v[e.dataset.i] = x; if (f.kind === "num") { const q = f.values.filter(z => z !== null); if (x < q.reduce((a, b) => Math.min(a, b)) || x > q.reduce((a, b) => Math.max(a, b))) far.push(f.name); } }); const p = r.predict(follow(v)), h = far.length ? ` ${far.join(", ")} está fora da faixa vista no treino: resultado pouco confiável.` : ""; if (cls) { const k = p.indexOf(Math.max(...p)); $(".result", sim).innerHTML = `${esc(r.classes[k])}<small>${r.classes.map((c, j) => [c, p[j]]).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([c, q]) => `${esc(c)}: ${pct(Math.max(0, Math.min(1, q)))}`).join(", ")}.${esc(h)}</small>`; } else $(".result", sim).innerHTML = `${num(p[0])}<small>Em 8 de cada 10 testes o real ficou entre ${num(p[0] - r.band)} e ${num(p[0] + r.band)}.${esc(h)}</small>`; }; sim.addEventListener("input", upd); upd(); }); });
  }

  /* ---------- Exportar ---------- */
  const RCSS = `:root{--page:#fff;--panel:#fff;--well:#eeeee8;--line:#cbcbc0;--grid:#e2e2da;--ink:#221d19;--ink2:#5b554c;--s1:#00759f;--s2:#c08316;--s3:#8a3b6e;--s4:#c95f33;--s5:#2e8b80;--hl:#b3341f;--neg:#c4532f;--mid:#ebeae3;--mute:#b5b2a7;--on:#fff;--cap:78%}body{font:15px/1.5 Arial,sans-serif;color:var(--ink);max-width:820px;margin:32px auto;padding:0 20px}h1{font-size:28px;margin:0 0 4px}h2{font-size:21px;margin:34px 0 10px;border-top:3px solid var(--ink);padding-top:12px}h3{font-size:17px;margin:0 0 6px}article{margin:0 0 26px;break-inside:avoid}p{margin:4px 0}.m{color:var(--ink2);font-size:13px}table{border-collapse:collapse;width:100%;font-size:13px}th,td{text-align:left;padding:5px 8px;border-bottom:1px solid var(--line)}.r{text-align:right}.legend span{margin-right:14px;font-size:13px}.legend i{display:inline-block;width:10px;height:10px;margin-right:5px}svg{max-width:100%;height:auto;margin-top:8px}.mk text{fill:var(--ink2);font:12px Arial}.mk .lab,.mk .val{fill:var(--ink)}.mk .on{fill:var(--on)}.mk .grid{stroke:var(--grid)}.mk .axis,.mk .whisk{stroke:var(--ink2)}.mk .ref{stroke:var(--ink2);stroke-width:1.5;stroke-dasharray:6 4}.mk .fit{stroke:var(--ink);stroke-width:2}.mk .line{fill:none;stroke-width:2}.mk .dash{stroke-dasharray:6 4}.mk .dot{stroke:#fff}.mk .pad,.mk .rule{display:none}.mk .future{fill:var(--well)}.capa{padding-bottom:4px}.dic td,.dic th{text-align:left}.kicker{text-transform:uppercase;letter-spacing:.08em;font-size:12px;color:var(--ink2);margin:0 0 4px}.sec>h2>span{display:inline-block;min-width:26px;color:var(--ink2)}.sec{break-inside:auto}figure{margin:10px 0}figcaption{color:var(--ink2);font-size:13px}.cat{text-transform:uppercase;letter-spacing:.06em;font-size:11.5px;color:var(--ink2);margin:0}.act{margin-top:8px}ol,ul{margin:6px 0 6px 20px;padding:0}li{margin:3px 0}.print{font:inherit;font-weight:600;padding:9px 16px;margin-top:12px;border:1px solid var(--ink);border-radius:4px;background:var(--ink);color:#fff;cursor:pointer}footer{margin-top:28px;padding-top:12px;border-top:1px solid var(--line)}.stats{list-style:none;display:flex;flex-wrap:wrap;gap:2px 18px;margin:8px 0 0;padding:8px 0 0;border-top:1px solid var(--line);font-size:13px}.stats li{color:var(--ink2)}.stats b{color:var(--ink)}@media print{body{margin:0;max-width:none}.print{display:none}h2{break-after:avoid}article,figure,table{break-inside:avoid}@page{margin:16mm}}`;
  const today = () => new Date().toLocaleDateString("pt-BR"), stamp = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(v => String(v).padStart(2, "0")).join("-"); }, origin = t => (st.source === "model" ? st.model.joined.join(", ") : t.name), filt = () => st.filters.map(f => D.filterLabel(source(), f)).join("; ");
  /** As frases do resumo executivo, usadas na tela e no relatório. */
  function sumParts(t, F, Q) {
    const RISK = ["Estrutura", "Distribuição", "Anomalia"], risk = F.filter(f => RISK.includes(f.cat)), sig = F.filter(f => !RISK.includes(f.cat));
    const dt = A.dates(t).filter(c => !c.ref).sort((a, b) => b.unique - a.unique)[0], v = dt ? dt.values.filter(x => x !== null) : [];
    const span = v.length ? `, de ${D.fmtDate(Math.min(...v))} a ${D.fmtDate(Math.max(...v))}` : "";
    const say = f => f.title.replace(/\.$/, ""), P = [];
    P.push(`<p><strong>Em resumo.</strong> ${lin(t.n)} e ${colu(t.cols.filter(c => c.use).length)} em uso${span}. ${sig.length ? `O que mais pesa: ${sig.slice(0, 2).map(f => esc(say(f))).join("; ")}.` : "Nenhum padrão se destacou do acaso: os números acima valem como retrato, não como descoberta."}</p>`);
    const probs = [...risk.slice(0, 2).map(f => esc(say(f))), ...(Q.length ? [`${pl(Q.length, "coluna", "colunas")} com vazios, valores ilegíveis ou repetição`] : [])];
    if (probs.length) P.push(`<p><strong>Pontos de atenção.</strong> ${probs.join("; ")}. Resolver isso muda as contas que vêm depois.</p>`);
    else if (F.length) P.push(`<p><strong>Pontos a favor.</strong> Nenhum vazio relevante, valor ilegível ou linha repetida atrapalhando: as contas abaixo saem de dados limpos.</p>`);
    if (F.length) P.push(`<p><strong>Primeiro passo.</strong> ${esc(F[0].act)}</p>`);
    return P;
  }
  /** Relatório em uma página: conta a história dos dados, do que são até o que fazer. Vira PDF pela impressão do navegador. */
  function report(t) {
    const F = memo(t, "find", () => A.findings(t)), Q = memo(t, "qual", () => A.quality(t));
    const N = A.nums(t).map(c => [c, S.describe(A.unitValues(c).v)]).filter(x => x[1]);
    const der = memo(t, "cor", () => A.correlations(t)).valid.filter(p => p.derived).map(p => p.b);
    const dt = A.dates(t).filter(c => !c.ref).sort((a, b) => b.unique - a.unique)[0], dv = dt ? dt.values.filter(x => x !== null) : [];
    const span = dv.length ? `${D.fmtDate(Math.min(...dv))} a ${D.fmtDate(Math.max(...dv))}` : null;
    const cols = Dc.columns(t, { derived: der, tables: st.tables });
    const rels = st.rels.filter(r => r.on), joined = st.source === "model";
    const grain = joined ? `uma linha de ${esc(st.model.base)} com as colunas trazidas das outras tabelas` : "um registro da tabela";
    const sec = (n, title, body) => `<section class="sec"><h2><span>${n}</span> ${esc(title)}</h2>${body}</section>`;
    const chart = f => { const d = f.chart ? C.draw({ ...f.chart.spec, title: f.chart.title }, 780) : null; return d ? `<figure>${d.legend}${d.svg.replace(/ data-tip="[^"]*"/g, "")}${d.note ? `<figcaption>${esc(d.note)}</figcaption>` : ""}</figure>${f.chart.stats ? statStrip(f.chart.stats) : ""}` : ""; };
    const prep = [];
    if (joined) prep.push(`As tabelas foram juntadas a partir de ${esc(st.model.base)}. ${st.model.log.map(l => `${esc(l.table)}: ${l.mode === "aggregate" ? "resumida antes de juntar" : "juntada linha a linha"}, ${num(l.after)} linhas depois da junção`).join(". ")}.`);
    if (st.filters.length) prep.push(`Filtros em uso: ${esc(filt())}. Tudo neste relatório vale só para essas linhas.`);
    if (st.measures.length) prep.push(`Medidas criadas: ${st.measures.map(m => `${esc(m.name)} (${esc(Me.formula(t, m))})`).join("; ")}. Elas são recalculadas dentro de cada grupo, não somadas linha a linha.`);
    const alt = t.cols.filter(c => c.role !== c.detected);
    if (alt.length) prep.push(`Tipos ajustados à mão: ${alt.map(c => `${esc(c.name)} passou a ${esc(D.ROLES[c.role])}`).join("; ")}.`);
    prep.push("Nenhum valor foi inventado ou preenchido: linha sem valor fica de fora da conta que usaria aquela coluna.");
    const acts = [...new Set(F.map(f => f.act))].slice(0, 6);
    return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width"><title>Relatório: ${esc(origin(t))}</title><style>${RCSS}</style></head><body>
<header class="capa">
  <p class="kicker">Relatório de análise</p>
  <h1>${esc(origin(t))}</h1>
  <p class="m">${lin(t.n)}, ${colu(t.cols.length)}${span ? `, de ${span}` : ""}. Gerado em ${today()} pelo Marchado. Todo o cálculo foi feito no navegador de quem gerou: os dados não saíram da máquina.</p>
  <button type="button" class="print" onclick="window.print()">Imprimir ou salvar em PDF</button>
</header>
${sec(1, "O que estamos olhando", `
  <p>A fonte é ${esc(origin(t))}. Cada linha é ${grain}. ${span ? `O período coberto vai de ${span}.` : "Não há coluna de data no conjunto."}</p>
  ${rels.length ? `<h3>Como as tabelas se ligam</h3><ul>${Dc.relations(st.tables, st.rels).map(x => `<li>${esc(x)}</li>`).join("")}</ul><p class="m">A notação 1:N diz quantas linhas de um lado casam com o outro. Linhas sem par não entram na junção e aparecem acima.</p>` : ""}
  <h3>Dicionário de colunas</h3>
  <p>O que cada coluna guarda, como ela é preenchida e o cuidado que pede.</p>
  <div class="dic">${C.tableHTML({ head: ["Coluna", "Tipo", "Preenchido", "Distintos", "Valores", "Exemplos", "Cuidado"], rows: cols.map(c => [c.nome, c.tipo + (c.calculo ? ` (${c.calculo.toLowerCase()})` : ""), c.preenchido, num(c.distintos, 0), c.faixa, c.exemplos.join("; "), c.cuidado || "-"]) })}</div>`)}
${sec(2, "Como o conjunto foi preparado", prep.map(p => `<p>${p}</p>`).join(""))}
${sec(3, "O retrato em números", `${sumParts(t, F, Q).join("")}
  ${C.tableHTML({ head: ["Coluna", "Valores", "Média", "Mediana", "Desvio", "Mínimo", "Máximo"], rows: N.map(([c, d]) => [c.name, num(d.n), num(d.mean), num(d.median), num(d.sd), num(d.min), num(d.max)]) })}
  <p class="m">Média é o valor médio; mediana é o valor do meio. Quando as duas se afastam, a média está sendo puxada por poucos casos altos.</p>`)}
${sec(4, "O que encontramos", F.length ? F.map((f, i) => `<article><p class="cat">${esc(f.cat)}</p><h3>${i + 1}. ${esc(f.title)}</h3><p>${esc(f.text)}</p>${chart(f)}<p class="act"><strong>${esc(f.act)}</strong></p><p class="m">Como foi medido: ${esc(f.how)}</p></article>`).join("") : "<p>Nenhum padrão passou nos testes. Com os dados atuais, não há achado que se sustente fora do acaso.</p>")}
${sec(5, "Qualidade dos dados", Q.length ? C.tableHTML({ head: ["Coluna", "Situação", "O que significa"], rows: Q.map(q => [q.col, q.what, q.text]) }) : "<p>Sem vazios relevantes, valores ilegíveis ou linhas repetidas.</p>")}
${sec(6, "Conclusões e próximos passos", `${F.length ? `<ol>${acts.map(a => `<li>${esc(a)}</li>`).join("")}</ol>` : "<p>O próximo passo é trazer mais histórico ou mais colunas: com o que existe hoje, nada se destacou.</p>"}
  <p>O que este relatório não faz: não prova causa, só mede associação; não conhece promoções, contratos, feriados ou mudanças planejadas; e vale apenas para as linhas filtradas acima.</p>`)}
<footer class="m">Marchado: análise de dados no navegador. Cada achado traz o teste que o sustenta e a margem de dúvida. Para salvar em PDF, use Imprimir e escolha "Salvar como PDF".</footer>
</body></html>`;
  }
  const out = (c, v) => (v === null ? null : c.kind === "date" ? D.fmtDate(v) : v), matrix = t => [t.cols.map(c => c.name), ...Array.from({ length: t.n }, (_, i) => t.cols.map(c => out(c, c.values[i])))];
  V.exportar = function () {
    if (!need()) return; const t = ds(); head("Exportar", `Sai exatamente o que está sendo analisado: ${esc(origin(t))}, ${lin(t.n)}${st.filters.length ? `, com ${pl(st.filters.length, "filtro", "filtros")}` : ""}.`); const L = [["abrir", "Relatório para PDF", "A história dos dados em uma página: o que são as colunas, como as tabelas se ligam, como o conjunto foi preparado, os achados com gráficos e as conclusões. Abre em outra aba já pronto para o botão Imprimir, onde o navegador salva em PDF.", "Abrir relatório"], ["report", "Relatório em arquivo", "O mesmo relatório, salvo como página HTML que abre em qualquer navegador, sem internet.", "Baixar relatório"], ["xlsx", "Planilha Excel", "Abas com os dados combinados, os achados, o resumo das colunas e os registros fora do padrão.", "Baixar Excel"], ["csv", "Dados em CSV", "Só a tabela combinada, com ponto e vírgula e vírgula decimal, pronta para o Excel brasileiro.", "Baixar CSV"], ["json", "Resultados em JSON", "Achados, correlações, resumo e ligações, para outro sistema ler.", "Baixar JSON"]];
    node(`<section class="sheet"><ul class="out">${L.map(([k, a, b, c]) => `<li><div><h3>${a}</h3><p>${b}</p></div><button type="button" data-x="${k}">${c}</button></li>`).join("")}</ul></section>`).addEventListener("click", e => { const b = e.target.closest("[data-x]"); if (!b) return; const k = b.dataset.x, f = `marchado-${stamp()}`; b.disabled = true; setTimeout(() => { try {
      if (k === "abrir") { const w = open("", "_blank"); if (!w) notice("O navegador bloqueou a nova aba. Libere a janela para este site ou use Baixar relatório.", true); else { w.document.write(report(t)); w.document.close(); w.document.title = `Relatório: ${origin(t)}`; } }
      if (k === "report") C.save(`${f}.html`, report(t), "text/html;charset=utf-8"); if (k === "csv") C.save(`${f}.csv`, "\ufeff" + Papa.unparse(matrix(t).map(r => r.map(v => (typeof v === "number" ? String(v).replace(".", ",") : v))), { delimiter: ";", escapeFormulae: true }), "text/csv;charset=utf-8");
      if (k === "json") { const c = memo(t, "cor", () => A.correlations(t)); C.save(`${f}.json`, JSON.stringify({ fonte: origin(t), linhas: t.n, filtros: st.filters, ligacoes: st.rels.filter(r => r.on).map(r => ({ de: T(r.a).name, para: T(r.b).name, colunas: r.pairs })), colunas: t.cols.map(c => ({ nome: c.name, tipo: D.ROLES[c.role], distintos: c.unique, vazios: c.missing })), resumo: Object.fromEntries(A.nums(t).map(c => [c.name, S.describe(A.unitValues(c).v)])), correlacoes: c.valid.map(({ a, b, r, rho, p, q, n, derived }) => ({ a, b, pearson: r, spearman: rho, p, q, n, derivada: derived })), achados: memo(t, "find", () => A.findings(t)).map(({ chart, ...r }) => r), qualidade: A.quality(t) }, null, 2), "application/json"); }
      if (k === "xlsx") { const wb = XLSX.utils.book_new(), add = (n, m) => XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(m), n); add("Achados", [["Assunto", "Achado", "Explicação", "O que fazer", "Como foi medido"], ...memo(t, "find", () => A.findings(t)).map(x => [x.cat, x.title, x.text, x.act, x.how])]); add("Dados", matrix(t)); add("Dicionário", [["Coluna", "Tipo", "Agregação padrão", "Preenchido", "Distintos", "Valores", "Exemplos", "Cuidado ao usar"], ...Dc.columns(t, { derived: memo(t, "cor", () => A.correlations(t)).valid.filter(p => p.derived).map(p => p.b), tables: st.tables }).map(c => [c.nome, c.tipo, c.calculo, c.preenchido, c.distintos, c.faixa, c.exemplos.join("; "), c.cuidado]), [], ["Como ler esta aba"], ["Cada linha descreve uma coluna da aba Dados: o que ela guarda, quanto dela está preenchido, a faixa dos valores e o cuidado que ela pede."], ["Agregação padrão é a conta que o Marchado usa ao agrupar: soma para valores que se acumulam, média para notas, taxas e percentuais."], ["Coluna marcada como razão ou percentual não se soma: para dividir totais, crie uma medida (soma de A dividida pela soma de B)."], ...(st.rels.filter(r => r.on).length ? [[], ["Ligações entre tabelas"], ...Dc.relations(st.tables, st.rels).map(x => [x])] : []), ...(st.filters.length ? [[], ["Filtros aplicados"], [filt()]] : [])]); add("Resumo", [["Coluna", "Valores", "Soma", "Média", "Mediana", "Desvio", "Mínimo", "Máximo"], ...A.nums(t).map(c => { const d = S.describe(A.unitValues(c).v); return [c.name, d.n, d.sum, d.mean, d.median, d.sd, d.min, d.max]; })]); const an = memo(t, "anom", () => A.anomalies(t)); add("Fora do padrão", [[an.labelName, "Linha de dados", "Motivo"], ...an.rows.map(r => [r.label, r.i + 1, r.why.join("; ")])]); C.save(`${f}.xlsx`, new Blob([XLSX.write(wb, { bookType: "xlsx", type: "array" })]), ""); } notice("Arquivo gerado. Procure na pasta de downloads."); } catch (x) { console.error(x); notice(`Não foi possível gerar o arquivo: ${x.message}.`, true); } b.disabled = false; }, 30); });
  };

  /** Leitura direta do SQL Server pelo serviço local em Python. Opcional: sem o serviço, a seção só explica como ligar. */
  function sqlBlock() {
    const s = node(`<section class="sheet"><h3>Trazer dados do SQL Server (opcional)</h3>
      <p>Com o serviço local do Python ligado com <code>--permitir-sql</code> e o <code>pyodbc</code> instalado, o Marchado executa uma consulta de leitura e traz o resultado como mais uma tabela. A conexão é entre o seu computador e o seu banco: nada passa por servidor nenhum.</p>
      <p class="hint" data-estado>Procurando o serviço local.</p>
      <div data-form hidden>
        <div class="row"><div class="f" style="flex:1 1 100%"><label for="sqlc">String de conexão</label><input id="sqlc" type="text" placeholder="Driver={ODBC Driver 18 for SQL Server};Server=servidor;Database=base;UID=usuario;PWD=senha;TrustServerCertificate=yes"></div></div>
        <div class="row"><div class="f" style="flex:1 1 100%"><label for="sqlq">Consulta</label><textarea id="sqlq" rows="4" placeholder="SELECT ... FROM ... WHERE ..."></textarea></div></div>
        <div class="row"><div class="f"><label for="sqln">Nome da tabela</label><input id="sqln" type="text" value="consulta"></div><button type="button" class="main" data-run>Trazer dados</button><span class="hint">A conexão e a consulta ficam só nesta página; nada é salvo.</span></div>
      </div><div data-out></div></section>`);
    const est = $("[data-estado]", s), form = $("[data-form]", s), out = $("[data-out]", s);
    const ajuda = `<details><summary>Como ligar</summary><p>Na pasta do Marchado: <code>python3 python/machado_servico.py --permitir-sql</code>. Precisa do <code>pyodbc</code> (<code>pip install pyodbc</code>) e do driver ODBC da Microsoft instalado. Só consultas que começam com SELECT ou WITH são aceitas.</p></details>`;
    Py.check().then(st => {
      if (!st) { est.textContent = "Serviço Python não encontrado. Enquanto isso, exporte o resultado da consulta em CSV ou Excel e solte aqui."; out.innerHTML = ajuda; return; }
      if (!st.sql) { est.textContent = `Serviço no ar (Python ${st.python}), mas iniciado sem --permitir-sql.`; out.innerHTML = ajuda; return; }
      if (!st.bibliotecas.pyodbc) { est.textContent = "Serviço no ar, mas sem a biblioteca pyodbc."; out.innerHTML = ajuda; return; }
      est.textContent = `Serviço local pronto, Python ${st.python}.`; form.hidden = false;
    });
    $("[data-run]", s).addEventListener("click", async () => {
      const conexao = $("#sqlc", s).value.trim(), consulta = $("#sqlq", s).value.trim(), nome = $("#sqln", s).value.trim() || "consulta";
      if (!conexao || !consulta) return notice("Informe a conexão e a consulta.", true);
      const b = $("[data-run]", s); b.disabled = true; out.innerHTML = `<p class="muted" role="status">Consultando o banco pelo serviço local.</p>`;
      const j = await Py.post("/sql", { conexao, consulta });
      b.disabled = false;
      if (j.erro) { out.innerHTML = `<p class="notice err">${esc(j.erro)}${j.instalar ? ` Instale com: ${esc(j.instalar)}` : ""}</p>`; return; }
      if (!j.linhas || !j.linhas.length) { out.innerHTML = `<p class="notice">A consulta não devolveu linhas.</p>`; return; }
      out.innerHTML = `<p class="hint">${num(j.linhas.length)} linhas e ${num(j.colunas.length)} colunas${j.cortado ? ", cortadas no limite do serviço" : ""}.</p>`;
      addTables([D.makeTable(nome, j.colunas, j.linhas)]);
    });
  }

  /** Cartão global do serviço Python local na tela Dados, separado do SQL Server. */
  function pythonCard() {
    return pyBlock(
      main,
      null,
      "Serviço Python local (opcional)",
      "Deixe ligado desde o início para usar automaticamente os recursos extras nas telas de Análises (<code>scipy</code>) e Previsões (<code>statsmodels</code>), independente da tabela aberta. O acesso ao SQL Server fica em um bloco separado.",
      null
    );
  }

  /** Bloco do Python: permite ligar/desligar o uso do serviço local, testar conexão, copiar o comando e desligar o serviço pela própria tela. */
  function pyBlock(host, recurso, titulo, texto, rodar) {
    const s = document.createElement("section"); s.className = "sheet";
    s.innerHTML = `<h3>${esc(titulo)}</h3><p>${texto}</p>
      <div class="row"><label><input type="checkbox" data-pyon${Py.permitido ? " checked" : ""}> Permitir usar o Python local nesta máquina</label></div>
      <div class="row" data-acao><span class="hint">Procurando o serviço local.</span></div>
      <div data-saida></div>`;
    host.append(s);
    const acao = $("[data-acao]", s), saida = $("[data-saida]", s), tog = $("[data-pyon]", s);
    const cmdCopiar = cmd => `<code data-cmd>${esc(cmd)}</code> <button type="button" data-copy="${esc(cmd)}">Copiar</button>`;
    const libsTxt = st => {
      const L = st && st.bibliotecas ? Object.entries(st.bibliotecas).filter(([, v]) => v).map(([k, v]) => `${k} ${v}`) : [];
      return L.length ? L.join(", ") : "nenhuma extra";
    };
    const ajudaHTML = () => `<details><summary>Como ligar o Marchado com Python nesta máquina</summary>
      <p>O navegador não pode abrir programas do seu computador sozinho. Para rodar o site e o serviço Python juntos em um comando, execute na pasta do Marchado:</p>
      <div class="row">${cmdCopiar("python3 machado.py")}</div>
      <p>Se você já abriu o site de outro jeito e quer ligar só o serviço Python:</p>
      <div class="row">${cmdCopiar("python3 python/machado_servico.py")}</div>
      <p>Para as contas extras desta seção, instale as bibliotecas opcionais:</p>
      <div class="row">${cmdCopiar("pip install scipy statsmodels")}</div>
      <div class="row"><div class="f"><label>Endereço local do serviço</label><input type="text" data-pyurl value="${esc(Py.base)}" spellcheck="false" autocomplete="off"></div><button type="button" data-saveurl>Salvar e testar</button></div>
      <p class="hint">Ouve só em 127.0.0.1, não envia nada para fora e pode ser parado com Ctrl+C ou pelo botão Desligar serviço.</p></details>`;

    const pintar = st => {
      if (!Py.permitido) {
        acao.innerHTML = `<span class="hint">Uso do Python local desativado. Marque a opção acima se quiser conectar ao serviço nesta máquina.</span>`;
        saida.innerHTML = "";
        return;
      }
      if (!st) {
        acao.innerHTML = `<button type="button" data-recheck>Testar conexão novamente</button><span class="hint">Serviço Python não encontrado em ${esc(Py.base)}. Esta seção é opcional.</span>`;
        saida.innerHTML = ajudaHTML();
        return;
      }
      if (!recurso) {
        const falta = ["scipy", "statsmodels"].filter(k => !st.bibliotecas || !st.bibliotecas[k]);
        acao.innerHTML = `<button type="button" data-recheck>Testar conexão</button>${st.desligar ? `<button type="button" data-stop>Desligar serviço</button>` : ""}<span class="hint"><strong>Conectado</strong> · Python ${esc(st.python)} em ${esc(Py.base)}</span>`;
        saida.innerHTML = `<p class="hint">Bibliotecas detectadas: ${esc(libsTxt(st))}.${falta.length ? ` Para liberar todos os modelos extras, instale: <code>${esc("pip install " + falta.join(" "))}</code>.` : " Tudo pronto para Análises e Previsões."}</p>${falta.length ? `<div class="row">${cmdCopiar("pip install " + falta.join(" "))}</div>` : ""}`;
        return;
      }
      if (!Py.has(recurso)) {
        const faltaLib = recurso === "prever" ? "statsmodels" : recurso === "testes" ? "scipy" : "pyodbc";
        acao.innerHTML = `<button type="button" data-recheck>Testar conexão novamente</button>${st.desligar ? `<button type="button" data-stop>Desligar serviço</button>` : ""}<span class="hint">Serviço ativo (Python ${esc(st.python)}), mas falta <code>${esc(faltaLib)}</code>.</span>`;
        saida.innerHTML = `<p class="hint">Bibliotecas detectadas: ${esc(libsTxt(st))}.</p><div class="row">${cmdCopiar(`pip install ${faltaLib}`)}</div>` + ajudaHTML();
        return;
      }
      acao.innerHTML = `<button type="button" class="main" data-go>Calcular com o Python</button><button type="button" data-recheck>Testar conexão</button>${st.desligar ? `<button type="button" data-stop>Desligar serviço</button>` : ""}<span class="hint">Serviço local ativo (Python ${esc(st.python)}).</span>`;
      saida.innerHTML = `<p class="hint">Bibliotecas detectadas: ${esc(libsTxt(st))}.</p>`;
    };

    const checar = (forcar) => {
      if (!Py.permitido) return pintar(null);
      acao.innerHTML = `<span class="hint">Procurando o serviço local em ${esc(Py.base)}.</span>`;
      (forcar ? Py.recheck() : Py.check()).then(st => { if (s.isConnected) pintar(st); });
    };

    tog.addEventListener("change", () => { Py.setPermitido(tog.checked); checar(true); });
    s.addEventListener("click", async e => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.copy) {
        try { await navigator.clipboard.writeText(b.dataset.copy); notice(`Comando copiado: ${b.dataset.copy}`); }
        catch { notice("Não foi possível copiar automaticamente. Selecione e copie o comando.", true); }
        return;
      }
      if (b.hasAttribute("data-recheck")) return checar(true);
      if (b.hasAttribute("data-saveurl")) {
        const inp = $("[data-pyurl]", s);
        try { Py.setBase(inp.value.trim()); notice(`Endereço salvo: ${Py.base}`); checar(true); }
        catch (err) { notice(err.message, true); }
        return;
      }
      if (b.hasAttribute("data-stop")) {
        b.disabled = true;
        const r = await Py.desligar();
        if (r && r.ok) notice("Serviço Python local desligado."); else notice((r && r.erro) || "Não foi possível desligar o serviço.", true);
        pintar(Py.state);
        return;
      }
      if (b.hasAttribute("data-go") && rodar) {
        b.disabled = true;
        saida.innerHTML = `<p class="muted" role="status">Calculando no serviço local.</p>`;
        try { await rodar(saida); } catch (err) { saida.innerHTML = `<p class="notice err">${esc(err.message)}</p>`; }
        b.disabled = false;
      }
    });

    checar(false);
    return s;
  }

  /* ---------- Levar para uma IA ---------- */
  const IAK = "marchado-ia";
  const iaCfg = () => { try { return JSON.parse(localStorage.getItem(IAK) || localStorage.getItem("machado-ia")) || {}; } catch { return {}; } };
  V.ia = function () {
    if (!need()) return; const t = ds();
    const o = (st.ia = st.ia || { tarefa: "achados", limit: 2000, resposta: "" });
    if (!o.clear) o.clear = new Set(Cod.suggestClear(t));
    o.clear = new Set([...o.clear].filter(n => D.col(t, n)));
    const cfg = { ...IA.PROVIDERS[iaCfg().provider] ? iaCfg() : { provider: "deepseek" }, ...(o.cfg || {}) };
    head("Levar para uma IA", "O Marchado prepara um pacote com os seus dados, troca por códigos o que você não quiser mostrar e explica para a IA o que é cada coluna. A resposta volta aqui e os códigos viram de novo os nomes de verdade.");

    /* 1. o que sai em claro */
    const s1 = node(`<section class="sheet"><h3>1. O que sai em claro</h3>
      <p>Marque as colunas que podem sair com o valor original. As desmarcadas saem como código: a IA consegue agrupar e comparar, mas não lê o conteúdo.</p>
      <div class="scroll"><table><thead><tr><th scope="col">Sai em claro</th><th scope="col">Coluna</th><th scope="col">Tipo</th><th scope="col">Exemplo</th><th scope="col">Como vai sair</th></tr></thead><tbody>${t.cols.filter(c => c.use).map(c => `<tr><td><input type="checkbox" data-c="${esc(c.name)}"${o.clear.has(c.name) ? " checked" : ""} aria-label="Deixar ${esc(c.name)} em claro"></td><td><strong>${esc(c.name)}</strong></td><td>${esc(D.ROLES[c.role])}</td><td>${esc(Dc.examples(c, 1)[0] || "")}</td><td class="saida">${o.clear.has(c.name) ? "valor original" : "código"}</td></tr>`).join("")}</tbody></table></div>
      <div class="row"><button type="button" data-all-clear>Deixar tudo em claro</button><button type="button" data-none-clear>Codificar tudo que não é número nem data</button></div>
      <p class="hint"><strong>Isto é codificação, não criptografia.</strong> Os números e as datas que saem em claro continuam legíveis, e combinações raras podem identificar alguém mesmo com os nomes trocados. A tabela que liga código e valor nunca é enviada: ela fica nesta página e você pode baixá-la à parte.</p></section>`);
    s1.addEventListener("change", e => { const c = e.target.dataset.c; if (!c) return; e.target.checked ? o.clear.add(c) : o.clear.delete(c); render(true); });
    s1.addEventListener("click", e => { if (e.target.hasAttribute("data-all-clear")) { o.clear = new Set(t.cols.map(c => c.name)); render(true); } if (e.target.hasAttribute("data-none-clear")) { o.clear = new Set(Cod.suggestClear(t)); render(true); } });

    /* 2. o pacote */
    const build = () => {
      const enc = Cod.encode(t, [...o.clear], +o.limit);
      o.rev = enc.rev;
      const der = memo(t, "cor", () => A.correlations(t)).valid.filter(p => p.derived).map(p => p.b);
      const dic = Dc.text(t, { origin: origin(t), derived: der, tables: st.tables, hide: new Set(enc.coded), filters: st.filters.map(f => D.filterLabel(t, f)), grain: st.source === "model" ? `uma linha de ${st.model.base} com as colunas trazidas das outras tabelas` : "um registro da tabela" })
        + (enc.coded.length ? `\n\nColunas que vêm como rótulo em vez do valor: ${enc.coded.join(", ")}.` : "");
      const ctx = [`Fonte: ${origin(t)}.`, `${t.n} linhas no total${enc.cut ? `, das quais as ${enc.rows.length} primeiras seguem nos dados` : ""}.`, st.filters.length ? `Filtros aplicados: ${filt()}.` : "", st.measures.length ? `Medidas definidas: ${st.measures.map(m => `${m.name} = ${Me.formula(t, m)}`).join("; ")}.` : ""].filter(Boolean).join(" ");
      const prompt = IA.prompt({ contexto: ctx, dicionario: dic, tarefa: IA.TAREFAS[o.tarefa], dados: JSON.stringify(enc.rows) });
      const pack = { contexto: ctx, dicionario: dic, instrucoes: IA.TAREFAS[o.tarefa], formato_da_resposta: "JSON com resumo, achados[], riscos[], perguntas[]", colunas: enc.cols, codificadas: enc.coded, linhas: enc.rows };
      return { enc, prompt, pack };
    };
    let B = build();
    const s2 = node(`<section class="sheet"><h3>2. O pacote</h3>
      <div class="row">${field("O que pedir", "tarefa", [["achados", "Encontrar os padrões que importam"], ["conferir", "Auditar a leitura dos dados"], ["acoes", "Virar um plano de ação"], ["perguntas", "Dizer o que estes dados respondem"]], o.tarefa)}${field("Linhas enviadas", "limit", [[500, "500 primeiras"], [2000, "2.000 primeiras"], [5000, "5.000 primeiras"], [50000, "Todas as linhas"]], o.limit)}</div>
      <p class="hint" data-size></p>
      <div class="row"><button type="button" class="main" data-dl>Baixar pacote (.json)</button><button type="button" data-copy>Copiar como texto</button><button type="button" data-key>Baixar a chave (não envie)</button></div>
      <details><summary>Ver o que vai ser enviado</summary><pre class="code" data-prev></pre></details></section>`);
    const paintPack = () => { B = build(); $("[data-size]", s2).textContent = `${num(B.enc.rows.length)} linhas, ${num(B.enc.cols.length)} colunas, ${num(B.enc.coded.length)} delas codificadas. Texto completo com ${num(B.prompt.length)} caracteres${B.enc.cut ? `; ${num(B.enc.cut)} linhas ficaram de fora do envio` : ""}.`; $("[data-prev]", s2).textContent = B.prompt.length > 4000 ? B.prompt.slice(0, 4000) + "\n[...] (recorte da prévia; o arquivo sai completo)" : B.prompt; };
    paintPack();
    bind(s2, o, () => { paintPack(); });
    s2.addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b) return; const f = `marchado-${stamp()}`;
      if (b.hasAttribute("data-dl")) C.save(`${f}-para-ia.json`, JSON.stringify(B.pack, null, 2), "application/json");
      if (b.hasAttribute("data-key")) C.save(`${f}-chave.json`, Cod.keyFile(B.enc.rev), "application/json");
      if (b.hasAttribute("data-copy")) navigator.clipboard.writeText(B.prompt).then(() => notice("Pacote copiado. Cole na conversa com a IA."), () => notice("O navegador não deixou copiar. Use Baixar pacote.", true));
    });

    /* 3. envio direto */
    const s3 = node(`<section class="sheet"><h3>3. Enviar pela API (opcional)</h3>
      <p>Se você tem uma chave de API, o Marchado envia o pacote e traz a resposta sozinho. A chave fica guardada só neste navegador e nunca entra no pacote. <strong>Ao enviar, os dados do pacote saem da sua máquina para o provedor escolhido.</strong></p>
      <div class="row">${field("Provedor", "provider", Object.entries(IA.PROVIDERS).map(([k, p]) => [k, p.name]), cfg.provider)}<div class="f"><label for="iam">Modelo</label><input id="iam" type="text" value="${esc(cfg.model || IA.PROVIDERS[cfg.provider].model)}"></div><div class="f"><label for="iak">Chave</label><input id="iak" type="password" autocomplete="off" value="${esc(cfg.key || "")}" placeholder="cole a chave aqui"></div></div>
      <div class="row"><label><input type="checkbox" id="iasave"${cfg.key ? " checked" : ""}> Guardar chave e modelo neste navegador</label></div>
      <div class="row"><button type="button" class="main" data-send>Enviar para a IA</button><span class="hint" data-st>A chave sai de <span data-site>${esc(IA.PROVIDERS[cfg.provider].site)}</span>.</span></div></section>`);
    const pick = () => ({ provider: $('[data-k="provider"]', s3).value, model: $("#iam", s3).value.trim(), key: $("#iak", s3).value.trim() });
    s3.addEventListener("change", e => {
      if (e.target.dataset.k === "provider") { const p = IA.PROVIDERS[e.target.value]; $("#iam", s3).value = p.model; $("[data-site]", s3).textContent = p.site; }
      const c = pick(); o.cfg = c; if ($("#iasave", s3).checked) { try { localStorage.setItem(IAK, JSON.stringify(c)); } catch {} } else { try { localStorage.removeItem(IAK); } catch {} }
    });
    $("[data-send]", s3).addEventListener("click", async () => {
      const c = pick(); if (!c.key) return notice("Informe a chave da API.", true);
      const st3 = $("[data-st]", s3), btn = $("[data-send]", s3); btn.disabled = true; st3.textContent = "Enviando e aguardando a resposta.";
      try { const out = await IA.send(c, B.prompt); o.resposta = out; st3.textContent = "Resposta recebida."; const ta = $("#iaresp"); if (ta) { ta.value = out; readAnswer(out); } }
      catch (x) { st3.textContent = ""; notice(x.message, true); }
      btn.disabled = false;
    });

    /* 4. resposta de volta */
    if (!Array.isArray(o.arquivos)) o.arquivos = [];
    if (o.ensinarIA === undefined) o.ensinarIA = true;
    const s4 = node(`<section class="sheet"><h3>4. Trazer a resposta de volta</h3>
      <p>Cole o que a IA respondeu ou envie arquivos (CSV, Excel, HTML, JSON, Python, Markdown e outros textos). O Marchado troca cada código pelo valor de verdade, mantém a estrutura do arquivo e libera o download. Nada do que você colar ou enviar sai desta página.</p>
      <div class="row" style="margin:6px 0 12px"><label><input type="checkbox" data-ensina4${o.ensinarIA ? " checked" : ""}> Ensinar o Analista com os padrões das respostas e arquivos decodificados</label></div>
      <div class="drop compact" data-drop4>
        <div class="row">
          <div><strong>Arquivos para decodificar</strong><p class="hint" style="margin:2px 0 0">Solte aqui ou escolha um ou mais arquivos: CSV, TSV, Excel (.xlsx, .xls, .ods), HTML, JSON, Python (.py), Markdown (.md), TXT, SQL, JS, XML e outros.</p></div>
          <button type="button" data-pick4>Escolher arquivos</button>
          <input type="file" multiple accept=".csv,.tsv,.xlsx,.xls,.ods,.xlsm,.html,.htm,.xml,.svg,.json,.ipynb,.py,.md,.markdown,.txt,.js,.ts,.sql,.yaml,.yml,.r,.log" hidden data-file4>
        </div>
      </div>
      <div data-files4></div>
      <div class="f" style="margin-top:14px"><label for="iaresp">Ou cole o texto da resposta</label><textarea id="iaresp" rows="6" placeholder="Cole a resposta da IA">${esc(o.resposta || "")}</textarea></div>
      <div class="row"><button type="button" class="main" data-read>Decodificar e ler</button><button type="button" data-dlresp>Baixar resposta decodificada</button></div>
      <div data-out></div></section>`);
    const out4 = $("[data-out]", s4), files4 = $("[data-files4]", s4), drop4 = $("[data-drop4]", s4), inp4 = $("[data-file4]", s4), ensina4 = $("[data-ensina4]", s4);
    ensina4.addEventListener("change", () => { o.ensinarIA = ensina4.checked; });
    const aprenderComTexto = (texto, fonte, origem) => {
      if (!o.ensinarIA || !Tela || !Tela.aprenderIA || !texto) return null;
      try { return Tela.aprenderIA(texto, { fonte, origem }); } catch (e) { console.error(e); return null; }
    };
    const seloAprendizado = r => (r && r.novas > 0 ? `<p class="notice" style="margin:10px 0">Analista aprendeu <strong>${pl(r.novas, "novo padrão", "novos padrões")}</strong> com este conteúdo e já vai usá-lo nas próximas análises. <a href="#analista/memoria">Ver em Analista → Memória</a></p>` : "");
    const resumoCod = r => (r.total ? `${num(r.known)} de ${num(r.total)} códigos reconhecidos${r.unknown.length ? `. Sem par: ${esc(r.unknown.join(", "))} (resposta de outro pacote?)` : "."}` : "Nenhum código encontrado neste arquivo.");
    const renderArquivos = () => {
      if (!o.arquivos.length) { files4.innerHTML = ""; return; }
      const abrirUm = o.arquivos.length === 1;
      const barra = o.arquivos.length > 1 ? `<div class="row"><button type="button" class="main" data-dlall4>Baixar todos (${o.arquivos.length})</button><button type="button" data-clr4>Limpar lista</button></div>` : "";
      files4.innerHTML = barra + o.arquivos.map((a, i) => {
        const aviso = a.erro
          ? `<p class="notice err" style="width:100%;margin:8px 0 0">${esc(a.erro)}</p>`
          : `<p class="hint" style="margin-top:4px">${esc(a.formato)}${a.abas && a.abas.length > 1 ? ` · ${a.abas.length} abas` : ""}${a.tabela ? ` · ${lin(a.tabela.totalRows)}, ${colu(a.tabela.totalCols)}` : ""} · ${resumoCod(a)}</p>${seloAprendizado(a.aprendido)}`;
        const previa = a.erro ? "" : a.tabela
          ? `<details${abrirUm ? " open" : ""}><summary>Prévia dos dados decodificados${a.tabela.aba ? ` (${esc(a.tabela.aba)})` : ""}</summary>${C.tableHTML({ head: a.tabela.head, rows: a.tabela.rows })}${a.tabela.totalRows > a.tabela.rows.length ? `<p class="hint">Mostrando ${a.tabela.rows.length} de ${num(a.tabela.totalRows)} linhas. O arquivo baixado vem completo.</p>` : ""}</details>`
          : `<details${abrirUm ? " open" : ""}><summary>Prévia do arquivo decodificado</summary><pre class="code">${esc(a.preview.length > 6000 ? a.preview.slice(0, 6000) + "\n[...] (recorte da prévia; o arquivo baixado vem completo)" : a.preview)}</pre></details>`;
        return `<article class="verdict" style="margin-top:10px">
          <div class="row" style="margin:0;justify-content:space-between;align-items:center">
            <strong>${esc(a.nomeOriginal)}</strong>
            <div class="row" style="margin:0">${a.erro ? "" : `<button type="button" class="main" data-dlf4="${i}">Baixar ${esc(a.ext.toUpperCase())}</button>`}<button type="button" data-rmf4="${i}">Remover</button></div>
          </div>${aviso}${previa}</article>`;
      }).join("");
    };
    const processarArquivos = async lista => {
      const files = [...(lista || [])]; if (!files.length) return;
      for (const f of files) {
        try {
          if (f.size > 100 * 1024 * 1024) throw new Error("Arquivo grande demais para decodificar aqui (limite de 100 MB).");
          const buf = await f.arrayBuffer();
          const res = Cod.decodeFile(f.name, new Uint8Array(buf), o.rev);
          const textoParaAprender = res.preview || (res.tabela ? [res.tabela.head.join(" "), ...res.tabela.rows.map(r => r.join(" "))].join("\n") : "");
          res.aprendido = aprenderComTexto(textoParaAprender, f.name, "arquivo");
          o.arquivos.unshift(res);
        } catch (err) {
          o.arquivos.unshift({ nomeOriginal: f.name, erro: `Não foi possível ler ${f.name}: ${err.message}` });
        }
      }
      renderArquivos();
      notice(files.length === 1 ? `Arquivo ${files[0].name} processado.` : `${files.length} arquivos processados.`);
    };
    renderArquivos();
    $("[data-pick4]", s4).addEventListener("click", () => inp4.click());
    inp4.addEventListener("change", () => { processarArquivos(inp4.files); inp4.value = ""; });
    ["dragenter", "dragover"].forEach(ev => drop4.addEventListener(ev, e => { e.preventDefault(); drop4.classList.add("over"); }));
    ["dragleave", "drop"].forEach(ev => drop4.addEventListener(ev, e => { e.preventDefault(); drop4.classList.remove("over"); }));
    drop4.addEventListener("drop", e => processarArquivos(e.dataTransfer && e.dataTransfer.files));
    files4.addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b) return;
      if (b.dataset.dlf4 !== undefined) { const a = o.arquivos[+b.dataset.dlf4]; if (a && !a.erro) C.save(a.nomeSaida, a.dados, a.mime); }
      if (b.dataset.rmf4 !== undefined) { o.arquivos.splice(+b.dataset.rmf4, 1); renderArquivos(); }
      if (b.hasAttribute("data-clr4")) { o.arquivos = []; renderArquivos(); }
      if (b.hasAttribute("data-dlall4")) { o.arquivos.filter(a => !a.erro).forEach((a, i) => setTimeout(() => C.save(a.nomeSaida, a.dados, a.mime), i * 180)); }
    });
    function readAnswer(txt, aprender = false) {
      const chk = Cod.check(txt, o.rev), dec = Cod.decode(txt, o.rev);
      const apr = aprender ? aprenderComTexto(dec, "resposta colada", "texto") : null;
      let j = null; const m = dec.match(/\{[\s\S]*\}/); if (m) { try { j = JSON.parse(m[0]); } catch {} }
      const head = `<p class="hint">${chk.total ? `${num(chk.known)} de ${num(chk.total)} códigos reconhecidos${chk.unknown.length ? `. Sem par: ${chk.unknown.join(", ")} (resposta de outro pacote?)` : "."}` : "A resposta não trouxe códigos: ou tudo saiu em claro, ou a IA não citou nenhum rótulo."}</p>`;
      out4.innerHTML = seloAprendizado(apr) + head + (j
        ? `${j.resumo ? `<div class="verdict"><p><strong>Resumo da IA.</strong> ${esc(j.resumo)}</p></div>` : ""}
           ${Array.isArray(j.achados) && j.achados.length ? j.achados.map(a => `<article class="find solo"><div><p class="cat">IA${a.confianca ? ` · confiança ${esc(a.confianca)}` : ""}</p><h3>${esc(a.titulo || "")}</h3><p>${esc(a.explicacao || "")}</p>${a.evidencia ? `<p class="hint">${esc(a.evidencia)}</p>` : ""}${a.acao ? `<p class="act">${esc(a.acao)}</p>` : ""}</div></article>`).join("") : ""}
           ${Array.isArray(j.riscos) && j.riscos.length ? `<section class="sheet"><h3>Riscos apontados</h3><ul>${j.riscos.map(x => `<li>${esc(x)}</li>`).join("")}</ul></section>` : ""}
           ${Array.isArray(j.perguntas) && j.perguntas.length ? `<section class="sheet"><h3>Perguntas sugeridas</h3><ul>${j.perguntas.map(x => `<li>${esc(x)}</li>`).join("")}</ul></section>` : ""}`
        : `<pre class="code">${esc(dec)}</pre>`)
        + `<p class="hint">O que a IA escreveu é leitura dela, não cálculo do Marchado. Confira cada número nas telas de Achados e Análises antes de usar.</p>`;
    }
    s4.addEventListener("click", e => {
      const b = e.target.closest("button"); if (!b) return; const txt = $("#iaresp", s4).value;
      if (b.hasAttribute("data-read")) { o.resposta = txt; if (!txt.trim()) return notice("Cole a resposta antes.", true); readAnswer(txt, true); }
      if (b.hasAttribute("data-dlresp")) {
        if (!txt.trim()) return notice("Não há resposta para baixar.", true);
        const trim = txt.trim();
        if (/^[\[{]/.test(trim)) {
          const r = Cod.decodeJSON(txt, o.rev);
          if (r.valido) return C.save(`machado-${stamp()}-resposta.json`, r.texto, Cod.mimeFor("json"));
        }
        if (/^<!doctype\s+html|^<html[\s>]/i.test(trim)) {
          return C.save(`machado-${stamp()}-resposta.html`, Cod.decodeHTML(txt, o.rev).texto, Cod.mimeFor("html"));
        }
        C.save(`machado-${stamp()}-resposta.txt`, Cod.decode(txt, o.rev), "text/plain;charset=utf-8");
      }
    });
    if (o.resposta) readAnswer(o.resposta);
  };

  /* ---------- Analista ---------- */
  const irPara = (h, fim) => { if (location.hash === h) render(); else location.hash = h; if (fim) setTimeout(fim, 80); };
  function usarFonte(id) { if (!T(id)) return notice("Essa tabela não está mais aberta.", true); st.source = id; st.filters = []; st.fd = null; st.ds = null; irPara("#analista"); }
  /** Soma os filtros aos que já estão valendo. Na mesma coluna fica o que atende aos dois. Recusa quando não sobra nenhuma linha. */
  function aplicarFiltros(F, quieto) {
    const s = source(), faixa = f => (f.op === "gte" ? [+f.a, Infinity] : f.op === "lte" ? [-Infinity, +f.a] : f.op === "entre" ? [Math.min(f.a, f.b), Math.max(f.a, f.b)] : null), lista = f => f.values || (f.op ? null : [f.value === null ? "" : f.value]); let L = st.filters.map(f => ({ ...f }));
    for (const f of F) {
      if (!D.col(s, f.col)) { notice(`O filtro de ${f.col} não existe no conjunto em análise.`, true); return false; }
      const i = L.findIndex(x => x.col === f.col), v = L[i], n = lista(f) ? { col: f.col, values: lista(f).map(String) } : { ...f }; if (i < 0) { L.push(n); continue; }
      if (n.values && lista(v)) { const ja = new Set(lista(v).map(String)); L[i] = { col: f.col, values: n.values.filter(x => ja.has(x)) }; } else if (faixa(n) && faixa(v)) { const a = Math.max(faixa(n)[0], faixa(v)[0]), b = Math.min(faixa(n)[1], faixa(v)[1]); L[i] = a > b ? { col: f.col, values: [] } : b === Infinity ? { col: f.col, op: "gte", a, b: null } : a === -Infinity ? { col: f.col, op: "lte", a: b, b: null } : { col: f.col, op: "entre", a, b }; } else L.push(n);
    }
    if (!D.filter(s, L).n) { notice("Junto com os filtros que já estão valendo, não sobraria nenhuma linha. Limpe os filtros antes.", true); return false; }
    st.filters = L; st.fd = null; st.ds = null; if (!quieto) { notice(`${pl(L.length, "filtro vale", "filtros valem")} agora em todas as telas. Remova quando quiser, na barra de cima.`); render(); } return true;
  }
  /** Leva um gráfico do Analista para Explorar e avisa quando a tela não aceita uma das colunas. */
  function levarGrafico(g, filtros, medida) {
    if (filtros && filtros.length && !aplicarFiltros(filtros, true)) return; const t = ds(), { n, c, d } = defaults(t), tem = (l, x) => !x || names(l).includes(x), cat = !["line", "scatter", "hist"].includes(g.type);
    const falta = [!asM(g.num) && !tem(n, g.num) && g.num, g.type === "scatter" && !tem(n, g.num2) && g.num2, cat && !tem(c, g.cat) && g.cat, !tem(c, g.split) && g.split, g.type === "line" && !tem(d, g.date) && g.date].filter(Boolean);
    st.o.ex = { ...g, top: [8, 12, 25, 50].find(x => x >= (+g.top || 12)) || 50 };
    irPara("#explorar", () => { const b = $("#big"); if (b) b.closest("section").scrollIntoView(); if (falta.length) notice(`Explorar não oferece ${falta.join(" nem ")}, então o gráfico abriu com outra coluna.`, true); else if (medida || (filtros && filtros.length)) notice([medida ? `Criei a medida ${medida} para este gráfico.` : "", filtros && filtros.length ? "Os filtros da pergunta agora valem no site todo." : ""].filter(Boolean).join(" ")); });
  }
  function ajustarColuna(id, nome, g) { const t = trocarTabela(T(id)), c = D.col(t, nome); if (g.role && g.role !== c.role) { D.setRole(c, g.role); D.annotate(t); } if (g.agg) c.agg = g.agg; if (g.use !== undefined) c.use = g.use; invalidate(); }
  /** Liga ou desliga uma ligação. A sugerida pelo Analista pode ainda não estar na lista. */
  function ligarRel(r, on) { let v = st.rels.find(x => x === r || x.id === r.id || (x.a === r.a && x.b === r.b) || (x.a === r.b && x.b === r.a)); if (!v) { v = { type: "left", many: "aggregate", ...r }; st.rels.push(v); } v.on = on; v.auto = false; if (on) st.source = "model"; invalidate(); }
  const Tela = typeof AnalistaTela !== "undefined" && typeof Analista !== "undefined" ? AnalistaTela({ st, S, D, C, A, Me, T, $, $$, MP, node, head, sub, empty, busy, memo, ds, source, origem, origemTxt, render: () => render(), notice, makeChart, statStrip, opts, asM, lin, pl, need, stamp, addMedida, addDerivada, usarFonte, aplicarFiltros, levarGrafico, ajustarColuna, ligarRel }) : null;
  V.analista = s => (Tela ? Tela.ver(s) : empty("O Analista não foi carregado", "Faltam arquivos da IA (js/rede.js, js/ia-modelo.js, js/analista.js ou js/analista-tela.js). As outras telas funcionam sem eles."));

  /* ---------- Navegação e tema ---------- */
  const route = () => { const [v, s] = location.hash.slice(1).split("/"); return { view: V[v] ? v : "dados", sub: s }; };
  let lastView = null;
  function render(keep) {
    const { view, sub: s } = route(), y = scrollY, act = document.activeElement, ak = act && main.contains(act) && act.dataset.k, same = view + "/" + (s || "") === lastView; $$(".top nav a").forEach(a => (a.getAttribute("href") === "#" + view ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"))); const nav = $(".top nav"), tab = $("[aria-current]", nav); nav.scrollLeft = tab.offsetLeft - (nav.clientWidth - tab.offsetWidth) / 2;
    main.style.minHeight = same ? main.offsetHeight + "px" : ""; main.innerHTML = ""; try { contextBar(view); V[view](s); } catch (e) { console.error(e); node(`<div class="notice err">Algo deu errado ao montar esta tela: ${esc(e.message)}. Seus dados continuam carregados.</div>`); }
    document.title = `${$(`.top nav a[href="#${view}"]`).textContent}: Marchado`; if (same) { scrollTo(0, y); if (ak) { const f = $(`[data-k="${ak}"]`, main); if (f) f.focus({ preventScroll: true }); } setTimeout(() => (main.style.minHeight = ""), 400); } else scrollTo(0, 0); lastView = view + "/" + (s || "");
  }
  addEventListener("hashchange", () => { if (location.hash === "#conteudo") { main.focus(); return; } if (Date.now() - noticeAt > 600) notice(""); render(); });
  /* Mantém a barra de contexto sempre colada logo abaixo do topo congelado em qualquer largura de tela. */
  const topBar = $(".top");
  if (topBar) {
    const syncTopH = () => document.documentElement.style.setProperty("--top-h", topBar.offsetHeight + "px");
    syncTopH();
    if (typeof ResizeObserver !== "undefined") new ResizeObserver(syncTopH).observe(topBar);
    addEventListener("resize", syncTopH);
  }
  const btn = $("#tema"), root = document.documentElement, sync = () => (btn.textContent = root.dataset.theme === "dark" ? "Tema claro" : "Tema escuro"); btn.addEventListener("click", () => { root.dataset.theme = root.dataset.theme === "dark" ? "light" : "dark"; try { localStorage.setItem("marchado-tema", root.dataset.theme); } catch {} sync(); }); sync(); render();
})();
