// =========================================================================
// CIPA BOXER - Calendário de Endomarketing (campanhas, datas comemorativas,
// frases no holerite e ações da CIPA). Dados em endo_acoes (id, ano, dados jsonb).
// =========================================================================

const $ = (id) => document.getElementById(id);
const NOMES_MES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const CATEGORIAS = ["Campanha", "Evento", "Holerite", "CIPA"];
const STATUS = ["Planejado", "Realizado", "Pendente", "Cancelado"];
const EXECUTORES = ["RH / DP", "CIPA", "RH / DP / CIPA", "DP / KTG"];

let acoes = []; // ações próprias do endomarketing (editáveis)
let itensCipa = []; // DQS e SIPAT vindos do sistema da CIPA (só leitura)
let abaAtual = "calendario";
let filtroCard = "";

// ---------- normalização ----------
const statusNorm = (s) => {
  const t = String(s || "").toLowerCase();
  if (t.startsWith("realiz")) return "Realizado";
  if (t.startsWith("cancel")) return "Cancelado";
  if (t.startsWith("pend") || t.startsWith("atras")) return "Pendente";
  return "Planejado";
};
const statusGravar = (s) => ({ Planejado: "Planejada", Realizado: "Realizada", Pendente: "Pendente", Cancelado: "Cancelada" }[s] || "Planejada");
function statusExibido(it) {
  if (it.status === "Planejado" && it.data && it.data < hojeISOLocal()) return "Pendente";
  return it.status;
}
const badgeSit = (it) => {
  const s = statusExibido(it);
  return `<span class="badge st-${s.toLowerCase()}">${escHtml(s)}</span>`;
};
const moeda = (v) => (v == null || v === "" ? "" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));

function deAcao(r) {
  const d = r.dados || {};
  return {
    origem: "endo",
    id: r.id,
    nome: d.nome || "(sem nome)",
    categoria: CATEGORIAS.includes(d.categoria) ? d.categoria : "Campanha",
    data: d.data || "",
    mes: d.mes || (d.data ? Number(d.data.slice(5, 7)) : 0),
    status: statusNorm(d.status),
    responsavel: d.responsavel || "",
    custo: d.custoPrevisto == null || d.custoPrevisto === "" ? null : Number(d.custoPrevisto),
    custoPendente: !!d.custoPendente,
    tema: d.tema || "",
    descricao: d.descricao || "",
    link: d.link || "",
    fornecedor: d.fornecedor || "",
    obs: d.observacoes || "",
    cipa: !!d.cipa,
    raw: d,
  };
}

// ---------- carga ----------
document.addEventListener("DOMContentLoaded", async () => {
  mostrarAvisoConfiguracao();
  if (!(await telaPronta())) return;
  document.querySelectorAll(".tab-btn").forEach((b) =>
    b.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((x) => x.classList.remove("active"));
      b.classList.add("active");
      abaAtual = b.dataset.tab;
      $("tab-calendario").style.display = abaAtual === "calendario" ? "block" : "none";
      $("tab-lista").style.display = abaAtual === "lista" ? "block" : "none";
    })
  );
  ["filtro-ano", "filtro-cat", "filtro-status", "filtro-mes", "filtro-resp", "chk-cipa"].forEach((id) => $(id).addEventListener("change", () => { if (id === "filtro-ano") carregar(); else render(); }));
  $("busca").addEventListener("input", render);
  if (acesso.editor) {
    $("btn-novo").style.display = "";
    $("btn-novo").addEventListener("click", () => abrirFicha(null));
  }
  await carregar(true);
  const id = new URLSearchParams(location.search).get("acao");
  if (id) abrirFicha(id);
});

async function carregar(primeira) {
  if (primeira) {
    const { data } = await supabaseClient.from("endo_acoes").select("ano");
    const anos = [...new Set((data || []).map((x) => x.ano))].sort();
    const atual = new Date().getFullYear();
    if (!anos.includes(atual)) anos.push(atual);
    if (!anos.includes(atual + 1)) anos.push(atual + 1);
    anos.sort();
    const padrao = anos.includes(atual + 1) && (data || []).some((x) => x.ano === atual + 1) && !(data || []).some((x) => x.ano === atual) ? atual + 1 : atual;
    $("filtro-ano").innerHTML = anos.map((a) => `<option ${a === padrao ? "selected" : ""}>${a}</option>`).join("");
  }
  const ano = Number($("filtro-ano").value);
  const [ea, dq, sp] = await Promise.all([
    supabaseClient.from("endo_acoes").select("*").eq("ano", ano).order("id"),
    supabaseClient.from("cipa_dqs").select("id,acao,data_prevista,status,responsavel,significado").eq("ano", ano),
    supabaseClient.from("cipa_sipat").select("id,ano,tema,atividades:cipa_sipat_atividades(id,data,titulo,responsavel,status)"),
  ]);
  [ea, dq, sp].forEach((r) => r.error && console.error(r.error));
  acoes = (ea.data || []).map(deAcao);
  const datasEndo = new Set(acoes.map((a) => a.data));
  itensCipa = [];
  (dq.data || []).forEach((d) => {
    if (!d.data_prevista) return;
    itensCipa.push({
      origem: "cipa", id: "dqs-" + d.id, nome: "DQS · " + d.acao, categoria: "CIPA", data: d.data_prevista, mes: Number(d.data_prevista.slice(5, 7)),
      status: statusNorm(d.status), responsavel: d.responsavel || "CIPA", custo: null, tema: "", descricao: d.significado || "", link: "dqs.html?dqs=" + d.id,
      jaNoEndo: datasEndo.has(d.data_prevista),
    });
  });
  (sp.data || []).forEach((s) =>
    (s.atividades || []).forEach((a) => {
      if (!a.data || Number(a.data.slice(0, 4)) !== ano) return;
      itensCipa.push({
        origem: "cipa", id: "sipat-" + a.id, nome: `SIPAT · ${a.titulo}`, categoria: "CIPA", data: a.data, mes: Number(a.data.slice(5, 7)),
        status: statusNorm(a.status), responsavel: a.responsavel || "CIPA", custo: null, tema: s.tema || "", descricao: "", link: "sipat.html",
        jaNoEndo: acoes.some((x) => x.data === a.data && /sipat/i.test(x.nome)),
      });
    })
  );
  const resp = [...new Set([...acoes, ...itensCipa].map((x) => x.responsavel).filter(Boolean))].sort();
  const sel = $("filtro-resp"), atual = sel.value || "todos";
  sel.innerHTML = '<option value="todos">Todos</option>' + resp.map((r) => `<option ${r === atual ? "selected" : ""}>${escHtml(r)}</option>`).join("");
  render();
}

// ---------- filtros ----------
function listaFiltrada(ignorarCard) {
  let l = [...acoes];
  if ($("chk-cipa").checked) l = l.concat(itensCipa.filter((x) => !x.jaNoEndo));
  const cat = $("filtro-cat").value, st = $("filtro-status").value, mes = $("filtro-mes").value, rp = $("filtro-resp").value, q = $("busca").value.trim().toLowerCase();
  if (cat !== "todas") l = l.filter((x) => x.categoria === cat);
  if (st !== "todas") l = l.filter((x) => statusExibido(x) === st);
  if (mes !== "todos") l = l.filter((x) => String(x.mes) === String(Number(mes)));
  if (rp !== "todos") l = l.filter((x) => x.responsavel === rp);
  if (q) l = l.filter((x) => [x.nome, x.tema, x.descricao, x.responsavel, x.fornecedor].join(" ").toLowerCase().includes(q));
  if (!ignorarCard && filtroCard === "semcusto") l = l.filter((x) => x.origem === "endo" && x.custo == null && x.custoPendente);
  if (!ignorarCard && filtroCard === "semdata") l = l.filter((x) => !x.data);
  return l.sort((a, b) => (a.data || "9999").localeCompare(b.data || "9999") || a.nome.localeCompare(b.nome));
}

function render() {
  const todos = acoes.concat($("chk-cipa").checked ? itensCipa.filter((x) => !x.jaNoEndo) : []);
  const cont = (s) => todos.filter((x) => statusExibido(x) === s).length;
  const st = $("filtro-status").value;
  const custoPrev = acoes.filter((x) => x.status !== "Cancelado").reduce((s, x) => s + (x.custo || 0), 0);
  const semCusto = acoes.filter((x) => x.custo == null && x.custoPendente).length;
  const k = (cls, id, v, rot, on) => `<div class="indicator-card ${cls} clicavel kpi ${on ? "aberto" : ""}" data-f="${id}"><div class="value">${v}</div><div class="label">${rot}</div></div>`;
  $("resumo-endo").innerHTML =
    k("total", "todas", todos.length, "Ações no ano", st === "todas" && !filtroCard) +
    k("concluida", "Realizado", cont("Realizado"), "Realizadas", st === "Realizado") +
    k("andamento", "Planejado", cont("Planejado"), "Planejadas", st === "Planejado") +
    k("atrasada", "Pendente", cont("Pendente"), "Pendentes", st === "Pendente") +
    k("total", "custo", moeda(custoPrev) || "R$ 0,00", "Custo previsto", false) +
    k("total", "semcusto", semCusto, "Custo a definir", filtroCard === "semcusto");
  $("resumo-endo").querySelectorAll(".kpi").forEach((c) =>
    c.addEventListener("click", () => {
      const f = c.dataset.f;
      if (f === "custo") return;
      if (f === "semcusto") { filtroCard = filtroCard === "semcusto" ? "" : "semcusto"; $("filtro-status").value = "todas"; }
      else { filtroCard = ""; $("filtro-status").value = $("filtro-status").value === f ? "todas" : f; }
      render();
    })
  );
  const selMes = $("filtro-mes"), mesAtual = selMes.value || "todos";
  const meses = [...new Set(todos.map((x) => x.mes).filter(Boolean))].sort((a, b) => a - b);
  selMes.innerHTML = '<option value="todos">Todos os meses</option>' + meses.map((m) => { const v = String(m).padStart(2, "0"); return `<option value="${v}" ${v === mesAtual ? "selected" : ""}>${NOMES_MES[m - 1]}</option>`; }).join("");
  renderCalendario();
  renderLista();
}

const diaMes = (iso) => (iso ? iso.slice(8, 10) + "/" + iso.slice(5, 7) : "sem data");
function chipItem(it) {
  const sub = [it.responsavel, it.origem === "cipa" ? "do sistema CIPA" : "", it.custo ? moeda(it.custo) : ""].filter(Boolean).join(" · ");
  return `<div class="cal-item cat-${it.categoria}" data-id="${escHtml(it.id)}" data-o="${it.origem}">
    <span class="dia">${diaMes(it.data).slice(0, 5)}</span>
    <span class="nome">${escHtml(it.nome)}<span class="sub">${escHtml(sub)}</span></span>${badgeSit(it)}</div>`;
}
function renderCalendario() {
  const l = listaFiltrada();
  const porMes = new Map();
  l.forEach((x) => { const m = x.mes || 0; if (!porMes.has(m)) porMes.set(m, []); porMes.get(m).push(x); });
  const meses = $("filtro-mes").value === "todos" ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 0] : [Number($("filtro-mes").value)];
  $("cal-grade").innerHTML = meses
    .filter((m) => m !== 0 || porMes.has(0))
    .map((m) => {
      const its = porMes.get(m) || [];
      return `<div class="cal-mes"><h4>${m ? NOMES_MES[m - 1] : "Sem data"} <small>${its.length} ação(ões)</small></h4>${its.length ? its.map(chipItem).join("") : '<div class="cal-vazio">Nada planejado.</div>'}</div>`;
    })
    .join("");
  $("cal-grade").querySelectorAll(".cal-item").forEach((el) => el.addEventListener("click", () => abrirItem(el.dataset.id, el.dataset.o)));
}
function renderLista() {
  const l = listaFiltrada();
  $("vazio-endo").style.display = l.length ? "none" : "block";
  $("tabela-endo").innerHTML = l
    .map(
      (x) => `<tr class="linha-endo" data-id="${escHtml(x.id)}" data-o="${x.origem}"><td>${x.data ? formatarDataBR(x.data) : '<span class="text-muted">sem data</span>'}</td>
      <td><b>${escHtml(x.nome)}</b>${x.tema ? `<div class="small text-muted">${escHtml(x.tema)}</div>` : ""}</td><td>${escHtml(x.categoria)}${x.origem === "cipa" ? ' <span class="small text-muted">(sistema CIPA)</span>' : ""}</td>
      <td>${escHtml(x.responsavel || "")}</td><td>${x.origem === "endo" ? (x.custo != null ? moeda(x.custo) : x.custoPendente ? '<span class="text-muted">A definir</span>' : "") : ""}</td><td>${badgeSit(x)}</td></tr>`
    )
    .join("");
  $("tabela-endo").querySelectorAll(".linha-endo").forEach((tr) => tr.addEventListener("click", () => abrirItem(tr.dataset.id, tr.dataset.o)));
}
function abrirItem(id, origem) {
  if (origem === "cipa") {
    const it = itensCipa.find((x) => x.id === id);
    if (it) location.href = it.link;
    return;
  }
  abrirFicha(id);
}

// ---------- ficha ----------
function campo(id, rotulo, valor, { longo = false, linhas = 3, tipo = "text", cheio = true, lista = "" } = {}) {
  const v = valor == null ? "" : String(valor);
  let corpo;
  if (!acesso.editor) corpo = `<div class="campo-leitura">${v ? escHtml(v) : '<span class="text-muted">-</span>'}</div>`;
  else if (longo) corpo = `<textarea id="${id}" rows="${linhas}">${escHtml(v)}</textarea>`;
  else corpo = `<input type="${tipo}" id="${id}" value="${escHtml(v)}" ${lista ? `list="${lista}"` : ""} />`;
  return `<div class="field ${cheio ? "field-full" : ""}"><label>${rotulo}</label>${corpo}</div>`;
}
function selecao(id, rotulo, opcoes, atual) {
  if (!acesso.editor) return `<div class="field"><label>${rotulo}</label><div class="campo-leitura">${escHtml(atual)}</div></div>`;
  return `<div class="field"><label>${rotulo}</label><select id="${id}">${opcoes.map((o) => `<option ${o === atual ? "selected" : ""}>${escHtml(o)}</option>`).join("")}</select></div>`;
}
const ler = (m, id) => { const el = m.querySelector("#" + id); return el ? el.value.trim() : ""; };

function proximoId(ano) {
  const n = acoes.map((a) => Number(String(a.id).split("-")[1]) || 0).reduce((x, y) => Math.max(x, y), 0);
  return `${ano}-${String(n + 1).padStart(3, "0")}`;
}

function abrirFicha(id, copiaDe) {
  const base = id ? acoes.find((x) => x.id === id) : copiaDe ? acoes.find((x) => x.id === copiaDe) : null;
  if (id && !base) return;
  const novo = !id;
  const ano = Number($("filtro-ano").value);
  const r = base
    ? { ...base, status: copiaDe ? "Planejado" : base.status, data: copiaDe ? "" : base.data }
    : { nome: "", categoria: "Campanha", data: "", status: "Planejado", responsavel: "RH / DP", custo: null, tema: "", descricao: "", link: "", fornecedor: "", obs: "", custoPendente: false };
  const modal = abrirModalHtml(
    copiaDe ? "Duplicar ação (confira a data)" : novo ? "Nova ação de endomarketing" : escHtml(r.nome),
    `<div class="form-grid">
      ${campo("e-nome", "Ação *", r.nome)}
      ${selecao("e-cat", "Tipo", CATEGORIAS, r.categoria)}
      ${campo("e-data", "Quando", r.data, { tipo: "date", cheio: false })}
      ${selecao("e-status", "Situação", STATUS, r.status)}
      <div class="field"><label>Quem executa</label>${acesso.editor ? `<input type="text" id="e-resp" value="${escHtml(r.responsavel)}" list="lista-exec" /><datalist id="lista-exec">${EXECUTORES.map((x) => `<option value="${escHtml(x)}">`).join("")}</datalist>` : `<div class="campo-leitura">${escHtml(r.responsavel)}</div>`}</div>
      ${campo("e-custo", "Custo previsto (R$)", r.custo, { tipo: "number", cheio: false })}
      ${acesso.editor ? `<div class="field"><label>&nbsp;</label><label class="small" style="display:flex;gap:6px;align-items:center;"><input type="checkbox" id="e-custo-def" ${r.custoPendente ? "checked" : ""} /> Custo a definir</label></div>` : ""}
      ${campo("e-tema", "Tema / frase de efeito", r.tema)}
      ${campo("e-desc", "Descrição (o que fazer)", r.descricao, { longo: true, linhas: 8 })}
      ${campo("e-forn", "Fornecedor", r.fornecedor, { cheio: false })}
      ${campo("e-link", "Link de compra / referência", r.link, { cheio: false })}
      ${campo("e-obs", "Observações", r.obs, { longo: true, linhas: 2 })}
    </div>
    ${r.cipa ? '<p class="small text-muted">Esta ação também aparece no sistema da CIPA.</p>' : ""}
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px;flex-wrap:wrap;">
      ${acesso.editor && !novo ? '<button class="btn btn-outline" id="e-dup">📄 Duplicar</button><button class="btn btn-outline" id="e-del" style="color:#b91c1c;">🗑️ Excluir</button>' : ""}
      ${acesso.editor ? '<button class="btn btn-primary" id="e-salvar">Salvar</button>' : ""}
    </div>`,
    720
  );
  if (!acesso.editor) return;
  const dup = modal.querySelector("#e-dup");
  if (dup) dup.onclick = () => { fecharModalHtml(); abrirFicha(null, id); };
  const del = modal.querySelector("#e-del");
  if (del)
    del.onclick = async () => {
      if (!confirmarExclusao(`Excluir "${r.nome}"?`)) return;
      const { error } = await supabaseClient.from("endo_acoes").delete().eq("id", id);
      if (error) return showToast("Não foi possível excluir: " + error.message, "error");
      showToast("Ação excluída.", "success");
      fecharModalHtml();
      await carregar();
    };
  modal.querySelector("#e-salvar").onclick = async () => {
    const nome = ler(modal, "e-nome");
    if (!nome) return showToast("Informe o nome da ação.", "error");
    const data = ler(modal, "e-data");
    const custoTxt = ler(modal, "e-custo");
    const st = ler(modal, "e-status");
    const anoGravar = data ? Number(data.slice(0, 4)) : ano;
    const dados = {
      ...(base ? base.raw : {}),
      ano: anoGravar,
      mes: data ? Number(data.slice(5, 7)) : 0,
      data: data || null,
      nome,
      categoria: ler(modal, "e-cat"),
      status: statusGravar(st),
      responsavel: ler(modal, "e-resp"),
      tema: ler(modal, "e-tema") || null,
      descricao: ler(modal, "e-desc") || null,
      fornecedor: ler(modal, "e-forn") || null,
      link: ler(modal, "e-link") || null,
      observacoes: ler(modal, "e-obs") || null,
      custoPrevisto: custoTxt === "" ? null : Number(custoTxt),
      custoPendente: modal.querySelector("#e-custo-def").checked,
      cipa: ler(modal, "e-cat") === "CIPA" || (base ? !!base.cipa : false),
    };
    Object.keys(dados).forEach((k) => dados[k] === null && delete dados[k]);
    const linha = { ano: anoGravar, dados, atualizado_em: new Date().toISOString() };
    const q = novo
      ? supabaseClient.from("endo_acoes").insert({ id: proximoId(anoGravar), ...linha })
      : supabaseClient.from("endo_acoes").update(linha).eq("id", id);
    const { error } = await q;
    if (error) return showToast("Não foi possível salvar: " + error.message, "error");
    showToast("Ação salva.", "success");
    fecharModalHtml();
    if (anoGravar !== ano && [...$("filtro-ano").options].some((o) => Number(o.value) === anoGravar)) $("filtro-ano").value = String(anoGravar);
    await carregar();
  };
}
