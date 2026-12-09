// =========================================================================
// CIPA BOXER - Calendário de reuniões mensais, DQS, eventos e campanhas
// =========================================================================

let filtroCardEv = "todas";
let gestaoCal = null;
let agendaMap = new Map(); // mes (YYYY-MM-01) -> linha de cipa_reunioes_agenda
let atasCal = [];
let presencasPorAta = new Map();
let eventosCal = [];
let filtroSituacaoMes = "todas";

const CATEGORIAS_EVENTO = ["Reunião Ordinária", "Reunião Extraordinária", "DQS", "Eleição da CIPA", "Campanha", "SIPAT", "Investigação de Acidentes", "Inspeção de EPI / Ergonomia"];
const classeCategoria = (c) => "cat-" + String(c).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-");
// valor gravado -> nome na tela
const ROTULO_SIT_EV = { Prevista: "Planejado", Realizada: "Realizado", Pendente: "Pendente", Cancelada: "Cancelado" };

document.addEventListener("DOMContentLoaded", async () => {
  if (!(await telaPronta())) return;
  setupTabs();
  ["filtro-categoria", "filtro-periodo", "filtro-ev-mes", "filtro-ev-situ"].forEach((id) => document.getElementById(id).addEventListener("change", renderEventos));
  document.getElementById("busca-evento").addEventListener("input", renderEventos);
  document.getElementById("btn-novo-evento").addEventListener("click", () => abrirFormEvento(null));
  document.getElementById("btn-gerar-dqs").addEventListener("click", abrirGerarDqs);

  const sel = await montarSeletorGestao(document.getElementById("seletor-gestao"), async (g) => {
    gestaoCal = g;
    await carregarDados();
  });
  gestaoCal = sel.atual;
  await carregarDados();
  const qs = new URLSearchParams(location.search);
  if (qs.get("aba")) {
    const bt = document.querySelector('.tab-btn[data-tab="' + qs.get("aba") + '"]');
    if (bt) bt.click();
  }
  if (qs.get("ev")) {
    document.querySelector('.tab-btn[data-tab="eventos"]').click();
    if (eventosCal.some((x) => x.id === qs.get("ev"))) abrirFormEvento(qs.get("ev"));
  }
});

function setupTabs() {
  const buttons = document.querySelectorAll(".tab-btn[data-tab]");
  buttons.forEach((btn) => {
    btn.addEventListener("click", () => {
      buttons.forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      document.querySelectorAll(".tab-content").forEach((sec) => (sec.style.display = "none"));
      document.getElementById("tab-" + btn.dataset.tab).style.display = "block";
    });
  });
}

// ---------------- Carregamento ----------------
async function carregarDados() {
  const g = gestaoCal;
  agendaMap = new Map();
  atasCal = [];
  presencasPorAta = new Map();
  if (g) {
    const [ag, atas] = await Promise.all([
      supabaseClient.from("cipa_reunioes_agenda").select("*").eq("gestao_id", g.id),
      supabaseClient.from("cipa_atas").select("id,tipo,data_reuniao,hora,local,arquivo_assinado_url,gestao_id").gte("data_reuniao", g.inicio).lte("data_reuniao", g.fim).order("data_reuniao"),
    ]);
    if (ag.error) console.error(ag.error);
    if (atas.error) console.error(atas.error);
    (ag.data || []).forEach((r) => agendaMap.set(String(r.mes).slice(0, 10), r));
    atasCal = atas.data || [];
    if (atasCal.length) {
      const { data: pres, error } = await supabaseClient
        .from("cipa_ata_presencas")
        .select("ata_id,presente,justificativa,membro:cipa_membros(nome)")
        .in("ata_id", atasCal.map((a) => a.id));
      if (error) console.error(error);
      (pres || []).forEach((p) => {
        if (!presencasPorAta.has(p.ata_id)) presencasPorAta.set(p.ata_id, []);
        presencasPorAta.get(p.ata_id).push(p);
      });
    }
  }
  const { data: ev, error: errEv } = await supabaseClient.from("cipa_eventos").select("*").order("data_inicio");
  if (errEv) console.error(errEv);
  eventosCal = ev || [];
  if (typeof carregarExtrasCronograma === "function") await carregarExtrasCronograma(g);
  renderReunioes();
  renderEventos();
  if (typeof renderCronograma === "function") renderCronograma();
  if (typeof renderInvestimento === "function") renderInvestimento();
}

// ---------------- Reuniões mensais ----------------
function montarMeses() {
  const g = gestaoCal;
  if (!g) return [];
  const hoje = hojeISOLocal();
  return mesesDaGestao(g).map((mes) => {
    const ag = agendaMap.get(mes) || null;
    const padrao = dataPadraoReuniao(g, mes);
    const data = (ag && ag.data) || padrao;
    const ordinarias = atasCal.filter((a) => a.tipo === "Ordinária" && a.data_reuniao.slice(0, 7) === mes.slice(0, 7));
    const extras = atasCal.filter((a) => a.tipo === "Extraordinária" && a.data_reuniao.slice(0, 7) === mes.slice(0, 7));
    const ata = ordinarias[0] || null;
    const foraDoMandato = !ag && !ata && (padrao < g.inicio || padrao > g.fim);
    let situ;
    if (ag && (ag.situacao === "Cancelada" || ag.situacao === "Não necessária")) situ = "cinza";
    else if (ata || (ag && ag.situacao === "Realizada")) situ = "realizada";
    else if (data < hoje) situ = "atrasada";
    else situ = "prevista";
    if (foraDoMandato) situ = "cinza";
    return { mes, ag, padrao, data, ata, extras, situ, foraDoMandato, hora: (ag && ag.hora) || g.reuniao_hora || "", local: (ag && ag.local) || g.reuniao_local || "" };
  });
}

function resumoPresenca(ata) {
  const lista = presencasPorAta.get(ata.id) || [];
  return { presentes: lista.filter((p) => p.presente), ausentes: lista.filter((p) => !p.presente), total: lista.length };
}

function renderReunioes() {
  const g = gestaoCal;
  const box = document.getElementById("meses");
  const resumo = document.getElementById("resumo-ano");
  if (!g) {
    resumo.innerHTML = "";
    box.innerHTML = '<div class="panel empty-state">Cadastre uma gestão em Membros → Gestões para ver o calendário de reuniões.</div>';
    document.getElementById("regra-reuniao").textContent = "";
    return;
  }
  const ordem = g.reuniao_ordem === 5 ? "última" : `${g.reuniao_ordem}ª`;
  document.getElementById("regra-reuniao").innerHTML = `Regra da gestão: reunião ordinária na <b>${ordem} ${escHtml(DIAS_SEMANA[g.reuniao_dia_semana])}</b> do mês${g.reuniao_hora ? " às <b>" + escHtml(g.reuniao_hora) + "</b>" : ""}${g.reuniao_local ? " · " + escHtml(g.reuniao_local) : ""}. Use ✏️ para remarcar. A situação <b>Realizada</b> é marcada sozinha quando a ATA é registrada no sistema; se a reunião aconteceu sem ATA, marque manualmente. Clique nos números de presentes e ausentes para ver os nomes.`;

  const meses = montarMeses();
  const validos = meses.filter((m) => m.situ !== "cinza");
  const realizadas = meses.filter((m) => m.situ === "realizada");
  const atrasadas = meses.filter((m) => m.situ === "atrasada");
  let pres = 0, tot = 0;
  meses.forEach((m) => {
    if (m.ata) {
      const r = resumoPresenca(m.ata);
      pres += r.presentes.length;
      tot += r.total;
    }
  });
  resumo.innerHTML = `
    <div class="indicator-card total clicavel kpi ${filtroSituacaoMes === "todas" ? "aberto" : ""}" data-sit="todas"><div class="value">${validos.length}</div><div class="label">Reuniões previstas</div></div>
    <div class="indicator-card concluida clicavel kpi ${filtroSituacaoMes === "realizada" ? "aberto" : ""}" data-sit="realizada"><div class="value">${realizadas.length}<span class="de"> de ${validos.length}</span></div><div class="label">Realizadas</div></div>
    <div class="indicator-card pend clicavel kpi ${filtroSituacaoMes === "atrasada" ? "aberto" : ""}" data-sit="atrasada"><div class="value">${atrasadas.length}</div><div class="label">Pendentes (sem ATA)</div></div>
    <div class="indicator-card andamento"><div class="value">${tot ? Math.round((pres / tot) * 100) + "%" : "-"}</div><div class="label">Presença média</div></div>`;
  resumo.querySelectorAll(".kpi").forEach((k) =>
    k.addEventListener("click", () => {
      filtroSituacaoMes = filtroSituacaoMes === k.dataset.sit ? "todas" : k.dataset.sit;
      renderReunioes();
    })
  );

  const mostrar = filtroSituacaoMes === "todas" ? meses : meses.filter((m) => m.situ === filtroSituacaoMes);
  const mesAtual = hojeISOLocal().slice(0, 7);
  box.innerHTML = mostrar.length ? tabelaReunioes(mostrar, mesAtual) : '<div class="panel empty-state">Nenhuma reunião nesta situação.</div>';
  box.querySelectorAll(".num-pres").forEach((b) => b.addEventListener("click", () => abrirNomes(b)));
  box.querySelectorAll(".btn-editar-ag").forEach((b) => b.addEventListener("click", () => abrirFormAgenda(b.dataset.mes)));
}

function tabelaReunioes(lista, mesAtual) {
  const SIGLAS = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
  const NCOL = 11;
  // células de presentes e ausentes (os números abrem a lista de nomes numa linha logo abaixo)
  const celulasPres = (ata) => {
    if (!ata) return '<td class="c">—</td><td class="c">—</td>';
    const r = resumoPresenca(ata), alvo = `pl-${ata.id}`;
    return `<td class="c"><button class="num-pres ok" data-ata="${ata.id}" data-modo="presentes" data-alvo="${alvo}"><b>${r.presentes.length}</b> ▾</button></td>
      <td class="c"><button class="num-pres ${r.ausentes.length ? "falta" : ""}" data-ata="${ata.id}" data-modo="ausentes" data-alvo="${alvo}"><b>${r.ausentes.length}</b> ▾</button></td>`;
  };
  const celulaAta = (ata) => (!ata ? '<td class="c">—</td>' : ata.arquivo_assinado_url ? `<td class="c"><a class="st-b st-b-realizada" href="${escHtml(ata.arquivo_assinado_url)}" target="_blank" rel="noopener">Assinada</a></td>` : '<td class="c"><span class="st-b st-b-atrasada">Aguardando</span></td>');
  const linhaNomes = (ata) => (ata ? `<tr class="tr-nomes" style="display:none;"><td colspan="${NCOL}"><div class="pres-lista" id="pl-${ata.id}" style="display:none;"></div></td></tr>` : "");
  const linhas = lista
    .map((m) => {
      const d = dataDeISO(m.mes);
      const chave = m.situ === "cinza" ? "cancelada" : m.situ;
      const rot = m.situ === "cinza" ? (m.foraDoMandato ? "Fora do mandato" : /cancel/i.test(m.ag && m.ag.situacao) ? "Cancelado" : (m.ag && m.ag.situacao) || "Cancelado") : { prevista: "Planejado", realizada: "Realizado", atrasada: "Pendente" }[m.situ];
      const quando = m.foraDoMandato ? `${formatarDataBR(m.padrao)} (fora da gestão)` : `${formatarDataBR(m.data)} · ${DIAS_SEMANA[dataDeISO(m.data).getDay()]}${m.hora ? " às " + escHtml(m.hora) : ""}`;
      const remarcada = m.ag && m.ag.data && m.ag.data !== m.padrao ? ' <span class="tag-remarcada">remarcada</span>' : "";
      const botoes = [];
      if (m.ata) botoes.push(`<a class="btn-mini" href="reuniao.html?ata=${m.ata.id}">Ver ATA</a>`);
      else if (acesso.editor && m.situ !== "cinza") botoes.push(`<a class="btn-mini" href="reuniao.html?data=${m.data}">Registrar ATA</a>`);
      botoes.push(`<button class="btn-mini btn-editar-ag" data-mes="${m.mes}" title="Remarcar ou marcar exceção">✏️</button>`);
      const dataReal = m.ata ? formatarDataBR(m.ata.data_reuniao) : m.ag && m.ag.situacao === "Realizada" ? formatarDataBR(m.data) : "";
      const nl = 1 + m.extras.length;
      let h = `<tr class="crono-1a">
        <td class="crono-mes" rowspan="${nl}">${SIGLAS[d.getMonth()]}</td>
        <td class="crono-acao">📅 Reunião Ordinária</td>
        <td class="crono-desc">Reunião do mês de ${MESES[d.getMonth()]}${remarcada}${m.ag && m.ag.observacao ? `<div class="crono-def">${escHtml(m.ag.observacao)}</div>` : ""}</td>
        <td class="c">${quando}</td>
        <td>${m.local ? escHtml(m.local) : "—"}</td>
        <td class="crono-st"><span class="st-b st-b-${chave}">${escHtml(rot)}</span></td>
        <td class="crono-dr">${dataReal}</td>
        ${celulasPres(m.ata)}${celulaAta(m.ata)}
        <td style="white-space:nowrap;text-align:center;">${botoes.join(" ")}</td></tr>${linhaNomes(m.ata)}`;
      m.extras.forEach((a) => {
        h += `<tr><td class="crono-acao">⚡ Reunião Extraordinária</td><td class="crono-desc">Reunião extraordinária de ${MESES[d.getMonth()]}</td><td class="c" style="white-space:nowrap;">${formatarDataBR(a.data_reuniao)} · ${DIAS_SEMANA[dataDeISO(a.data_reuniao).getDay()]}${a.hora ? " às " + escHtml(a.hora) : ""}</td><td>${a.local ? escHtml(a.local) : "—"}</td><td class="crono-st"><span class="st-b st-b-realizada">Realizado</span></td><td class="crono-dr">${formatarDataBR(a.data_reuniao)}</td>${celulasPres(a)}${celulaAta(a)}<td style="text-align:center;"><a class="btn-mini" href="reuniao.html?ata=${a.id}">Ver ATA</a></td></tr>${linhaNomes(a)}`;
      });
      return h;
    })
    .join("");
  return `<div class="table-wrap"><table class="crono-final"><thead><tr><th style="width:60px;">Mês</th><th style="width:170px;">Ação</th><th style="min-width:200px;">Descrição</th><th style="width:150px;">Data prevista</th><th style="width:150px;">Local</th><th style="width:100px;">Status</th><th style="width:100px;">Data realização</th><th style="width:80px;">Presentes</th><th style="width:80px;">Ausentes</th><th style="width:100px;">ATA</th><th style="width:130px;"></th></tr></thead><tbody>${linhas}</tbody></table></div>`;
}

function cartaoMes(m, mesAtual) {
  const d = dataDeISO(m.mes);
  const rotuloSit = { prevista: "Prevista", realizada: "Realizada", atrasada: "Sem ATA", cinza: m.foraDoMandato ? "Fora do mandato" : m.ag ? m.ag.situacao : "-" }[m.situ];
  const quando = m.foraDoMandato
    ? `Data padrão (${formatarDataBR(m.padrao)}) fora do período da gestão`
    : `${formatarDataBR(m.data)} · ${DIAS_SEMANA[dataDeISO(m.data).getDay()]}${m.hora ? " às " + escHtml(m.hora) : ""}${m.local ? " · " + escHtml(m.local) : ""}`;
  const remarcada = m.ag && m.ag.data && m.ag.data !== m.padrao ? '<span class="tag-remarcada">remarcada</span>' : "";
  let corpo = "";
  if (m.ata) {
    const r = resumoPresenca(m.ata);
    const alvo = `pl-${m.ata.id}`;
    corpo = `<div class="pres-nums">
        <button class="num-pres ok" data-ata="${m.ata.id}" data-modo="presentes" data-alvo="${alvo}"><b>${r.presentes.length}</b> presentes ▾</button>
        <button class="num-pres ${r.ausentes.length ? "falta" : ""}" data-ata="${m.ata.id}" data-modo="ausentes" data-alvo="${alvo}"><b>${r.ausentes.length}</b> ausentes ▾</button>
        ${m.ata.arquivo_assinado_url ? `<a class="badge badge-ok" href="${escHtml(m.ata.arquivo_assinado_url)}" target="_blank" rel="noopener">ATA assinada</a>` : '<span class="badge badge-warn">Aguardando ATA assinada</span>'}
      </div>
      <div class="pres-lista" id="${alvo}" style="display:none;"></div>`;
  }
  const acoesLinha = [];
  if (m.ata) acoesLinha.push(`<a class="btn-mini" href="reuniao.html?ata=${m.ata.id}">Ver ATA</a>`);
  else if (acesso.editor && m.situ !== "cinza") acoesLinha.push(`<a class="btn-mini" href="reuniao.html?data=${m.data}">Registrar ATA</a>`);
  acoesLinha.push(`<button class="btn-mini btn-editar-ag" data-mes="${m.mes}" title="Remarcar ou marcar exceção">✏️</button>`);
  const extras = m.extras.length
    ? `<div class="extra-ata">Extraordinárias no mês: ${m.extras.map((a) => `<a href="reuniao.html?ata=${a.id}" style="color:var(--brand-red);font-weight:700;">${formatarDataBR(a.data_reuniao)}</a>`).join(", ")}</div>`
    : "";
  return `<div class="mes-card ${m.mes.slice(0, 7) === mesAtual ? "atual" : ""} ${m.foraDoMandato ? "fora" : ""}">
    <div class="mes-head"><h3>${MESES[d.getMonth()]} <span class="mes-ano">${d.getFullYear()}</span></h3><span class="badge st-badge-${m.situ}">${escHtml(rotuloSit)}</span></div>
    <div class="reuniao-bloco ${m.situ === "cinza" ? "st-cinza" : ""}">
      <div class="reuniao-linha">
        <div class="reuniao-texto"><div class="reuniao-nome">Reunião ordinária ${remarcada}</div><div class="reuniao-quando">${quando}</div></div>
        <div class="row" style="gap:6px;">${acoesLinha.join("")}</div>
      </div>
      ${m.ag && m.ag.observacao ? `<div class="reuniao-obs">${escHtml(m.ag.observacao)}</div>` : ""}
      ${corpo}${extras}
    </div></div>`;
}

function abrirNomes(btn) {
  const alvo = document.getElementById(btn.dataset.alvo);
  const chave = btn.dataset.modo;
  const trNomes = alvo.closest("tr.tr-nomes");
  if (alvo.dataset.aberto === chave && alvo.style.display !== "none") {
    alvo.style.display = "none";
    alvo.dataset.aberto = "";
    if (trNomes) trNomes.style.display = "none";
    return;
  }
  if (trNomes) trNomes.style.display = "table-row";
  const lista = presencasPorAta.get(btn.dataset.ata) || [];
  const sel = lista.filter((p) => (chave === "presentes" ? p.presente : !p.presente));
  alvo.innerHTML = sel.length
    ? sel
        .map((p) => `<span class="pessoa-chip ${p.presente ? "" : "ausente"}">${escHtml((p.membro && p.membro.nome) || "?")}${!p.presente && p.justificativa ? ` <i>· ${escHtml(p.justificativa)}</i>` : ""}</span>`)
        .join("")
    : '<span class="small text-muted">Ninguém nesta lista.</span>';
  alvo.style.display = "flex";
  alvo.dataset.aberto = chave;
}

function abrirFormAgenda(mes) {
  const g = gestaoCal;
  if (!g || !acesso.editor) return;
  const ag = agendaMap.get(mes) || null;
  const padrao = dataPadraoReuniao(g, mes);
  const sit = ag ? ag.situacao : "Agendada";
  const modal = abrirModalHtml(
    `Remarcar · ${nomeMesAno(mes)}`,
    `<div class="field"><label>Situação</label><select id="ag-situacao">
        <option value="Agendada" ${sit === "Agendada" ? "selected" : ""}>Agendada</option>
        <option value="Realizada" ${sit === "Realizada" ? "selected" : ""}>Realizada (registro fora do sistema)</option>
        <option value="Não necessária" ${sit === "Não necessária" ? "selected" : ""}>Não haverá (não necessária)</option>
        <option value="Cancelada" ${sit === "Cancelada" ? "selected" : ""}>Cancelada</option></select></div>
    <div class="field mt-16"><label>Data</label><input type="date" id="ag-data" value="${escHtml((ag && ag.data) || padrao)}" />
      <div class="small text-muted" style="margin-top:4px;">Data padrão da gestão: ${formatarDataBR(padrao)}</div></div>
    <div class="row mt-16">
      <div class="field" style="flex:1;min-width:140px;"><label>Horário</label><input type="text" id="ag-hora" placeholder="${escHtml(g.reuniao_hora || "Ex.: 14:00")}" value="${escHtml((ag && ag.hora) || "")}" /></div>
      <div class="field" style="flex:2;min-width:180px;"><label>Local</label><input type="text" id="ag-local" placeholder="${escHtml(g.reuniao_local || "Ex.: Sala de reuniões")}" value="${escHtml((ag && ag.local) || "")}" /></div>
    </div>
    <div class="field mt-16"><label>Observação</label><input type="text" id="ag-obs" placeholder="Ex.: excepcionalmente na quinta-feira" value="${escHtml((ag && ag.observacao) || "")}" /></div>
    <div class="row mt-16">
      <button class="btn btn-primary" id="ag-salvar">Salvar</button>
      ${ag ? '<button class="btn btn-secondary" id="ag-padrao">Voltar ao padrão</button>' : ""}
      <button class="btn btn-secondary" id="ag-cancelar">Cancelar</button>
    </div>`,
    480
  );
  modal.querySelector("#ag-cancelar").onclick = fecharModalHtml;
  modal.querySelector("#ag-salvar").onclick = async () => {
    const dados = {
      gestao_id: g.id,
      mes,
      situacao: modal.querySelector("#ag-situacao").value,
      data: modal.querySelector("#ag-data").value || null,
      hora: modal.querySelector("#ag-hora").value.trim() || null,
      local: modal.querySelector("#ag-local").value.trim() || null,
      observacao: modal.querySelector("#ag-obs").value.trim() || null,
      updated_at: new Date().toISOString(),
    };
    const { error } = await supabaseClient.from("cipa_reunioes_agenda").upsert(dados, { onConflict: "gestao_id,mes" });
    if (error) return showToast("Não foi possível salvar: " + error.message, "error");
    showToast("Calendário atualizado.", "success");
    fecharModalHtml();
    await carregarDados();
  };
  const pad = modal.querySelector("#ag-padrao");
  if (pad)
    pad.onclick = async () => {
      if (!confirm("Voltar ao padrão da gestão (apaga a remarcação deste mês)?")) return;
      const { error } = await supabaseClient.from("cipa_reunioes_agenda").delete().eq("gestao_id", g.id).eq("mes", mes);
      if (error) return showToast("Não foi possível voltar ao padrão: " + error.message, "error");
      showToast("Voltou ao padrão.", "success");
      fecharModalHtml();
      await carregarDados();
    };
}

// ---------------- Eventos (DQS, campanhas...) ----------------
function renderEventos() {
  const g = gestaoCal;
  const cat = document.getElementById("filtro-categoria").value;
  const per = document.getElementById("filtro-periodo").value;
  const busca = normalizarNome(document.getElementById("busca-evento").value);
  const hoje = hojeISOLocal();
  const lista = eventosCal.filter((e) => {
    if (!["Campanha", "Eleição da CIPA"].includes(e.categoria)) return false;
    if (cat !== "todas" && e.categoria !== cat) return false;
    if (per === "gestao" && g && (e.data_inicio < g.inicio || e.data_inicio > g.fim)) return false;
    if (per === "futuros" && (e.data_fim || e.data_inicio) < hoje) return false;
    if (busca && !normalizarNome([e.titulo, e.significado, e.responsavel, e.apoio, e.fornecedor].join(" ")).includes(busca)) return false;
    return true;
  });
  // demais Ações do cronograma (DQS, vacinação, reuniões, SIPAT, inspeções, eleição): só abrem no painel do seu tipo
  const outros = (typeof itensCronograma === "function" ? [...itensCronograma(), ...itensSemData()] : []).filter(
    (i) =>
      !String(i.link || "").startsWith("calendario.html?ev=") &&
      ["Campanha", "Eleição da CIPA"].includes(i.tipo) &&
      (cat === "todas" || i.tipo === cat) &&
      (per !== "futuros" || !i.data || (i.fim || i.data) >= hoje) &&
      (!busca || normalizarNome(i.titulo + " " + (i.def || "")).includes(busca))
  );
  document.getElementById("eventos-empty").style.display = lista.length || outros.length ? "none" : "block";
  const tbody = document.getElementById("tabela-eventos-body");
  const linhasOutros = outros.map((i) => {
    const cl = i.classif;
    return { d: i.data || "9999", s: i.situ, o: cl === "Obrigatória", h: `<tr class="${i.situ === "atrasada" ? "evento-passado" : ""}">
        <td style="white-space:nowrap;">${i.data ? `<b>${formatarDataBR(i.data)}</b><div class="small text-muted">${DIAS_SEMANA[dataDeISO(i.data).getDay()]}</div>` : '<b class="text-muted">A definir</b>'}</td>
        <td><span class="badge ${classeCategoria(i.tipo)}">${escHtml(i.tipo)}</span></td>
        <td><b>${escHtml(i.titulo)}</b></td>
        <td class="small text-muted">${escHtml(i.def || "")}</td>
        <td style="text-align:center;">${cl === "Obrigatória" ? '<b style="color:#b91c1c;">Obrigatória</b>' : cl ? "Não obrigatória" : '<span class="text-muted">—</span>'}${cl === "Obrigatória" && i.baseLegal ? `<div class="small" style="color:#b91c1c;">⚖️ ${baseLegalHtml(i.baseLegal)}</div>` : ""}</td>
        <td style="text-align:center;white-space:nowrap;"><span class="st-b st-b-${i.situ}">${ROTULO_SITU[i.situ]}</span></td>
        <td style="white-space:nowrap;"><a class="btn-mini" href="${escHtml(i.link || "#")}" title="Abrir no painel de ${escHtml(i.tipo)}">↗ Abrir</a>${acesso.editor && i.tipo === "Campanha" && String(i.link || "").startsWith("dqs.html?vac=") ? ` <a class="btn-mini" href="${escHtml(i.link)}&dup=1" title="Duplicar">📄</a>` : ""}</td>
      </tr>` };
  });
  const linhasEv = lista.map((e) => {
    {
      const passado = (e.data_fim || e.data_inicio) < hoje;
      const periodo = e.data_fim && e.data_fim !== e.data_inicio ? `${formatarDataBR(e.data_inicio)} a ${formatarDataBR(e.data_fim)}` : formatarDataBR(e.data_inicio);
      const cl = classifDe(e);
      const sk = e.situacao === "Realizada" ? "realizada" : e.situacao === "Cancelada" ? "cancelada" : e.situacao === "Pendente" || passado ? "atrasada" : "prevista";
      const st = `<span class="st-b st-b-${sk}">${{ realizada: "Realizado", cancelada: "Cancelado", atrasada: "Pendente", prevista: "Planejado" }[sk]}</span>`;
      return { d: e.data_inicio, s: sk, o: cl === "Obrigatória", h: `<tr class="${passado ? "evento-passado" : ""}">
        <td style="white-space:nowrap;"><b>${periodo}</b><div class="small text-muted">${DIAS_SEMANA[dataDeISO(e.data_inicio).getDay()]}</div></td>
        <td><span class="badge ${classeCategoria(e.categoria)}">${escHtml(e.categoria)}</span></td>
        <td><b>${escHtml(partesTitulo(e).titulo)}</b></td>
        <td class="small text-muted">${escHtml(partesTitulo(e).sig)}</td>
        <td style="text-align:center;">${cl === "Obrigatória" ? '<b style="color:#b91c1c;">Obrigatória</b>' : cl ? "Não obrigatória" : '<span class="text-muted">—</span>'}${cl === "Obrigatória" && e.base_legal ? `<div class="small" style="color:#b91c1c;">⚖️ ${baseLegalHtml(e.base_legal)}</div>` : ""}</td>
        <td style="text-align:center;white-space:nowrap;">${st}</td>
        <td style="white-space:nowrap;"><button class="btn-mini btn-editar-ev" data-id="${e.id}" title="Editar">✏️</button> <button class="btn-mini btn-duplicar-ev" data-id="${e.id}" title="Duplicar">📄</button> <button class="btn-mini btn-excluir-ev" data-id="${e.id}" title="Excluir">🗑️</button></td>
      </tr>` };
    }
  });
  const todasLinhas = [...linhasEv, ...linhasOutros];
  const resumoEv = document.getElementById("eventos-resumo");
  const val = todasLinhas.filter((x) => x.s !== "cancelada");
  const re = val.filter((x) => x.s === "realizada").length;
  const fc = filtroCardEv;
  if (resumoEv) {
    const k = (cls, id, v, rot) => `<div class="indicator-card ${cls} clicavel kpi ${fc === id ? "aberto" : ""}" data-f="${id}">${v}<div class="label">${rot}</div></div>`;
    resumoEv.innerHTML =
      k("total", "todas", `<div class="value">${val.length}</div>`, "Ações listadas") +
      k("concluida", "realizada", `<div class="value">${re}<span class="de"> de ${val.length}</span></div>`, "Realizadas") +
      k("pend", "atrasada", `<div class="value">${val.filter((x) => x.s === "atrasada").length}</div>`, "Pendentes") +
      k("obrig", "obrig", `<div class="value">${val.filter((x) => x.o).length}</div>`, "Obrigatórias");
    resumoEv.querySelectorAll(".kpi").forEach((c) =>
      c.addEventListener("click", () => {
        filtroCardEv = filtroCardEv === c.dataset.f ? "todas" : c.dataset.f;
        renderEventos();
        document.getElementById("tabela-eventos-body").closest(".table-wrap").scrollIntoView({ behavior: "smooth", block: "start" });
      })
    );
  }
  const rot = { realizada: "Realizadas", atrasada: "Pendentes", obrig: "Obrigatórias" };
  const selMes = document.getElementById("filtro-ev-mes");
  const mesSel = selMes.value || "todos";
  if (g) selMes.innerHTML = `<option value="todos">Todos os meses</option>` + mesesDaGestao(g).map((m) => `<option value="${m.slice(0, 7)}" ${m.slice(0, 7) === mesSel ? "selected" : ""}>${nomeMesAno(m)}</option>`).join("");
  const sitSel = document.getElementById("filtro-ev-situ").value;
  const mostradas = todasLinhas.filter(
    (x) =>
      (fc === "todas" ? true : fc === "obrig" ? x.o && x.s !== "cancelada" : x.s === fc) &&
      (mesSel === "todos" || String(x.d).slice(0, 7) === mesSel) &&
      (sitSel === "todas" || x.s === sitSel)
  );
  let aviso = document.getElementById("eventos-filtro-ativo");
  if (!aviso) {
    aviso = document.createElement("div");
    aviso.id = "eventos-filtro-ativo";
    aviso.className = "crono-filtro-ativo";
    tbody.closest(".table-wrap").before(aviso);
  }
  aviso.style.display = fc === "todas" ? "none" : "block";
  aviso.innerHTML = `Mostrando: <b>${rot[fc] || ""}</b> · ${mostradas.length} ação(ões) <button type="button" id="eventos-limpar">✕ limpar</button>`;
  const lb = document.getElementById("eventos-limpar");
  if (lb) lb.onclick = () => { filtroCardEv = "todas"; renderEventos(); };
  tbody.innerHTML = mostradas.sort((a, b) => String(a.d).localeCompare(String(b.d))).map((x) => x.h).join("");
  tbody.querySelectorAll(".btn-duplicar-ev").forEach((b) => b.addEventListener("click", () => abrirFormEvento(null, b.dataset.id)));
  tbody.querySelectorAll(".btn-editar-ev").forEach((b) => b.addEventListener("click", () => abrirFormEvento(b.dataset.id)));
  tbody.querySelectorAll(".btn-excluir-ev").forEach((b) =>
    b.addEventListener("click", async () => {
      const e = eventosCal.find((x) => x.id === b.dataset.id);
      if (!e || !confirmarExclusao(`Excluir o evento "${e.titulo}"?`)) return;
      const { error } = await supabaseClient.from("cipa_eventos").delete().eq("id", e.id);
      if (error) return showToast("Não foi possível excluir: " + error.message, "error");
      showToast("Evento excluído.", "success");
      await carregarDados();
    })
  );
}

async function abrirFormEvento(id, copiaDe) {
  if (!acesso.editor) return;
  const orig = copiaDe ? eventosCal.find((x) => x.id === copiaDe) : null;
  const e = orig ? { ...orig, id: undefined, situacao: "Prevista", data_inicio: "", data_fim: null, data_realizada: null, custo_real: null } : id ? eventosCal.find((x) => x.id === id) : { categoria: "Campanha", data_inicio: hojeISOLocal(), situacao: "Prevista" };
  const sit = e.situacao || "Prevista";
  const pt = partesTitulo(e);
  // a observação antiga vira o ponto de partida do planejamento
  const planoInicial = e.planejamento || (e.observacao ? textoParaHtml(e.observacao) : "");
  const dl = await listaMembrosHtml();
  const modal = abrirModalHtml(
    id ? "Editar Ação" : orig ? "Duplicar Ação (confira a data)" : "Nova Ação",
    `${dl}<div class="form-grid">
      <div class="field field-full"><label>Título da Ação *</label><input type="text" id="ev-titulo" value="${escHtml(pt.titulo || "")}" placeholder="Ex.: Janeiro Branco" /></div>
      <div class="field field-full"><label>Definição da Ação</label><textarea id="ev-sig" rows="2" placeholder="Uma ou duas frases sobre o que é a ação">${escHtml(pt.sig || "")}</textarea></div>
      <div class="field"><label>Tipo</label><select id="ev-cat">${opcoesLista(CATEGORIAS_EVENTO, e.categoria)}</select>
        <div class="small text-muted" id="ev-cat-def">${escHtml(DEFINICOES_TIPO[e.categoria] || "")}</div></div>
      <div class="field"><label>Classificação</label><select id="ev-classif">${CLASSIF_OPCOES.map((c) => `<option value="${c}" ${classifDe(e) === c ? "selected" : ""}>${c === "Obrigatória" ? "Obrigatória (Lei 15.377/2026)" : c}</option>`).join("")}</select>
        <div class="small text-muted">Obrigatória: vacinação oficial, HPV e cânceres de mama, colo do útero e próstata.</div></div>
      <div class="field"><label>Situação</label><select id="ev-sit">${["Prevista", "Realizada", "Pendente", "Cancelada"].map((v) => `<option value="${v}" ${sit === v ? "selected" : ""}>${ROTULO_SIT_EV[v]}</option>`).join("")}</select></div>
      <div class="field field-full"><label>Base legal (aparece quando a ação é obrigatória)</label><input type="text" id="ev-base" list="dl-base-ev" value="${escHtml(e.base_legal || "")}" placeholder="${escHtml(BASE_LEGAL_PADRAO)}" /><datalist id="dl-base-ev">${BASES_LEGAIS.map((b) => `<option value="${escHtml(b.texto)}"></option>`).join("")}</datalist>
        <div class="small text-muted">Se for obrigatória por outro motivo, digite a base legal. O que for digitado aparece como "informada pelo usuário, sem validação".</div></div>
      <div class="field field-full"><label>Frase de conscientização para o holerite</label><textarea id="ev-hol" rows="2" placeholder="Para campanhas como Janeiro Branco, Maio Amarelo...">${escHtml(e.frase_holerite || "")}</textarea></div>
      <div class="field"><label>Data (início) *</label><input type="date" id="ev-ini" value="${escHtml(e.data_inicio || "")}" /></div>
      <div class="field"><label>Data final (se durar mais de um dia)</label><input type="date" id="ev-fim" value="${escHtml(e.data_fim || "")}" /></div>
      <div class="field"><label>Responsável principal</label><input type="text" id="ev-resp" list="dl-membros-ev" value="${escHtml(e.responsavel || "")}" placeholder="Quem conduz e desdobra a ação" /></div>
      <div class="field"><label>Apoio</label><input type="text" id="ev-apoio" list="dl-membros-ev" value="${escHtml(e.apoio || "")}" placeholder="Segunda pessoa" /></div>
      <div class="field field-full"><label>Planejamento da ação</label><div id="ev-plano" class="ed"></div>
        <div class="small text-muted">O que fazer, como fazer e recursos. Não aparece na lista.</div></div>
      <div class="field field-full"><label>Custo</label>
        <div class="invest-box">
          <div class="field"><label>Fornecedor</label><input type="text" id="ev-forn" value="${escHtml(e.fornecedor || "")}" /></div>
          <div class="field"><label>Custo previsto (R$)</label><input type="text" inputmode="decimal" id="ev-prev" value="${valorCampo(e.custo_previsto)}" placeholder="0,00" /></div>
          <div class="field"><label>Custo realizado (R$)</label><input type="text" inputmode="decimal" id="ev-real" value="${valorCampo(e.custo_real)}" placeholder="0,00" /></div>
          <div class="field" style="grid-column:1/-1;"><label>Detalhes da compra</label><textarea id="ev-det" rows="2" placeholder="Itens, quantidades, nº do pedido, forma de pagamento...">${escHtml(e.detalhes_custo || "")}</textarea></div>
        </div></div>
    </div>
    <p class="small text-muted">Reuniões ordinárias entram sozinhas pela regra da gestão; extraordinárias entram quando a ATA é registrada em <b>Reunião e ATA</b> com o tipo “Extraordinária”. Inspeções programadas ficam realizadas quando uma inspeção é registrada no mesmo mês.</p>
    <div class="row mt-16"><button class="btn btn-primary" id="ev-salvar">Salvar</button><button class="btn btn-secondary" id="ev-cancelar">Cancelar</button></div>`,
    860
  );
  const lerPlano = montarEditor(modal.querySelector("#ev-plano"), planoInicial);
  const selCat = modal.querySelector("#ev-cat");
  selCat.addEventListener("change", () => { modal.querySelector("#ev-cat-def").textContent = DEFINICOES_TIPO[selCat.value] || ""; });
  const selCl = modal.querySelector("#ev-classif"), inBase = modal.querySelector("#ev-base");
  const ajBase = () => { if (selCl.value === "Obrigatória" && !inBase.value.trim()) inBase.value = BASE_LEGAL_PADRAO; };
  selCl.addEventListener("change", ajBase);
  ajBase();
  // classificação automática pelo título e pela definição (só até a pessoa escolher à mão)
  if ((!id && !orig) || (id && !e.classificacao)) ligarClassifAuto(modal, { classif: "ev-classif", base: "ev-base", campos: ["ev-titulo", "ev-sig"] });
  modal.querySelector("#ev-cancelar").onclick = fecharModalHtml;
  modal.querySelector("#ev-salvar").onclick = async () => {
    const prev = numOuNulo(modal.querySelector("#ev-prev").value);
    const real = numOuNulo(modal.querySelector("#ev-real").value);
    if (Number.isNaN(prev) || Number.isNaN(real)) return showToast("Confira os valores de custo (ex.: 1.250,00).", "error");
    const plano = lerPlano();
    const dados = {
      titulo: modal.querySelector("#ev-titulo").value.trim(),
      significado: modal.querySelector("#ev-sig").value.trim() || null,
      categoria: modal.querySelector("#ev-cat").value,
      data_inicio: modal.querySelector("#ev-ini").value,
      data_fim: modal.querySelector("#ev-fim").value || null,
      responsavel: modal.querySelector("#ev-resp").value.trim() || null,
      apoio: modal.querySelector("#ev-apoio").value.trim() || null,
      situacao: modal.querySelector("#ev-sit").value,
      classificacao: modal.querySelector("#ev-classif").value || null,
      base_legal: modal.querySelector("#ev-base").value.trim() || null,
      frase_holerite: modal.querySelector("#ev-hol").value.trim() || null,
      planejamento: plano.replace(/<br>|<div><\/div>/g, "").trim() ? plano : null,
      fornecedor: modal.querySelector("#ev-forn").value.trim() || null,
      custo_previsto: prev,
      custo_real: real,
      detalhes_custo: modal.querySelector("#ev-det").value.trim() || null,
    };
    dados.data_realizada = dados.situacao === "Realizada" ? (e.situacao === "Realizada" && e.data_realizada) || hojeISOLocal() : null;
    if (!dados.titulo) return showToast("Informe o título.", "error");
    if (!dados.data_inicio) return showToast("Informe a data.", "error");
    if (dados.data_fim && dados.data_fim < dados.data_inicio) return showToast("A data final precisa ser depois da inicial.", "error");
    const q = id ? supabaseClient.from("cipa_eventos").update(dados).eq("id", id) : supabaseClient.from("cipa_eventos").insert(dados);
    const { error } = await q;
    if (error) return showToast("Não foi possível salvar: " + error.message, "error");
    showToast("Ação salva.", "success");
    fecharModalHtml();
    await carregarDados();
  };
}

// ---------------- Gerar DQS quinzenais ----------------
function datasDqs(inicio, fim, diaSemana) {
  const out = [];
  if (!inicio || !fim || inicio > fim) return out;
  const d = dataDeISO(inicio);
  while (d.getDay() !== diaSemana) d.setDate(d.getDate() + 1);
  while (isoDeData(d) <= fim) {
    out.push(isoDeData(d));
    d.setDate(d.getDate() + 14);
  }
  return out;
}
function abrirGerarDqs() {
  if (!acesso.editor) return;
  const g = gestaoCal;
  const hoje = hojeISOLocal();
  const ini = g && g.inicio > hoje ? g.inicio : hoje;
  const fim = g ? g.fim : somarDias(hoje, 365);
  const modal = abrirModalHtml(
    "Gerar DQS quinzenais",
    `<p class="small text-muted" style="margin-top:0;">Cria um evento de DQS (Diálogo Quinzenal de Segurança) a cada 14 dias, no dia da semana escolhido. Datas que já têm DQS cadastrado são puladas.</p>
    <div class="form-grid">
      <div class="field"><label>Começar em</label><input type="date" id="dqs-ini" value="${ini}" /></div>
      <div class="field"><label>Até</label><input type="date" id="dqs-fim" value="${fim}" /></div>
      <div class="field"><label>Dia da semana</label><select id="dqs-dia">${DIAS_SEMANA.map((d, i) => `<option value="${i}" ${i === dataDeISO(ini).getDay() ? "selected" : ""}>${d}</option>`).join("")}</select></div>
      <div class="field"><label>Título</label><input type="text" id="dqs-titulo" value="DQS - Diálogo Quinzenal de Segurança" /></div>
    </div>
    <div class="field mt-16"><label>Datas que serão criadas</label><div class="dica-dqs" id="dqs-previa"></div></div>
    <div class="row mt-16"><button class="btn btn-primary" id="dqs-criar">Criar eventos</button><button class="btn btn-secondary" id="dqs-cancelar">Cancelar</button></div>`,
    560
  );
  const calc = () => {
    const ja = new Set(eventosCal.filter((e) => e.categoria === "DQS").map((e) => e.data_inicio));
    const todas = datasDqs(modal.querySelector("#dqs-ini").value, modal.querySelector("#dqs-fim").value, Number(modal.querySelector("#dqs-dia").value));
    const novas = todas.filter((d) => !ja.has(d));
    modal.querySelector("#dqs-previa").innerHTML = novas.length
      ? `<b>${novas.length} data(s)</b>${todas.length - novas.length ? ` (${todas.length - novas.length} já existente(s) pulada(s))` : ""}:<br>${novas.map((d) => formatarDataBR(d)).join(" · ")}`
      : "Nenhuma data nova neste período.";
    return novas;
  };
  ["dqs-ini", "dqs-fim", "dqs-dia"].forEach((id) => modal.querySelector("#" + id).addEventListener("change", calc));
  calc();
  modal.querySelector("#dqs-cancelar").onclick = fecharModalHtml;
  modal.querySelector("#dqs-criar").onclick = async () => {
    const novas = calc();
    const titulo = modal.querySelector("#dqs-titulo").value.trim() || "DQS - Diálogo Quinzenal de Segurança";
    if (!novas.length) return showToast("Nenhuma data nova para criar.", "error");
    if (!confirm(`Criar ${novas.length} evento(s) de DQS, de ${formatarDataBR(novas[0])} a ${formatarDataBR(novas[novas.length - 1])}?`)) return;
    const { error } = await supabaseClient.from("cipa_eventos").insert(novas.map((d) => ({ titulo, categoria: "DQS", data_inicio: d })));
    if (error) return showToast("Não foi possível criar: " + error.message, "error");
    showToast(`${novas.length} DQS criados.`, "success");
    fecharModalHtml();
    await carregarDados();
  };
}
