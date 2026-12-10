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
    dataReal: d.dataRealizada || "",
    mes: d.mes || (d.data ? Number(d.data.slice(5, 7)) : 0),
    status: statusNorm(d.status),
    responsavel: d.responsavel || "",
    custo: d.custoPrevisto == null || d.custoPrevisto === "" ? null : Number(d.custoPrevisto),
    custoReal: d.custoReal == null || d.custoReal === "" ? null : Number(d.custoReal),
    custoPendente: !!d.custoPendente,
    temaDefinir: !!d.temaDefinir,
    tema: d.tema || "",
    descricao: d.descricao || "",
    significado: d.significado || "",
    link: d.link || "",
    fornecedor: d.fornecedor || "",
    obs: d.observacoes || "",
    cipa: !!d.cipa,
    raw: d,
  };
}

// ---------- aviso periódico de segurança e cópia dos dados ----------
const AVISO_DIAS = 30;
const AVISO_CHAVE = "endo_aviso_seguranca";
function avisoDevido() {
  try {
    const t = Number(localStorage.getItem(AVISO_CHAVE) || 0);
    return !t || Date.now() - t > AVISO_DIAS * 86400000;
  } catch (e) { return true; }
}
function baixarCopiaDados() {
  supabaseClient.from("endo_acoes").select("*").order("id").then(({ data, error }) => {
    if (error) return showToast("Não foi possível gerar a cópia: " + error.message, "error");
    const linhas = (data || []).map((r) => ({ id: r.id, ...(r.dados || {}) }));
    const cols = [...new Set(linhas.flatMap((l) => Object.keys(l)))];
    const cel = (v) => { const t = v == null ? "" : String(v).replace(/"/g, '""'); return /[";\n,]/.test(t) ? `"${t}"` : t; };
    const csv = "\ufeff" + [cols.join(";")].concat(linhas.map((l) => cols.map((c) => cel(l[c])).join(";"))).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `endomarketing-copia-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    showToast("Cópia gerada. Guarde o arquivo em local seguro.", "success");
  });
}
function mostrarAvisoSeguranca() {
  const box = $("aviso-seguranca");
  if (!box || !avisoDevido()) return;
  box.innerHTML = `<b>Aviso de segurança.</b> Como o acesso é aberto, qualquer pessoa com o link consegue alterar e excluir ações, e o plano gratuito do Supabase não faz backup automático. Guarde o link só entre o RH e, de vez em quando, baixe uma cópia dos dados.
    <div class="acoes"><button class="btn btn-outline" id="aviso-copia">⬇️ Baixar cópia dos dados</button><button class="btn btn-primary" id="aviso-ok">Entendi (avisar de novo em ${AVISO_DIAS} dias)</button></div>`;
  box.style.display = "";
  $("aviso-copia").onclick = baixarCopiaDados;
  $("aviso-ok").onclick = () => { try { localStorage.setItem(AVISO_CHAVE, String(Date.now())); } catch (e) {} box.style.display = "none"; };
}

// ---------- carga ----------
document.addEventListener("DOMContentLoaded", async () => {
  mostrarAvisoConfiguracao();
  if (!(await telaPronta())) return;
  mostrarAvisoSeguranca();
  document.querySelectorAll(".tab-btn[data-tab]").forEach((b) =>
    b.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn[data-tab]").forEach((x) => x.classList.remove("active"));
      b.classList.add("active");
      abaAtual = b.dataset.tab;
      $("tab-calendario").style.display = abaAtual === "calendario" ? "block" : "none";
      $("tab-custo").style.display = abaAtual === "custo" ? "block" : "none";
    })
  );
  ["filtro-ano", "filtro-status", "filtro-mes", "filtro-resp", "chk-cipa"].forEach((id) => $(id).addEventListener("change", () => { if (id === "filtro-ano") carregar(); else render(); }));
  $("busca").addEventListener("input", render);
  if (acesso.editor) {
    $("btn-novo").style.display = "";
    $("btn-novo").addEventListener("click", () => abrirFicha(null));
  }
  await carregar(true);
  // Atualização automática: a cada 2 minutos (e ao voltar para a aba), sem mexer em ficha aberta
  let ultimaCarga = Date.now();
  const atualizarSozinho = async () => {
    if (document.hidden || document.getElementById("modal-cipa")) return;
    try { await carregar(false); ultimaCarga = Date.now(); } catch (e) {}
  };
  setInterval(atualizarSozinho, 120000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now() - ultimaCarga > 30000) atualizarSozinho(); });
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
    supabaseClient.rpc("endo_dqs", { p_ano: ano }),
    supabaseClient.rpc("endo_sipat"),
  ]);
  [ea, dq, sp].forEach((r) => r.error && console.error(r.error));
  // SIPAT chega como lista plana: agrupa por SIPAT
  const sipats = {};
  (sp.data || []).forEach((r) => {
    const g = (sipats[r.sipat_id] = sipats[r.sipat_id] || { id: r.sipat_id, ano: r.ano, tema: r.tema, atividades: [] });
    g.atividades.push({ id: r.atividade_id, data: r.data, titulo: r.titulo, responsavel: r.responsavel, status: r.status });
  });
  sp.data = Object.values(sipats);
  // Os DQS sem tema (cadastrados aqui) não entram; os DQS de tema vêm do sistema da CIPA, logo abaixo
  acoes = (ea.data || []).map(deAcao).filter((x) => !/^di[áa]logo de seguran/i.test(x.nome) && !/^dqs\b/i.test(x.nome));
  itensCipa = [];
  // Obrigatória por tema: toda ação que leva o título de um tema obrigatório (DQS da CIPA) também é identificada como obrigatória
  const norm = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
  const temasObrig = (dq.data || [])
    .filter((d) => (d.classificacao ? d.classificacao === "Obrigatória" : classifPorTexto((d.acao || "") + " " + (d.significado || "")) === "Obrigatória"))
    .map((d) => ({ t: norm(d.acao), b: d.base_legal || "" }))
    .filter((x) => x.t);
  acoes.forEach((a) => {
    const tema = norm(String(a.nome).split(" — ")[0]);
    if (!tema) return;
    const m = temasObrig.find((x) => x.t === tema || tema.startsWith(x.t) || x.t.startsWith(tema));
    if (m) { a.obrig = "Obrigatória"; a.baseLegal = m.b; }
  });
  // Significado do tema: vem do DQS da CIPA na mesma data, quando a ação ainda não tem o seu
  acoes.forEach((a) => {
    if (a.categoria !== "Campanha") return;
    const q = (dq.data || []).find((d) => d.data_prevista === a.data && d.significado);
    if (q) { a.significado = q.significado; a.significadoDqs = true; }
  });
  // DQS de tema: só os que caem no dia de uma campanha de endomarketing (vêm do sistema da CIPA, sempre atualizados)
  const diasCampanha = new Set(acoes.filter((a) => a.categoria === "Campanha").map((a) => a.data));
  const titulo = (t) => String(t || "").toLowerCase().replace(/(^|\s)([a-zà-ú])/g, (m, a, b) => a + (["e", "de", "do", "da"].includes(m.trim()) ? b : b.toUpperCase()));
  (dq.data || []).forEach((d) => {
    if (!d.data_prevista || !diasCampanha.has(d.data_prevista)) return;
    itensCipa.push({
      origem: "cipa", id: "dqs-" + d.id, nome: `${titulo(d.acao)} — Diálogo de Segurança`, categoria: "CIPA", data: d.data_prevista, mes: Number(d.data_prevista.slice(5, 7)),
      status: statusNorm(d.status), responsavel: "CIPA", custo: null, custoReal: null, tema: "", baseLegal: d.base_legal || "", obrig: (d.classificacao ? d.classificacao === "Obrigatória" : classifPorTexto((d.acao || "") + " " + (d.significado || "")) === "Obrigatória") ? "Obrigatória" : "Não obrigatória", descricao: "", link: "dqs.html?dqs=" + d.id, jaNoEndo: false,
    });
  });
  (sp.data || []).forEach((s) =>
    (s.atividades || []).forEach((a) => {
      if (!a.data || Number(a.data.slice(0, 4)) !== ano) return;
      itensCipa.push({
        origem: "cipa", id: "sipat-" + a.id, nome: `SIPAT · ${a.titulo}`, categoria: "CIPA", data: a.data, mes: Number(a.data.slice(5, 7)),
        status: statusNorm(a.status), responsavel: a.responsavel || "CIPA", custo: null, custoReal: null, obrig: "Obrigatória", baseLegal: 'NR-5, item 5.3.1, alínea "i" (SIPAT)', tema: s.tema || "", descricao: "", link: "sipat.html",
        jaNoEndo: acoes.some((x) => x.data === a.data && /sipat/i.test(x.nome)),
      });
    })
  );
  // Selo por tema: "2 de 7 realizadas" na primeira linha de cada tema (conta ações do RH + o DQS do tema; cancelada não conta)
  const nt = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();
  const dqsTemasNorm = (dq.data || []).map((d) => nt(d.acao)).filter(Boolean);
  const chave = (nome) => {
    const t = nt(String(nome).split(" — ")[0]);
    return dqsTemasNorm.find((q) => t === q || t.startsWith(q) || q.startsWith(t)) || t;
  };
  const grupos = {};
  [...acoes, ...itensCipa.filter((x) => x.id.startsWith("dqs-"))].forEach((x) => {
    x.selo = "";
    if (x.status === "Cancelado" || !String(x.nome).includes(" — ")) return;
    (grupos[chave(x.nome)] = grupos[chave(x.nome)] || []).push(x);
  });
  Object.values(grupos).forEach((g) => {
    g.sort((a, b) => (a.data || "9999").localeCompare(b.data || "9999") || (a.origem === "cipa" ? 0 : 1) - (b.origem === "cipa" ? 0 : 1) || a.nome.localeCompare(b.nome));
    if (g.length > 1) g[0].selo = `${g.filter((x) => x.status === "Realizado").length} de ${g.length} realizadas`;
  });
  const resp = [...new Set([...acoes, ...itensCipa].map((x) => x.responsavel).filter(Boolean))].sort();
  const sel = $("filtro-resp"), atual = sel.value || "todos";
  sel.innerHTML = '<option value="todos">Todos</option>' + resp.map((r) => `<option ${r === atual ? "selected" : ""}>${escHtml(r)}</option>`).join("");
  render();
}

// ---------- filtros ----------
function listaFiltrada(ignorarCard) {
  let l = [...acoes];
  if ($("chk-cipa").checked) l = l.concat(itensCipa.filter((x) => !x.jaNoEndo));
  const st = $("filtro-status").value, mes = $("filtro-mes").value, rp = $("filtro-resp").value, q = $("busca").value.trim().toLowerCase();
  if (st !== "todas") l = l.filter((x) => statusExibido(x) === st);
  if (mes !== "todos") l = l.filter((x) => String(x.mes) === String(Number(mes)));
  if (rp !== "todos") l = l.filter((x) => x.responsavel === rp);
  if (q) l = l.filter((x) => [x.nome, x.tema, x.descricao, x.responsavel, x.fornecedor].join(" ").toLowerCase().includes(q));
  if (!ignorarCard && filtroCard === "semcusto") l = l.filter((x) => x.origem === "endo" && x.custo == null && x.custoPendente);
  if (!ignorarCard && filtroCard === "obrig") l = l.filter((x) => x.obrig === "Obrigatória");
  if (!ignorarCard && filtroCard === "semdata") l = l.filter((x) => !x.data);
  return l.sort((a, b) => (a.data || "9999").localeCompare(b.data || "9999") || (a.origem === "cipa" ? 0 : 1) - (b.origem === "cipa" ? 0 : 1) || a.nome.localeCompare(b.nome));
}

function render() {
  const todos = acoes.concat($("chk-cipa").checked ? itensCipa.filter((x) => !x.jaNoEndo) : []);
  const cont = (s) => todos.filter((x) => statusExibido(x) === s).length;
  const st = $("filtro-status").value;
  const obrig = itensCipa.filter((x) => x.obrig === "Obrigatória" && x.status !== "Cancelado");
  const ativas = acoes.filter((x) => x.status !== "Cancelado");
  const custoPrev = ativas.reduce((s, x) => s + (x.custo || 0), 0);
  const custoReal = ativas.reduce((s, x) => s + (x.custoReal || 0), 0);
  const semCusto = acoes.filter((x) => x.custo == null && x.custoPendente).length;
  const k = (cls, id, v, rot, on) => `<div class="indicator-card ${cls} clicavel kpi ${on ? "aberto" : ""}" data-f="${id}"><div class="value">${v}</div><div class="label">${rot}</div></div>`;
  $("resumo-endo").innerHTML =
    k("total", "todas", todos.length, "Ações no ano", st === "todas" && !filtroCard) +
    k("andamento", "Planejado", cont("Planejado"), "Planejadas", st === "Planejado") +
    k("obrig", "obrig", `${obrig.length}<div class="small" style="font-size:.72rem;font-weight:600;color:#6b7280;margin-top:4px;">${obrig.filter((x) => statusExibido(x) === "Realizado").length} realizada(s) · ${obrig.filter((x) => statusExibido(x) === "Pendente").length} pendente(s)</div>`, "Obrigatórias por lei", filtroCard === "obrig") +
    k("concluida", "Realizado", cont("Realizado"), "Realizadas", st === "Realizado") +
    k("atrasada", "Pendente", cont("Pendente"), "Pendentes", st === "Pendente") +
    k("total", "custo", moeda(custoReal), "Custo real", false);
  $("resumo-endo").querySelectorAll(".kpi").forEach((c) =>
    c.addEventListener("click", () => {
      const f = c.dataset.f;
      if (f === "custo") { const b = document.querySelector('.tab-btn[data-tab="custo"]'); if (b) b.click(); return; }
      if (f === "obrig") { filtroCard = filtroCard === "obrig" ? "" : "obrig"; $("chk-cipa").checked = true; $("filtro-status").value = "todas"; }
      else if (f === "semcusto") { filtroCard = filtroCard === "semcusto" ? "" : "semcusto"; $("filtro-status").value = "todas"; }
      else { filtroCard = ""; $("filtro-status").value = $("filtro-status").value === f ? "todas" : f; }
      render();
    })
  );
  const selMes = $("filtro-mes"), mesAtual = selMes.value || "todos";
  const meses = [...new Set(todos.map((x) => x.mes).filter(Boolean))].sort((a, b) => a - b);
  selMes.innerHTML = '<option value="todos">Todos os meses</option>' + meses.map((m) => { const v = String(m).padStart(2, "0"); return `<option value="${v}" ${v === mesAtual ? "selected" : ""}>${NOMES_MES[m - 1]}</option>`; }).join("");
  renderCronograma();
  renderCusto();
}

const diaMes = (iso) => (iso ? iso.slice(8, 10) + "/" + iso.slice(5, 7) : "sem data");
function chipItem(it) {
  const sub = [it.responsavel, it.origem === "cipa" ? "do sistema CIPA" : ""].filter(Boolean).join(" · ");
  const cs = it.origem === "endo" && (it.custoReal != null || it.custo) ? `<span class="sub">${it.custoReal != null ? `<b class="real" style="font-size:.8rem;">Real ${moeda(it.custoReal)}</b> · ` : ""}Previsto ${it.custo ? moeda(it.custo) : "—"}</span>` : "";
  return `<div class="cal-item cat-${it.categoria}" data-id="${escHtml(it.id)}" data-o="${it.origem}">
    <span class="dia">${diaMes(it.data).slice(0, 5)}</span>
    <span class="nome ${it.temaDefinir ? "tema-definir" : ""}">${escHtml(it.nome)}<span class="sub">${escHtml(sub)}</span>${cs}</span>${badgeSit(it)}</div>`;
}
const SIGLA_MES = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
const SITU_CLASSE = { Planejado: "prevista", Realizado: "realizada", Pendente: "atrasada", Cancelado: "cancelada" };
function tipoRotulo(x) {
  if (x.categoria === "Campanha") return "📣 Campanha";
  if (x.categoria === "Evento") return "🎉 Evento / data comemorativa";
  if (x.categoria === "Holerite") return "🧾 Frase no holerite";
  return "🦺 SIPAT";
}
// Mesmo layout do Cronograma geral da CIPA: mês à esquerda, uma linha por ação
function renderCronograma() {
  const l = listaFiltrada();
  const tab = $("crono-tabela");
  if (!l.length) { tab.innerHTML = '<div class="empty-state">Nenhuma ação com esses filtros.</div>'; return; }
  const porMes = {};
  l.forEach((x) => (porMes[x.mes || 0] = porMes[x.mes || 0] || []).push(x));
  const linhas = Object.keys(porMes).map(Number).sort((a, b) => (a || 99) - (b || 99)).map((m) =>
    porMes[m].map((x, k) => {
      const sub = [x.tema, x.origem === "cipa" ? "do sistema CIPA" : ""].filter(Boolean).join(" · ");
      const obrig = x.obrig ? ` <span class="${x.obrig === "Obrigatória" ? "obrig-s" : "obrig-n"}">${x.obrig}</span>` : "";
      const bl = x.obrig === "Obrigatória" ? (x.baseLegal || (typeof BASE_LEGAL_PADRAO !== "undefined" ? BASE_LEGAL_PADRAO : "")) : "";
      const legal = bl ? `<div class="crono-legal">⚖️ ${typeof baseLegalHtml === "function" ? baseLegalHtml(bl) : escHtml(bl)}</div>` : "";
      const s = statusExibido(x);
      return `<tr class="crono-linha${k === 0 ? " crono-1a" : ""}" data-id="${escHtml(x.id)}" data-o="${x.origem}" title="Abrir">
        ${k === 0 ? `<td class="crono-mes" rowspan="${porMes[m].length}">${m ? SIGLA_MES[m - 1] : "—"}</td>` : ""}
        <td class="crono-dr">${x.data ? formatarDataBR(x.data).slice(0, 5) : '<span class="text-muted">-</span>'}</td>
        <td class="${x.temaDefinir ? "tema-definir" : ""}"><b>${escHtml(x.nome)}</b>${x.selo ? `<span class="selo-tema" title="Ações planejadas deste tema">${x.selo}</span>` : ""}${sub ? ` <span class="crono-def">· ${escHtml(sub)}</span>` : ""}${obrig}${legal}</td>
        <td>${escHtml(x.responsavel || "")}</td>
        <td class="crono-st"><span class="st-b st-b-${SITU_CLASSE[s]}">${s}</span></td>
        ${acesso.editor ? `<td class="crono-dr" style="white-space:nowrap;">${x.origem === "endo" ? `<button class="btn-ic" data-a="dup" title="Duplicar">📄</button> <button class="btn-ic" data-a="del" title="Excluir" style="color:#b91c1c;">🗑️</button>` : ""}</td>` : ""}</tr>`;
    }).join("")).join("");
  tab.innerHTML = `<div class="table-wrap"><table class="crono-final"><thead><tr><th style="width:70px;">Mês</th><th style="width:70px;">Data</th><th>Ação</th><th style="width:110px;">Quem executa</th><th style="width:110px;">Status</th>${acesso.editor ? '<th style="width:80px;">Ações</th>' : ""}</tr></thead><tbody>${linhas}</tbody></table></div>`;
  tab.querySelectorAll("tr.crono-linha").forEach((tr) => tr.addEventListener("click", (ev) => {
    const b = ev.target.closest("button[data-a]");
    if (b) { ev.stopPropagation(); return b.dataset.a === "dup" ? abrirFicha(null, tr.dataset.id) : excluirAcao(tr.dataset.id); }
    abrirItem(tr.dataset.id, tr.dataset.o);
  }));
}
function abrirItem(id, origem) {
  if (origem === "cipa") {
    const it = itensCipa.find((x) => x.id === id);
    if (it) location.href = it.link;
    return;
  }
  abrirFicha(id);
}

// ---------- custo ----------
const difHtml = (real, prev) => {
  if (!real && !prev) return '<span class="text-muted">-</span>';
  const d = real - prev;
  return `<span style="color:${d > 0 ? "#b91c1c" : "#15803d"};font-weight:700;">${d > 0 ? "+" : ""}${moeda(d)}</span>`;
};
function renderCusto() {
  const l = listaFiltrada(true).filter((x) => x.origem === "endo" && x.status !== "Cancelado");
  const soma = (arr, f) => arr.reduce((s, x) => s + (f(x) || 0), 0);
  const real = soma(l, (x) => x.custoReal), prev = soma(l, (x) => x.custo);
  $("resumo-custo").innerHTML = "";
  const realizadas = (arr) => arr.filter((x) => x.status === "Realizado");
  const sobraDe = (arr) => soma(realizadas(arr), (x) => x.custo) - soma(realizadas(arr), (x) => x.custoReal);
  const sobraHtml = (v) => (v === 0 ? '<span class="text-muted">-</span>' : `<span style="color:${v < 0 ? "#b91c1c" : "#15803d"};font-weight:700;">${v > 0 ? "+" : ""}${moeda(v)}</span>`);
  const meses = NOMES_MES.map((n, i) => ({ n, m: i + 1, arr: l.filter((x) => x.mes === i + 1) })).filter((m) => m.arr.length);
  if (l.some((x) => !x.mes)) meses.push({ n: "Sem data", m: 0, arr: l.filter((x) => !x.mes) });
  $("tabela-custo-mes").innerHTML = meses.map((m) => {
    const aberto = mesCustoAberto === m.m;
    const cab = `<tr class="custo-mes" data-m="${m.m}" style="cursor:pointer;"><td><b>${aberto ? "▾" : "▸"} ${m.n}</b></td><td class="num"><span class="real">${moeda(soma(m.arr, (x) => x.custoReal))}</span></td><td class="num"><span class="prev">${moeda(soma(m.arr, (x) => x.custo))}</span></td><td class="num">${sobraHtml(sobraDe(m.arr))}</td><td class="num">${m.arr.length}</td></tr>`;
    const det = aberto ? m.arr.map((x) => `<tr class="custo-acao" data-id="${escHtml(x.id)}" style="cursor:pointer;background:#f9fafb;"><td style="padding-left:28px;">${escHtml(x.nome)} <span class="crono-def">· ${statusExibido(x)}</span></td><td class="num">${x.custoReal != null ? moeda(x.custoReal) : "-"}</td><td class="num">${x.custo != null ? moeda(x.custo) : x.custoPendente ? "A definir" : "-"}</td><td class="num">${x.status === "Realizado" ? sobraHtml((x.custo || 0) - (x.custoReal || 0)) : ""}</td><td></td></tr>`).join("") : "";
    return cab + det;
  }).join("") + `<tr style="border-top:3px solid #374151;"><td><b>Total</b></td><td class="num"><b class="real">${moeda(real)}</b></td><td class="num"><b class="prev">${moeda(prev)}</b></td><td class="num">${sobraHtml(sobraDe(l))}</td><td class="num"><b>${l.length}</b></td></tr>`;
  const tb = $("tabela-custo-mes");
  tb.querySelectorAll("tr.custo-mes").forEach((tr) => tr.addEventListener("click", () => { const m = Number(tr.dataset.m); mesCustoAberto = mesCustoAberto === m ? null : m; renderCusto(); }));
  tb.querySelectorAll("tr.custo-acao").forEach((tr) => tr.addEventListener("click", () => abrirFicha(tr.dataset.id)));
}
let mesCustoAberto = null;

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

async function excluirAcao(id) {
  const r = acoes.find((x) => x.id === id);
  if (!r || !confirmarExclusao(`Excluir "${r.nome}"?`)) return;
  const { error } = await supabaseClient.from("endo_acoes").delete().eq("id", id);
  if (error) return showToast("Não foi possível excluir: " + error.message, "error");
  showToast("Ação excluída.", "success");
  await carregar();
}

function abrirFicha(id, copiaDe) {
  const base = id ? acoes.find((x) => x.id === id) : copiaDe ? acoes.find((x) => x.id === copiaDe) : null;
  if (id && !base) return;
  const novo = !id;
  const ano = Number($("filtro-ano").value);
  const r = base
    ? { ...base, status: copiaDe ? "Planejado" : base.status, data: copiaDe ? "" : base.data, dataReal: copiaDe ? "" : base.dataReal, custoReal: copiaDe ? null : base.custoReal }
    : { nome: "", categoria: "Campanha", data: "", status: "Planejado", responsavel: "RH / DP", custo: null, tema: "", descricao: "", link: "", fornecedor: "", obs: "", custoPendente: false };
  const modal = abrirModalHtml(
    copiaDe ? "Duplicar ação (confira a data)" : novo ? "Nova ação de endomarketing" : escHtml(r.nome),
    `<div class="form-grid">
      ${campo("e-nome", "Ação *", r.nome, { longo: true, linhas: 2, cheio: false })}
      ${r.significadoDqs ? `<div class="field"><label>Significado <span class="small text-muted">(do DQS da CIPA, só leitura)</span></label><div class="campo-leitura">${escHtml(r.significado)}</div></div>` : campo("e-sig", "Significado", r.significado, { longo: true, linhas: 2, cheio: false })}
      ${campo("e-data", "Data planejada", r.data, { tipo: "date", cheio: false })}
      ${campo("e-data-real", "Data realizada", r.dataReal, { tipo: "date", cheio: false })}
      ${selecao("e-status", "Situação", STATUS, r.status)}
      <div class="field"><label>Quem executa</label>${acesso.editor ? `<input type="text" id="e-resp" value="${escHtml(r.responsavel)}" list="lista-exec" /><datalist id="lista-exec">${EXECUTORES.map((x) => `<option value="${escHtml(x)}">`).join("")}</datalist>` : `<div class="campo-leitura">${escHtml(r.responsavel)}</div>`}</div>
      ${campo("e-custo", "Custo previsto (R$)", r.custo, { tipo: "number", cheio: false })}
      ${campo("e-custo-real", "Custo real (R$)", r.custoReal, { tipo: "number", cheio: false })}
      ${acesso.editor ? `<div class="field"><label>&nbsp;</label><label class="small" style="display:flex;gap:6px;align-items:center;"><input type="checkbox" id="e-custo-def" ${r.custoPendente ? "checked" : ""} /> Custo a definir</label></div>` : ""}
      ${campo("e-tema", "Tema / frase de efeito", r.tema)}
      ${campo("e-desc", "Descrição (o que fazer)", r.descricao, { longo: true, linhas: 8 })}
      ${campo("e-forn", "Fornecedor", r.fornecedor, { cheio: false })}
      ${campo("e-link", "Link de compra / referência", r.link, { cheio: false })}
      ${campo("e-obs", "Observações", r.obs, { longo: true, linhas: 2 })}
    </div>
    ${r.cipa ? '<p class="small text-muted">Esta ação também aparece no sistema da CIPA.</p>' : ""}
    <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:14px;flex-wrap:wrap;">
      ${acesso.editor ? '<button class="btn btn-primary" id="e-salvar">Salvar</button>' : ""}
    </div>`,
    720
  );
  if (!acesso.editor) return;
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
      dataRealizada: ler(modal, "e-data-real") || null,
      nome,
      categoria: base ? base.categoria : "Campanha",
      status: statusGravar(st),
      responsavel: ler(modal, "e-resp"),
      tema: ler(modal, "e-tema") || null,
      descricao: ler(modal, "e-desc") || null,
      significado: r.significadoDqs ? (base && base.raw ? base.raw.significado || null : null) : ler(modal, "e-sig") || null,
      fornecedor: ler(modal, "e-forn") || null,
      link: ler(modal, "e-link") || null,
      observacoes: ler(modal, "e-obs") || null,
      custoPrevisto: custoTxt === "" ? null : Number(custoTxt),
      custoReal: ler(modal, "e-custo-real") === "" ? null : Number(ler(modal, "e-custo-real")),
      custoPendente: modal.querySelector("#e-custo-def").checked,
      cipa: base ? !!base.cipa : false,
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
