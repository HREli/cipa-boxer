// =========================================================================
// CIPA BOXER - Cronograma geral: todas as responsabilidades da CIPA num só
// lugar (reuniões, DQS, inspeções, treinamentos, SIPAT, campanhas, eleição),
// com painel por tipo: previstas, realizadas, atrasadas e % cumprido.
// =========================================================================

const TIPOS_CRONO = [
  { tipo: "Reunião Ordinária", icone: "📅" },
  { tipo: "Reunião Extraordinária", icone: "⚡" },
  { tipo: "DQS", icone: "💬" },
  { tipo: "Eleição da CIPA", icone: "🗳️" },
  { tipo: "Campanha", icone: "📣" },
  { tipo: "SIPAT", icone: "🦺" },
  { tipo: "Investigação de Acidentes", icone: "🚑" },
  { tipo: "Inspeção de EPI / Ergonomia", icone: "🔎" },
];
const ICONE_TIPO = Object.fromEntries(TIPOS_CRONO.map((t) => [t.tipo, t.icone]));
const ROTULO_SITU = { realizada: "Realizado", prevista: "Planejado", atrasada: "Pendente", cancelada: "Cancelado" };
let cronoExtras = { inspecoes: [], etapas: [], sipat: [], dqs: [], vacinacao: [], vacSemData: [] };
let filtroTipoCrono = "todos";

async function carregarExtrasCronograma(g) {
  cronoExtras = { inspecoes: [], etapas: [], sipat: [], dqs: [], vacinacao: [], vacSemData: [] };
  if (!g) return;
  const [insp, et, sp, dq, vc, vs] = await Promise.all([
    supabaseClient.from("cipa_inspecoes").select("id,data_inspecao,setor").gte("data_inspecao", g.inicio).lte("data_inspecao", g.fim),
    supabaseClient.from("cipa_eleicao_etapas").select("*").eq("gestao_id", g.id).order("ordem"),
    supabaseClient.from("cipa_sipat").select("id,ano,tema,atividades:cipa_sipat_atividades(id,data,hora,titulo,tipo,responsavel,status)").eq("gestao_id", g.id),
    supabaseClient.from("cipa_dqs").select("id,ordem,acao,data_prevista,data_realizada,responsavel,status,significado,classificacao,base_legal").gte("data_prevista", g.inicio).lte("data_prevista", g.fim),
    supabaseClient.from("cipa_vacinacao").select("id,tema,quando_comunicar,data_prevista,data_realizada,responsavel,status,classificacao,base_legal").gte("data_prevista", g.inicio).lte("data_prevista", g.fim),
    supabaseClient.from("cipa_vacinacao").select("id,tema,status,classificacao,base_legal").is("data_prevista", null),
  ]);
  [insp, et, sp, dq, vc, vs].forEach((r) => r.error && console.error(r.error));
  cronoExtras = { inspecoes: insp.data || [], etapas: et.data || [], sipat: sp.data || [], dqs: dq.data || [], vacinacao: vc.data || [], vacSemData: vs.data || [] };
}

// Campanhas de vacinação ainda sem data (o Ministério da Saúde não divulgou): aparecem na aba Campanhas e vacinação como "A definir"
function itensSemData() {
  return (cronoExtras.vacSemData || [])
    .filter((v) => !/extraordin/i.test(v.tema))
    .map((v) => ({
      tipo: "Campanha",
      titulo: "Vacinação: " + v.tema,
      def: "Data a definir: aguardando divulgação do Ministério da Saúde",
      data: "",
      situ: v.status === "Realizado" ? "realizada" : v.status === "Cancelado" ? "cancelada" : "prevista",
      classif: normClassif(v.classificacao || "Obrigatória"),
      baseLegal: baseObrig(v.classificacao || "Obrigatória", v.base_legal),
      link: "dqs.html?vac=" + v.id,
    }));
}

function situPorData(feita, cancelada, data, pendente) {
  if (cancelada) return "cancelada";
  if (feita) return "realizada";
  if (pendente) return "atrasada";
  return data && data < hojeISOLocal() ? "atrasada" : "prevista";
}

function tipoDoEvento(cat) {
  return TIPOS_CRONO.some((t) => t.tipo === cat) ? cat : "Campanha";
}
// Toda ação obrigatória mostra a base legal: a gravada ou, se não houver, a Lei 15.377/2026
const baseObrig = (classif, base) => (base || (classif === "Obrigatória" ? BASE_LEGAL_PADRAO : ""));
const normClassif = (c) => (c === "Obrigatória" ? c : c ? "Não obrigatória" : "");

// Junta tudo numa lista única (somente consulta)
function itensCronograma() {
  const g = gestaoCal;
  if (!g) return [];
  const itens = [];
  // reuniões ordinárias (regra da gestão + remarcações + ATAs)
  montarMeses().forEach((m) => {
    if (m.foraDoMandato) return;
    const situ = m.situ === "cinza" ? "cancelada" : m.situ;
    itens.push({
      tipo: "Reunião Ordinária",
      titulo: `Reunião ordinária de ${nomeMesAno(m.mes)}`,
      def: m.ag && m.ag.observacao ? m.ag.observacao : "",
      data: m.ata ? m.ata.data_reuniao : m.data,
      dataReal: m.ata ? m.ata.data_reuniao : m.ag && m.ag.situacao === "Realizada" ? m.data : "",
      situ,
      link: m.ata ? `reuniao.html?ata=${m.ata.id}` : `reuniao.html?data=${m.data}`,
    });
  });
  // extraordinárias (NR-5): entram quando a ATA é registrada
  atasCal
    .filter((a) => a.tipo === "Extraordinária")
    .forEach((a) => itens.push({ tipo: "Reunião Extraordinária", titulo: "Reunião extraordinária", def: "", data: a.data_reuniao, dataReal: a.data_reuniao, situ: "realizada", link: `reuniao.html?ata=${a.id}` }));
  // ações cadastradas no painel de Campanhas e eventos
  const inspPorMes = {};
  cronoExtras.inspecoes.forEach((i) => (inspPorMes[i.data_inspecao.slice(0, 7)] = inspPorMes[i.data_inspecao.slice(0, 7)] || []).push(i));
  // evento que repete um DQS já cadastrado (mesma data, ou mesmo tema no mesmo mês) não entra de novo
  const nn = (t) => normalizarNome(String(t || "").split(/\s+[-–—]\s+/)[0]);
  const repetido = (e) =>
    ["DQS", "Campanha"].includes(e.categoria) &&
    (cronoExtras.dqs || []).some((d) => d.data_prevista === e.data_inicio || (d.data_prevista && d.data_prevista.slice(0, 7) === e.data_inicio.slice(0, 7) && (nn(e.titulo) === nn(d.acao) || nn(d.acao).includes(nn(e.titulo)) || nn(e.titulo).includes(nn(d.acao)))));
  eventosCal
    .filter((e) => e.data_inicio >= g.inicio && e.data_inicio <= g.fim && !repetido(e))
    .sort((a, b) => a.data_inicio.localeCompare(b.data_inicio))
    .forEach((e) => {
      const tipo = tipoDoEvento(e.categoria);
      let feita = e.situacao === "Realizada";
      let dataReal = feita ? e.data_realizada || "" : "";
      if (tipo === "Inspeção de EPI / Ergonomia" && !feita && e.situacao !== "Cancelada") {
        const usada = (inspPorMes[e.data_inicio.slice(0, 7)] || []).shift();
        if (usada) { feita = true; dataReal = usada.data_inspecao; }
      }
      const pt = typeof partesTitulo === "function" ? partesTitulo(e) : { titulo: e.titulo, sig: e.observacao || "" };
      itens.push({
        tipo,
        titulo: pt.titulo,
        def: pt.sig,
        data: e.data_inicio,
        dataReal,
        situ: situPorData(feita, e.situacao === "Cancelada", e.data_fim || e.data_inicio, e.situacao === "Pendente"),
        classif: typeof classifDe === "function" ? normClassif(classifDe(e)) : "",
        baseLegal: e.base_legal || "",
        link: "calendario.html?ev=" + e.id,
      });
    });
  // inspeções registradas sem programação
  Object.values(inspPorMes).flat().forEach((i) =>
    itens.push({ tipo: "Inspeção de EPI / Ergonomia", titulo: `Inspeção de segurança${i.setor ? " · " + i.setor : ""}`, def: "", data: i.data_inspecao, dataReal: i.data_inspecao, situ: "realizada", link: "inspecoes.html" })
  );
  // SIPAT: atividades da programação
  cronoExtras.sipat.forEach((s) =>
    (s.atividades || []).forEach((a) =>
      itens.push({ tipo: "SIPAT", titulo: `${a.titulo}${s.ano ? ` (SIPAT ${s.ano})` : ""}`, def: a.tipo || "", data: a.data, dataReal: a.status === "Realizada" ? a.data : "", situ: situPorData(a.status === "Realizada", a.status === "Cancelada", a.data), classif: "", baseLegal: 'NR-5, item 5.3.1, alínea "i" (SIPAT)', link: "sipat.html" })
    )
  );
  // DQS por tema (ficha em dqs.html) e vacinação (campanha obrigatória)
  cronoExtras.dqs.forEach((d) =>
    itens.push({
      tipo: "DQS",
      titulo: (d.ordem ? dqsOrdemRotulo(d.ordem) + " - " : "") + d.acao,
      def: d.significado || "",
      data: d.data_prevista,
      dataReal: d.status === "Realizado" ? d.data_realizada || "" : "",
      situ: situPorData(d.status === "Realizado", d.status === "Cancelado", d.data_prevista, d.status === "Pendente"),
      classif: normClassif(d.classificacao || (typeof classifSugerida === "function" ? classifSugerida({ titulo: d.acao, significado: d.significado, categoria: "DQS" }) : "")),
      baseLegal: baseObrig(normClassif(d.classificacao || (typeof classifSugerida === "function" ? classifSugerida({ titulo: d.acao, significado: d.significado, categoria: "DQS" }) : "")), d.base_legal),
      link: "dqs.html?dqs=" + d.id,
    })
  );
  cronoExtras.vacinacao.forEach((v) =>
    itens.push({
      tipo: "Campanha",
      titulo: "Vacinação: " + v.tema,
      def: "",
      data: v.data_prevista,
      dataReal: v.status === "Realizado" ? v.data_realizada || "" : "",
      situ: situPorData(v.status === "Realizado", v.status === "Cancelado", v.data_prevista, v.status === "Pendente"),
      classif: normClassif(v.classificacao || "Obrigatória"),
      baseLegal: baseObrig(v.classificacao || "Obrigatória", v.base_legal),
      link: "dqs.html?vac=" + v.id,
    })
  );
  // eleição: etapas do processo eleitoral
  cronoExtras.etapas
    .filter((e) => e.data_prevista || e.data_realizada)
    .forEach((e) =>
      itens.push({ tipo: "Eleição da CIPA", titulo: e.etapa, def: e.referencia || "", data: e.data_prevista || e.data_realizada, dataReal: e.data_realizada || "", situ: situPorData(!!e.data_realizada, false, e.data_prevista), link: "eleicao.html" })
    );
  itens.forEach((i) => { if (i.classif === "Obrigatória" && !i.baseLegal) i.baseLegal = BASE_LEGAL_PADRAO; });
  return itens.filter((i) => i.data).sort((a, b) => a.data.localeCompare(b.data));
}

function resumoPorTipo(itens) {
  const r = {};
  itens.forEach((i) => {
    const x = (r[i.tipo] = r[i.tipo] || { previstas: 0, realizadas: 0, atrasadas: 0, avencer: 0, canceladas: 0 });
    if (i.situ === "cancelada") return x.canceladas++;
    x.previstas++;
    if (i.situ === "realizada") x.realizadas++;
    else if (i.situ === "atrasada") x.atrasadas++;
    else x.avencer++;
  });
  return r;
}
const pct = (x) => (x.realizadas + x.atrasadas ? Math.round((x.realizadas / (x.realizadas + x.atrasadas)) * 100) : null);
const SIGLA_MES = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];

function renderResumoCrono(total) {
  const box = document.getElementById("crono-resumo");
  if (!box) return;
  const p = pct(total);
  const sit = (document.getElementById("filtro-crono-situ") || {}).value || "todas";
  box.innerHTML = `
    <div class="indicator-card total clicavel kpi ${sit === "todas" ? "aberto" : ""}" data-sit="todas"><div class="value">${total.previstas}</div><div class="label">Ações previstas</div></div>
    <div class="indicator-card concluida clicavel kpi ${sit === "realizada" ? "aberto" : ""}" data-sit="realizada"><div class="value">${total.realizadas}<span class="de"> de ${total.previstas}</span></div><div class="label">Realizadas</div></div>
    <div class="indicator-card pend clicavel kpi ${sit === "atrasada" ? "aberto" : ""}" data-sit="atrasada"><div class="value">${total.atrasadas}</div><div class="label">Pendentes</div></div>
    <div class="indicator-card andamento clicavel kpi ${sit === "vencidas" ? "aberto" : ""}" data-sit="vencidas" title="Ações com prazo já vencido: realizadas + pendentes"><div class="value">${p === null ? "-" : p + "%"}</div><div class="label">Cumprido</div></div>`;
  box.querySelectorAll(".kpi").forEach((k) =>
    k.addEventListener("click", () => {
      const sel = document.getElementById("filtro-crono-situ");
      sel.value = sel.value === k.dataset.sit ? "todas" : k.dataset.sit;
      renderCronograma();
      const alvo = document.getElementById("crono-tabela");
      if (alvo) alvo.closest(".panel").scrollIntoView({ behavior: "smooth", block: "start" });
    })
  );
}

function renderCronograma() {
  const g = gestaoCal;
  const tab = document.getElementById("crono-tabela");
  if (!tab) return;
  if (!g) {
    tab.innerHTML = '<div class="panel empty-state">Cadastre uma gestão em Membros → Gestões para montar o cronograma.</div>';
    return;
  }
  const itens = itensCronograma();
  const res = resumoPorTipo(itens);
  const total = Object.values(res).reduce((t, x) => ({ previstas: t.previstas + x.previstas, realizadas: t.realizadas + x.realizadas, atrasadas: t.atrasadas + x.atrasadas, avencer: t.avencer + x.avencer }), { previstas: 0, realizadas: 0, atrasadas: 0, avencer: 0 });
  renderResumoCrono(total);
  renderCaixasClassif(itens);

  // filtros
  const selTipo = document.getElementById("filtro-crono-tipo");
  selTipo.innerHTML = `<option value="todos">Todos os tipos</option>` + TIPOS_CRONO.filter((t) => res[t.tipo]).map((t) => `<option ${t.tipo === filtroTipoCrono ? "selected" : ""}>${escHtml(t.tipo)}</option>`).join("");
  const selMes = document.getElementById("filtro-crono-mes");
  const mesSel = selMes.value || "todos";
  selMes.innerHTML = `<option value="todos">Todos os meses</option>` + mesesDaGestao(g).map((m) => `<option value="${m.slice(0, 7)}" ${m.slice(0, 7) === mesSel ? "selected" : ""}>${nomeMesAno(m)}</option>`).join("");
  const situ = document.getElementById("filtro-crono-situ").value;
  const filtroClassif = (document.getElementById("filtro-crono-classif") || {}).value || "todas";
  const busca = normalizarNome(document.getElementById("busca-crono").value);
  const lista = itens.filter(
    (i) =>
      (filtroTipoCrono === "todos" || i.tipo === filtroTipoCrono) &&
      (mesSel === "todos" || i.data.slice(0, 7) === mesSel) &&
      (situ === "todas" || (situ === "vencidas" ? i.situ === "realizada" || i.situ === "atrasada" : i.situ === situ)) &&
      (filtroClassif === "todas" || i.classif === filtroClassif) &&
      (!busca || normalizarNome(i.titulo + " " + i.def).includes(busca))
  );
  const rotSit = { prevista: "Planejadas", atrasada: "Pendentes", realizada: "Realizadas", cancelada: "Canceladas", vencidas: "Vencidas (realizadas + pendentes)" };
  const faixa = situ !== "todas" ? `<div class="crono-filtro-ativo">Mostrando: <b>${rotSit[situ]}</b> · ${lista.length} ação(ões) <button type="button" id="crono-limpar">✕ limpar</button></div>` : "";
  const ligaLimpar = () => {
    const b = document.getElementById("crono-limpar");
    if (b) b.onclick = () => { document.getElementById("filtro-crono-situ").value = "todas"; renderCronograma(); };
  };
  if (!lista.length) {
    tab.innerHTML = faixa + '<div class="empty-state">Nenhuma ação com esses filtros.</div>';
    ligaLimpar();
    return;
  }
  // um mês por bloco: a sigla aparece uma vez, com as linhas ao lado
  const porMes = {};
  lista.forEach((i) => (porMes[i.data.slice(0, 7)] = porMes[i.data.slice(0, 7)] || []).push(i));
  const linhas = Object.keys(porMes)
    .sort()
    .map((m) =>
      porMes[m]
        .map((i, k) => {
          const obrig = i.classif === "Obrigatória";
          const legal = obrig && i.baseLegal ? `<div class="crono-legal">⚖️ Obrigatória · ${baseLegalHtml(i.baseLegal)}</div>` : "";
          const nomeTipo = `${(TIPOS_CRONO.find((t) => t.tipo === i.tipo) || {}).icone || "📌"} ${escHtml(i.tipo)}`;
          return `<tr class="crono-linha${k === 0 ? " crono-1a" : ""}" data-link="${escHtml(i.link || "")}" title="Abrir no painel de ${escHtml(i.tipo)}">
            ${k === 0 ? `<td class="crono-mes" rowspan="${porMes[m].length}">${SIGLA_MES[Number(m.slice(5, 7)) - 1]}</td>` : ""}
            <td class="crono-acao" title="${escHtml(DEFINICOES_TIPO[i.tipo] || "")}">${nomeTipo}</td>
            <td class="crono-desc">${escHtml(i.titulo)}${i.def ? ` <span class="crono-def">· ${escHtml(i.def)}</span>` : ""}${legal}</td>
            <td class="crono-st"><span class="st-b st-b-${i.situ}">${ROTULO_SITU[i.situ]}</span></td>
            <td class="crono-dr">${i.dataReal ? formatarDataBR(i.dataReal) : ""}</td>
          </tr>`;
        })
        .join("")
    )
    .join("");
  tab.innerHTML = faixa + `<div class="table-wrap"><table class="crono-final"><thead><tr><th style="width:70px;">Mês</th><th style="width:190px;">Ação</th><th>Descrição / Definição</th><th style="width:120px;">Status</th><th style="width:130px;">Data realização</th></tr></thead><tbody>${linhas}</tbody></table></div>`;
  ligaLimpar();
  tab.querySelectorAll("tr.crono-linha").forEach((tr) =>
    tr.addEventListener("click", (e) => {
      if (e.target.closest("a")) return;
      if (tr.dataset.link) location.href = tr.dataset.link;
    })
  );
}

document.addEventListener("DOMContentLoaded", () => {
  const defs = document.getElementById("crono-defs");
  if (defs) defs.innerHTML = `<table class="crono-final" style="margin-top:8px;"><tbody>${TIPOS_CRONO.map((t) => `<tr><td style="width:230px;"><b>${t.icone} ${escHtml(t.tipo)}</b></td><td>${escHtml(DEFINICOES_TIPO[t.tipo] || "")}</td></tr>`).join("")}</tbody></table>`;
  ["filtro-crono-tipo", "filtro-crono-mes", "filtro-crono-situ", "filtro-crono-classif"].forEach((id) =>
    document.getElementById(id).addEventListener("change", (e) => {
      if (id === "filtro-crono-tipo") filtroTipoCrono = e.target.value;
      renderCronograma();
    })
  );
  document.getElementById("busca-crono").addEventListener("input", renderCronograma);
});

// Caixas separadas: obrigatórias (Lei 15.377/2026) e complementares
function renderCaixasClassif(itens) {
  const box = document.getElementById("crono-classif");
  if (!box) return;
  const grupo = (c) => itens.filter((i) => i.classif === c && i.situ !== "cancelada");
  const caixa = (c, titulo, sub, nota) => {
    const l = grupo(c);
    const real = l.filter((i) => i.situ === "realizada").length;
    const atr = l.filter((i) => i.situ === "atrasada").length;
    const venc = real + atr;
    const pct = venc ? Math.round((real / venc) * 100) : null;
    const prox = l.filter((i) => i.situ !== "realizada").slice(0, 4);
    const n = (v, cls, rot) => `<div class="cb-n ${cls}"><b>${v}</b><span>${rot}</span></div>`;
    return `<div class="classif-box ${c === "Obrigatória" ? "obrig" : "compl"}">
      <div class="cb-topo">
        <div><h3>${titulo}</h3><div class="cb-sub">${sub}</div></div>
        <div class="classif-pct">${pct === null ? "–" : pct + "%"}<small>cumprido</small></div>
      </div>
      <div class="cb-nums">${n(l.length, "", "Previstas")}${n(real, "ok", "Realizado")}${n(atr, "atr", "Pendente")}${n(l.length - venc, "prev", "Planejado")}</div>
      <div class="cb-prox-t">Próximas / pendentes</div>
      ${prox.length ? `<ul class="cb-prox">${prox.map((i) => `<li><span class="cb-d">${formatarDataBR(i.data).slice(0, 5)}</span><span>${escHtml(i.titulo)}${i.situ === "atrasada" ? ' <b style="color:var(--danger);">· Pendente</b>' : ""}</span></li>`).join("")}</ul>` : '<div class="small text-muted">Nenhuma pendente.</div>'}
      ${nota ? `<div class="cb-nota">${nota}</div>` : ""}
      <button type="button" class="btn btn-outline btn-classif" data-c="${c}">Ver só estas na lista</button>
    </div>`;
  };
  box.innerHTML =
    caixa("Obrigatória", "⚖️ Ações obrigatórias", "Exigidas por lei", `<b>${baseLegalHtml(BASE_LEGAL_PADRAO)}</b>: informar sobre as <a href="https://www.gov.br/saude/pt-br/campanhas-da-saude/2026" target="_blank" rel="noopener">campanhas oficiais de vacinação do Ministério da Saúde</a>, HPV e cânceres de mama, colo do útero e próstata, e orientar o acesso a diagnóstico. A empresa também informa o direito de faltar sem desconto para exame preventivo (art. 473, § 3º).`) +
    caixa("Não obrigatória", "💡 Ações não obrigatórias", "Iniciativas ligadas ao PGR e ao PCMSO", "Ex.: Janeiro Branco, Abril Verde, Maio Amarelo, Setembro Amarelo.");
  const fo = document.getElementById("fontes-oficiais");
  if (fo)
    fo.innerHTML = `<b>Fontes oficiais:</b>
      <a href="${URL_LEI_15377}" target="_blank" rel="noopener">Lei 15.377/2026 ↗</a>
      <a href="${URL_CAMPANHAS_MS}" target="_blank" rel="noopener">2026 — Ministério da Saúde ↗</a>
      <a href="${URL_NR5}" target="_blank" rel="noopener">NR-5 (CIPA) ↗</a>`;
  box.querySelectorAll(".btn-classif").forEach((b) =>
    b.addEventListener("click", () => {
      const sel = document.getElementById("filtro-crono-classif");
      sel.value = sel.value === b.dataset.c ? "todas" : b.dataset.c;
      renderCronograma();
      document.getElementById("crono-tabela").scrollIntoView({ behavior: "smooth", block: "start" });
    })
  );
}
