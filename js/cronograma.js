// =========================================================================
// CIPA BOXER - Cronograma geral: todas as responsabilidades da CIPA num só
// lugar (reuniões, DQS, inspeções, treinamentos, SIPAT, campanhas, eleição),
// com painel por tipo: previstas, realizadas, atrasadas e % cumprido.
// =========================================================================

const TIPOS_CRONO = [
  { tipo: "Reunião ordinária", icone: "📅" },
  { tipo: "Reunião extraordinária", icone: "⚡" },
  { tipo: "DQS", icone: "💬" },
  { tipo: "Vacinação", icone: "💉" },
  { tipo: "Inspeção", icone: "🔎" },
  { tipo: "Treinamento", icone: "🎓" },
  { tipo: "SIPAT", icone: "🦺" },
  { tipo: "Campanha", icone: "📣" },
  { tipo: "Eleição", icone: "🗳️" },
  { tipo: "Outros", icone: "📌" },
];
const ICONE_TIPO = Object.fromEntries(TIPOS_CRONO.map((t) => [t.tipo, t.icone]));
const ROTULO_SITU = { realizada: "Realizada", prevista: "Prevista", atrasada: "Atrasada", cancelada: "Cancelada" };
let cronoExtras = { inspecoes: [], etapas: [], sipat: [], dqs: [], vacinacao: [] };
let filtroTipoCrono = "todos";

async function carregarExtrasCronograma(g) {
  cronoExtras = { inspecoes: [], etapas: [], sipat: [], dqs: [], vacinacao: [] };
  if (!g) return;
  const [insp, et, sp, dq, vc] = await Promise.all([
    supabaseClient.from("cipa_inspecoes").select("id,data_inspecao,setor").gte("data_inspecao", g.inicio).lte("data_inspecao", g.fim),
    supabaseClient.from("cipa_eleicao_etapas").select("*").eq("gestao_id", g.id).order("ordem"),
    supabaseClient.from("cipa_sipat").select("id,ano,tema,atividades:cipa_sipat_atividades(id,data,hora,titulo,tipo,responsavel,status)").eq("gestao_id", g.id),
    supabaseClient.from("cipa_dqs").select("id,ordem,acao,data_prevista,data_realizada,responsavel,status,significado,classificacao").gte("data_prevista", g.inicio).lte("data_prevista", g.fim),
    supabaseClient.from("cipa_vacinacao").select("id,tema,quando_comunicar,data_prevista,data_realizada,responsavel,status,classificacao").gte("data_prevista", g.inicio).lte("data_prevista", g.fim),
  ]);
  [insp, et, sp, dq, vc].forEach((r) => r.error && console.error(r.error));
  cronoExtras = { inspecoes: insp.data || [], etapas: et.data || [], sipat: sp.data || [], dqs: dq.data || [], vacinacao: vc.data || [] };
}

function situPorData(feita, cancelada, data) {
  if (cancelada) return "cancelada";
  if (feita) return "realizada";
  return data && data < hojeISOLocal() ? "atrasada" : "prevista";
}

function tipoDoEvento(cat) {
  if (["DQS", "Inspeção", "Treinamento", "SIPAT", "Campanha", "Eleição"].includes(cat)) return cat;
  return "Outros";
}

// Junta tudo numa lista única
function itensCronograma() {
  const g = gestaoCal;
  if (!g) return [];
  const itens = [];
  // reuniões ordinárias (regra da gestão + remarcações + ATAs)
  montarMeses().forEach((m) => {
    if (m.foraDoMandato) return;
    const situ = m.situ === "cinza" ? "cancelada" : m.situ;
    itens.push({
      tipo: "Reunião ordinária",
      titulo: `Reunião ordinária de ${nomeMesAno(m.mes)}`,
      data: m.ata ? m.ata.data_reuniao : m.data,
      situ,
      resp: "",
      obs: m.ag && m.ag.observacao ? m.ag.observacao : "",
      link: m.ata ? `reuniao.html?ata=${m.ata.id}` : `reuniao.html?data=${m.data}`,
      origem: m.ata ? "ATA registrada" : m.ag && m.ag.situacao === "Realizada" ? "marcada como realizada" : "",
    });
  });
  // extraordinárias (NR-5): entram quando a ATA é registrada
  atasCal
    .filter((a) => a.tipo === "Extraordinária")
    .forEach((a) => itens.push({ tipo: "Reunião extraordinária", titulo: "Reunião extraordinária", data: a.data_reuniao, situ: "realizada", resp: "", obs: "", link: `reuniao.html?ata=${a.id}`, origem: "ATA registrada" }));
  // eventos cadastrados (DQS, treinamentos, campanhas, inspeções programadas...)
  const inspPorMes = {};
  cronoExtras.inspecoes.forEach((i) => (inspPorMes[i.data_inspecao.slice(0, 7)] = inspPorMes[i.data_inspecao.slice(0, 7)] || []).push(i));
  eventosCal
    .filter((e) => e.data_inicio >= g.inicio && e.data_inicio <= g.fim)
    .sort((a, b) => a.data_inicio.localeCompare(b.data_inicio))
    .forEach((e) => {
      const tipo = tipoDoEvento(e.categoria);
      let feita = e.situacao === "Realizada";
      let origem = feita ? (e.data_realizada ? "realizada em " + formatarDataBR(e.data_realizada) : "") : "";
      // inspeção programada: conta como feita quando há inspeção registrada no mesmo mês
      if (tipo === "Inspeção" && !feita && e.situacao !== "Cancelada") {
        const lista = inspPorMes[e.data_inicio.slice(0, 7)] || [];
        const usada = lista.shift();
        if (usada) {
          feita = true;
          origem = `inspeção registrada em ${formatarDataBR(usada.data_inspecao)}${usada.setor ? " · " + usada.setor : ""}`;
        }
      }
      itens.push({
        tipo,
        titulo: typeof partesTitulo === "function" ? partesTitulo(e).titulo : e.titulo,
        data: e.data_inicio,
        fim: e.data_fim,
        situ: situPorData(feita, e.situacao === "Cancelada", e.data_fim || e.data_inicio),
        resp: e.responsavel || "",
        obs: typeof partesTitulo === "function" ? partesTitulo(e).sig : e.observacao || "",
        eventoId: e.id,
        classif: typeof classifDe === "function" ? classifDe(e) : "",
        marcadaManual: e.situacao === "Realizada",
        origem,
      });
    });
  // inspeções registradas sem programação
  Object.values(inspPorMes).flat().forEach((i) =>
    itens.push({ tipo: "Inspeção", titulo: `Inspeção de segurança${i.setor ? " · " + i.setor : ""}`, data: i.data_inspecao, situ: "realizada", resp: "", obs: "", link: "inspecoes.html", origem: "registrada (não programada)" })
  );
  // SIPAT: atividades da programação
  cronoExtras.sipat.forEach((s) =>
    (s.atividades || []).forEach((a) =>
      itens.push({ tipo: "SIPAT", titulo: `${a.titulo}${s.ano ? ` (SIPAT ${s.ano})` : ""}`, data: a.data, situ: situPorData(a.status === "Realizada", a.status === "Cancelada", a.data), resp: a.responsavel || "", obs: a.tipo || "", link: "sipat.html", origem: "programação da SIPAT" })
    )
  );
  // DQS por tema (ficha em dqs.html) e vacinação (comunicações com data)
  cronoExtras.dqs.forEach((d) =>
    itens.push({ tipo: "DQS", classif: d.classificacao || (typeof classifSugerida === "function" ? classifSugerida({ titulo: d.acao, significado: d.significado, categoria: "DQS" }) : ""), titulo: (d.ordem ? d.ordem + " - " : "") + d.acao, data: d.data_prevista, situ: situPorData(d.status === "Realizado", d.status === "Cancelado", d.data_prevista), resp: d.responsavel || "", obs: d.significado || "", link: "dqs.html?dqs=" + d.id, regTab: "cipa_dqs", regId: d.id, origem: d.status === "Realizado" && d.data_realizada ? "realizado em " + formatarDataBR(d.data_realizada) : d.status === "Adiado" ? "adiado" : "" })
  );
  cronoExtras.vacinacao.forEach((v) =>
    itens.push({ tipo: "Vacinação", titulo: "Vacinação: " + v.tema, classif: v.classificacao || "Obrigatória", data: v.data_prevista, situ: situPorData(v.status === "Realizado", v.status === "Cancelado", v.data_prevista), resp: v.responsavel || "", obs: v.quando_comunicar || "", link: "dqs.html?vac=" + v.id, regTab: "cipa_vacinacao", regId: v.id, origem: v.status === "Realizado" && v.data_realizada ? "comunicado em " + formatarDataBR(v.data_realizada) : "" })
  );
  // eleição: etapas do processo eleitoral
  cronoExtras.etapas
    .filter((e) => e.data_prevista || e.data_realizada)
    .forEach((e) =>
      itens.push({ tipo: "Eleição", titulo: e.etapa, data: e.data_prevista || e.data_realizada, situ: situPorData(!!e.data_realizada, false, e.data_prevista), resp: e.responsavel || "", obs: e.referencia || "", link: "eleicao.html", origem: e.data_realizada ? "concluída em " + formatarDataBR(e.data_realizada) : "" })
    );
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

// Faixa compacta no topo: % geral, números e atalhos (filtros) numa linha só
function renderResumoCrono(itens, res, total) {
  const box = document.getElementById("crono-resumo");
  if (!box) return;
  const p = pct(total);
  const cor = p === null ? "#9ca3af" : p >= 90 ? "#15803d" : p >= 70 ? "#b45309" : "#b91c1c";
  const selC = document.getElementById("filtro-crono-classif");
  const classifAtual = selC ? selC.value : "todas";
  const pend = (c) => itens.filter((i) => i.classif === c && i.situ !== "cancelada" && i.situ !== "realizada").length;
  const chip = (cls, ativo, attr, texto) => `<button type="button" class="crono-chip ${cls} ${ativo ? "on" : ""}" ${attr}>${texto}</button>`;
  box.innerHTML = `<div class="linha1">
      <div class="grande" style="color:${cor}">${p === null ? "–" : p + "%"}<small>cumprido</small></div>
      <div class="crono-nums" style="font-size:.85rem;"><span><b>${total.previstas}</b> previstas</span><span class="ok"><b>${total.realizadas}</b> realizadas</span><span class="atr"><b>${total.atrasadas}</b> atrasadas</span><span class="prev"><b>${total.avencer}</b> a vencer</span></div>
    </div>
    <div class="chips">
      ${chip("", filtroTipoCrono === "todos" && classifAtual === "todas", 'data-reset="1"', "Todas")}
      ${chip("obrig", classifAtual === "Obrigatória", 'data-classif="Obrigatória"', "⚖️ Obrigatórias (" + pend("Obrigatória") + " pendentes)")}
      ${chip("", classifAtual === "Complementar", 'data-classif="Complementar"', "💡 Complementares (" + pend("Complementar") + ")")}
      ${TIPOS_CRONO.filter((t) => res[t.tipo]).map((t) => chip("", filtroTipoCrono === t.tipo, 'data-tipo="' + escHtml(t.tipo) + '"', t.icone + " " + escHtml(t.tipo) + " (" + res[t.tipo].previstas + ")")).join("")}
    </div>`;
  const selT = document.getElementById("filtro-crono-tipo");
  box.querySelectorAll(".crono-chip").forEach((b) =>
    b.addEventListener("click", () => {
      if (b.dataset.reset) {
        filtroTipoCrono = "todos";
        if (selC) selC.value = "todas";
      } else if (b.dataset.classif) {
        if (selC) selC.value = selC.value === b.dataset.classif ? "todas" : b.dataset.classif;
      } else if (b.dataset.tipo) {
        filtroTipoCrono = filtroTipoCrono === b.dataset.tipo ? "todos" : b.dataset.tipo;
      }
      if (selT) selT.value = filtroTipoCrono;
      renderCronograma();
    })
  );
}

function renderCronograma() {
  const box = document.getElementById("crono-painel");
  if (!box) return;
  const g = gestaoCal;
  if (!g) {
    box.innerHTML = '<div class="panel empty-state">Cadastre uma gestão em Membros → Gestões para montar o cronograma.</div>';
    document.getElementById("crono-tabela").innerHTML = "";
    return;
  }
  const itens = itensCronograma();
  const res = resumoPorTipo(itens);
  const total = Object.values(res).reduce((t, x) => ({ previstas: t.previstas + x.previstas, realizadas: t.realizadas + x.realizadas, atrasadas: t.atrasadas + x.atrasadas, avencer: t.avencer + x.avencer }), { previstas: 0, realizadas: 0, atrasadas: 0, avencer: 0 });
  renderResumoCrono(itens, res, total);
  const cartao = (chave, nome, icone, x) => {
    const p = pct(x);
    const cor = p === null ? "#9ca3af" : p >= 90 ? "#15803d" : p >= 70 ? "#b45309" : "#b91c1c";
    return `<button type="button" class="crono-card kpi ${filtroTipoCrono === chave ? "aberto" : ""}" data-tipo="${escHtml(chave)}">
      <div class="crono-card-top"><span class="crono-ic">${icone}</span><span class="crono-nome">${escHtml(nome)}</span><span class="crono-pct" style="color:${cor}">${p === null ? "–" : p + "%"}</span></div>
      <div class="crono-barra"><i style="width:${x.previstas ? (x.realizadas / x.previstas) * 100 : 0}%;"></i><b style="width:${x.previstas ? (x.atrasadas / x.previstas) * 100 : 0}%;"></b></div>
      <div class="crono-nums"><span><b>${x.previstas}</b> previstas</span><span class="ok"><b>${x.realizadas}</b> realizadas</span><span class="atr"><b>${x.atrasadas}</b> atrasadas</span><span class="prev"><b>${x.avencer}</b> a vencer</span></div>
    </button>`;
  };
  box.innerHTML =
    cartao("todos", "Todas as atividades", "📋", total) +
    TIPOS_CRONO.filter((t) => res[t.tipo]).map((t) => cartao(t.tipo, t.tipo, t.icone, res[t.tipo])).join("");
  box.querySelectorAll(".crono-card").forEach((c) =>
    c.addEventListener("click", () => {
      filtroTipoCrono = c.dataset.tipo === filtroTipoCrono ? "todos" : c.dataset.tipo;
      document.getElementById("filtro-crono-tipo").value = filtroTipoCrono;
      renderCronograma();
    })
  );

  // filtros
  const selTipo = document.getElementById("filtro-crono-tipo");
  const tiposComItens = TIPOS_CRONO.filter((t) => res[t.tipo]).map((t) => t.tipo);
  selTipo.innerHTML = `<option value="todos">Todos os tipos</option>` + tiposComItens.map((t) => `<option ${t === filtroTipoCrono ? "selected" : ""}>${escHtml(t)}</option>`).join("");
  const selMes = document.getElementById("filtro-crono-mes");
  const mesSel = selMes.value || "todos";
  selMes.innerHTML = `<option value="todos">Todos os meses</option>` + mesesDaGestao(g).map((m) => `<option value="${m.slice(0, 7)}" ${m.slice(0, 7) === mesSel ? "selected" : ""}>${nomeMesAno(m)}</option>`).join("");
  const situ = document.getElementById("filtro-crono-situ").value;
  const filtroClassif = (document.getElementById("filtro-crono-classif") || {}).value || "todas";
  renderCaixasClassif(itens);
  const busca = normalizarNome(document.getElementById("busca-crono").value);
  const lista = itens.filter(
    (i) =>
      (filtroTipoCrono === "todos" || i.tipo === filtroTipoCrono) &&
      (mesSel === "todos" || i.data.slice(0, 7) === mesSel) &&
      (situ === "todas" || i.situ === situ) &&
      (filtroClassif === "todas" || i.classif === filtroClassif) &&
      (!busca || normalizarNome(i.titulo + " " + i.resp + " " + i.obs).includes(busca))
  );
  const hojeM = hojeISOLocal().slice(0, 7);
  let mesAnt = null;
  const linhas = lista
    .map((i) => {
      let cab = "";
      if (i.data.slice(0, 7) !== mesAnt) {
        mesAnt = i.data.slice(0, 7);
        cab = `<tr class="crono-mes ${mesAnt === hojeM ? "atual" : ""}"><td colspan="7">${nomeMesAno(mesAnt + "-01")}${mesAnt === hojeM ? " · mês atual" : ""}</td></tr>`;
      }
      const quando = i.fim && i.fim !== i.data ? `${formatarDataBR(i.data)} a ${formatarDataBR(i.fim)}` : formatarDataBR(i.data);
      let chk;
      if (i.eventoId && i.situ !== "cancelada")
        chk = `<input type="checkbox" class="chk-crono" data-id="${i.eventoId}" ${i.situ === "realizada" ? "checked" : ""} ${i.situ === "realizada" && !i.marcadaManual ? "disabled" : ""} title="Marque quando a atividade for feita" />`;
      else if (i.regId && i.situ !== "cancelada" && typeof acesso !== "undefined" && acesso.editor)
        chk = `<input type="checkbox" class="chk-crono-reg" data-tab="${i.regTab}" data-id="${i.regId}" ${i.situ === "realizada" ? "checked" : ""} title="Marque quando for feito. Os detalhes ficam em DQS e Vacinação (↗)" />`;
      else chk = `<input type="checkbox" class="chk-crono-auto" ${i.situ === "realizada" ? "checked" : ""} disabled title="Atualiza sozinho a partir do registro" />`;
      const acao = i.eventoId ? `<button class="btn-mini btn-editar-ev" data-id="${i.eventoId}" title="Editar">✏️</button>` : i.link ? `<a class="btn-mini" href="${i.link}" title="Abrir">↗</a>` : "";
      return `${cab}<tr class="crono-linha situ-${i.situ}${i.classif === "Obrigatória" ? " crono-obrig" : ""}">
        <td style="white-space:nowrap;"><b>${quando}</b><div class="small text-muted">${DIAS_SEMANA[dataDeISO(i.data).getDay()]}</div></td>
        <td><span class="badge crono-tipo">${ICONE_TIPO[i.tipo] || "📌"} ${escHtml(i.tipo)}</span></td>
        <td>${escHtml(i.titulo)} ${i.classif && typeof seloClassif === "function" ? seloClassif(i.classif) : ""}${i.origem ? `<div class="small text-muted">${escHtml(i.origem)}</div>` : ""}${i.obs ? `<div class="small text-muted">${escHtml(i.obs)}</div>` : ""}</td>
        <td class="small">${escHtml(i.resp || "-")}</td>
        <td><span class="badge st-badge-${i.situ === "cancelada" ? "cinza" : i.situ}">${ROTULO_SITU[i.situ]}</span></td>
        <td class="col-centro">${chk}</td>
        <td style="white-space:nowrap;">${acao}</td>
      </tr>`;
    })
    .join("");
  document.getElementById("crono-tabela").innerHTML = lista.length
    ? `<div class="table-wrap"><table class="crono-tab"><thead><tr><th>Data</th><th>Tipo</th><th>Atividade</th><th>Responsável</th><th>Situação</th><th class="col-centro">Realizada</th><th></th></tr></thead><tbody>${linhas}</tbody></table></div>`
    : '<div class="empty-state">Nenhuma atividade com esses filtros.</div>';
  const tab = document.getElementById("crono-tabela");
  tab.querySelectorAll(".chk-crono").forEach((c) => c.addEventListener("change", () => marcarEventoRealizado(c)));
  tab.querySelectorAll(".chk-crono-reg").forEach((c) => c.addEventListener("change", () => marcarRegistroRealizado(c)));
  tab.querySelectorAll(".btn-editar-ev").forEach((b) => b.addEventListener("click", () => abrirFormEvento(b.dataset.id)));
  if (typeof aplicarLeitura === "function" && !acesso.editor) aplicarLeitura(tab);
}

async function marcarEventoRealizado(c) {
  const feito = c.checked;
  const { error } = await supabaseClient
    .from("cipa_eventos")
    .update({ situacao: feito ? "Realizada" : "Prevista", data_realizada: feito ? hojeISOLocal() : null })
    .eq("id", c.dataset.id);
  if (error) {
    c.checked = !feito;
    return showToast("Não foi possível salvar: " + error.message, "error");
  }
  const e = eventosCal.find((x) => x.id === c.dataset.id);
  if (e) Object.assign(e, { situacao: feito ? "Realizada" : "Prevista", data_realizada: feito ? hojeISOLocal() : null });
  showToast(feito ? "Atividade marcada como realizada." : "Marcação retirada.", "success");
  renderCronograma();
  renderEventos();
}

// Marca DQS / vacinação como realizado direto no cronograma (os detalhes ficam na ficha, em dqs.html)
async function marcarRegistroRealizado(c) {
  const feito = c.checked;
  const dados = { status: feito ? "Realizado" : "Planejado", data_realizada: feito ? hojeISOLocal() : null };
  const { error } = await supabaseClient.from(c.dataset.tab).update(dados).eq("id", c.dataset.id);
  if (error) {
    c.checked = !feito;
    return showToast("Não foi possível salvar: " + error.message, "error");
  }
  const lista = c.dataset.tab === "cipa_dqs" ? cronoExtras.dqs : cronoExtras.vacinacao;
  const r = lista.find((x) => x.id === c.dataset.id);
  if (r) Object.assign(r, dados);
  showToast(feito ? "Marcado como realizado. Complete o registro em DQS e Vacinação, se quiser." : "Marcação retirada.", "success");
  renderCronograma();
}

document.addEventListener("DOMContentLoaded", () => {
  ["filtro-crono-tipo", "filtro-crono-mes", "filtro-crono-situ", "filtro-crono-classif"].forEach((id) =>
    document.getElementById(id).addEventListener("change", (e) => {
      if (id === "filtro-crono-tipo") filtroTipoCrono = e.target.value;
      renderCronograma();
    })
  );
  document.getElementById("busca-crono").addEventListener("input", renderCronograma);
  document.getElementById("btn-nova-atividade").addEventListener("click", () => abrirFormEvento(null));
});

// Caixas separadas: obrigatórias (Lei 15.377/2026) e complementares
function renderCaixasClassif(itens) {
  const box = document.getElementById("crono-classif");
  if (!box) return;
  const grupo = (c) => itens.filter((i) => i.classif === c && i.situ !== "cancelada");
  const caixa = (c, titulo, texto) => {
    const l = grupo(c);
    const real = l.filter((i) => i.situ === "realizada").length;
    const atr = l.filter((i) => i.situ === "atrasada").length;
    const venc = real + atr;
    const pct = venc ? Math.round((real / venc) * 100) : null;
    const prox = l.filter((i) => i.situ !== "realizada").slice(0, 4);
    return `<div class="classif-box ${c === "Obrigatória" ? "obrig" : "compl"}">
      <div class="row justify-between" style="align-items:flex-start;">
        <div><h3 style="margin:0;">${titulo}</h3><div class="small text-muted" style="margin-top:4px;">${texto}</div></div>
        <div class="classif-pct">${pct === null ? "–" : pct + "%"}<small>cumprido</small></div>
      </div>
      <div class="crono-nums" style="margin:10px 0;"><span><b>${l.length}</b> previstas</span><span class="ok"><b>${real}</b> realizadas</span><span class="atr"><b>${atr}</b> atrasadas</span><span class="prev"><b>${l.length - venc}</b> a vencer</span></div>
      ${prox.length ? `<div class="small"><b>Próximas / pendentes:</b><ul class="classif-lista">${prox.map((i) => `<li>${formatarDataBR(i.data)} · ${escHtml(i.titulo)}${i.situ === "atrasada" ? ' <b style="color:var(--danger);">(atrasada)</b>' : ""}</li>`).join("")}</ul></div>` : '<div class="small text-muted">Nenhuma pendente.</div>'}
      <button type="button" class="btn btn-outline btn-classif" data-c="${c}">Ver só estas na lista</button>
    </div>`;
  };
  box.innerHTML =
    caixa("Obrigatória", "⚖️ Ações obrigatórias", "Lei nº 15.377/2026 (art. 169-A da CLT): informar sobre campanhas oficiais de vacinação, HPV e cânceres de mama, colo do útero e próstata, promover a conscientização, orientar o acesso a diagnóstico e o direito de faltar sem desconto para exames preventivos (art. 473, XII).") +
    caixa("Complementar", "💡 Campanhas complementares", "Janeiro Branco, Abril Verde, Maio Amarelo, Setembro Amarelo e outras iniciativas ligadas ao PGR e ao PCMSO.");
  box.querySelectorAll(".btn-classif").forEach((b) =>
    b.addEventListener("click", () => {
      const sel = document.getElementById("filtro-crono-classif");
      sel.value = sel.value === b.dataset.c ? "todas" : b.dataset.c;
      renderCronograma();
      document.getElementById("crono-tabela").scrollIntoView({ behavior: "smooth", block: "start" });
    })
  );
}
