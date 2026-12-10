// =========================================================================
// CIPA BOXER - Dashboard
// =========================================================================
document.addEventListener("DOMContentLoaded", async () => {
  mostrarAvisoConfiguracao();
  if (!(await telaPronta())) return;
  const { atual } = await montarSeletorGestao(document.getElementById("seletor-gestao"), (g) => montar(g));
  await montar(atual);
});

function barraProgresso(rotulo, feito, total, detalhe) {
  const pct = total ? Math.round((feito / total) * 100) : 0;
  return `<div class="progress-item"><div class="progress-label"><span>${escHtml(rotulo)}</span><span class="pct">${total ? pct + "%" : "-"} <span class="small text-muted">${escHtml(detalhe || `${feito} de ${total}`)}</span></span></div>
    <div class="progress-track"><div class="progress-fill" style="width:${pct}%"></div></div></div>`;
}
function alerta(icone, titulo, sub, href, cor) {
  return `<a class="alert-item" href="${href}" style="display:flex;gap:10px;align-items:flex-start;">
    <span>${icone}</span><div><div class="titulo" ${cor ? `style="color:${cor}"` : ""}>${escHtml(titulo)}</div><div class="sub">${escHtml(sub)}</div></div></a>`;
}

async function montar(g) {
  const hoje = hojeISOLocal();
  const [mem, acoes, insp, atas, agenda, etapas] = await Promise.all([
    supabaseClient.from("cipa_membros").select("*"),
    supabaseClient.from("cipa_acoes").select("id,prazo,data_conclusao,descricao,responsavel"),
    supabaseClient.from("cipa_inspecoes").select("id,data_inspecao,setor"),
    supabaseClient.from("cipa_atas").select("id,data_reuniao,gestao_id"),
    g ? supabaseClient.from("cipa_reunioes_agenda").select("*").eq("gestao_id", g.id) : Promise.resolve({ data: [] }),
    g ? supabaseClient.from("cipa_eleicao_etapas").select("*").eq("gestao_id", g.id).order("ordem") : Promise.resolve({ data: [] }),
  ]);
  const membros = (mem.data || []).filter((m) => m.ativo && m.representacao !== "Apoio" && (!g || !m.gestao_id || m.gestao_id === g.id));
  document.getElementById("k-membros").textContent = membros.length;

  // Ações
  const abertas = (acoes.data || []).filter((a) => !a.data_conclusao);
  const atrasadas = abertas.filter((a) => a.prazo && a.prazo < hoje);
  const concluidas = (acoes.data || []).length - abertas.length;
  document.getElementById("k-atrasadas").textContent = atrasadas.length;
  document.getElementById("k-abertas").textContent = abertas.length - atrasadas.length;

  // Inspeções no mês
  const mesAtual = hoje.slice(0, 7);
  const inspMes = (insp.data || []).filter((i) => i.data_inspecao.startsWith(mesAtual));
  document.getElementById("k-inspecoes").textContent = inspMes.length;

  // Reuniões: uma por mês da gestão até hoje
  let previstas = 0, realizadas = 0, mesAtualSituacao = "";
  if (g) {
    const agendaPorMes = new Map((agenda.data || []).map((x) => [x.mes, x]));
    mesesDaGestao(g).forEach((mes) => {
      const ex = agendaPorMes.get(mes);
      const data = (ex && ex.data) || dataPadraoReuniao(g, mes);
      const temAta = (atas.data || []).some((a) => a.data_reuniao.slice(0, 7) === mes.slice(0, 7));
      const dispensada = ex && (ex.situacao === "Cancelada" || ex.situacao === "Não necessária");
      if (data <= hoje && !dispensada) {
        previstas++;
        if (temAta || (ex && ex.situacao === "Realizada")) realizadas++;
      }
      if (mes.slice(0, 7) === mesAtual) mesAtualSituacao = temAta || (ex && ex.situacao === "Realizada") ? "Realizada" : data < hoje ? "Atrasada" : "Prevista para " + formatarDataBR(data);
    });
  }
  document.getElementById("k-reunioes").innerHTML = `${realizadas}<span class="de"> / ${previstas}</span>`;

  // Dias sem acidente (só editores leem a tabela)
  let semAcid = "–";
  if (acesso.editor) {
    const { data } = await supabaseClient.from("cipa_acidentes").select("data_ocorrencia,com_afastamento,tipo").eq("com_afastamento", true).neq("tipo", "Quase acidente").order("data_ocorrencia", { ascending: false }).limit(1);
    if (data && data.length) semAcid = Math.max(0, -diasAte(data[0].data_ocorrencia));
  }
  document.getElementById("k-sem").textContent = semAcid;

  // Cobertura de inspeção: setores padrão inspecionados nos últimos 35 dias
  const setores = [...new Set(SETORES_PADRAO.concat((insp.data || []).map((i) => i.setor)))];
  const recentes = setores.filter((s) => (insp.data || []).some((i) => i.setor === s && diasAte(i.data_inspecao) >= -35));

  document.getElementById("progressos").innerHTML =
    barraProgresso("Plano de Ação concluído", concluidas, (acoes.data || []).length) +
    barraProgresso("Reuniões mensais realizadas", realizadas, previstas) +
    barraProgresso("Setores inspecionados (últimos 35 dias)", recentes.length, setores.length);

  await montarResumoAcoes(g, hoje);

  // Alertas
  const itens = [];
  if (g) {
    const dias = diasAte(g.fim);
    if (dias < 0) itens.push(alerta("⛔", "Mandato encerrado", `A gestão "${g.nome}" terminou em ${formatarDataBR(g.fim)}.`, "membros.html", "var(--danger)"));
    else if (dias <= 90) itens.push(alerta("🗳️", `Mandato termina em ${dias} dia(s)`, `Fim em ${formatarDataBR(g.fim)}. Acompanhe o cronograma da eleição.`, "eleicao.html", dias <= 60 ? "var(--danger)" : "#92400e"));
    const prox = (etapas.data || []).filter((e) => !e.data_realizada && e.data_prevista).sort((a, b) => a.data_prevista.localeCompare(b.data_prevista));
    if (prox.length && dias >= -60) {
      const e = prox[0];
      const d = diasAte(e.data_prevista);
      itens.push(alerta(d < 0 ? "⚠️" : "📌", `Eleição: ${e.etapa}`, d < 0 ? `Atrasada ${-d} dia(s) (prevista ${formatarDataBR(e.data_prevista)})` : `Em ${d} dia(s) (${formatarDataBR(e.data_prevista)})`, "eleicao.html", d < 0 ? "var(--danger)" : ""));
    }
  } else itens.push(alerta("ℹ️", "Nenhuma gestão cadastrada", "Cadastre o mandato em Membros → Gestões para ativar o cronograma e a eleição.", "membros.html"));
  if (mesAtualSituacao) itens.push(alerta(mesAtualSituacao === "Atrasada" ? "⚠️" : "📅", `Reunião deste mês: ${mesAtualSituacao}`, "Cronograma de reuniões ordinárias da CIPA.", "calendario.html", mesAtualSituacao === "Atrasada" ? "var(--danger)" : ""));
  atrasadas.sort((a, b) => a.prazo.localeCompare(b.prazo)).slice(0, 5).forEach((a) => itens.push(alerta("⏰", a.descricao, `Prazo ${formatarDataBR(a.prazo)}${a.responsavel ? " · " + a.responsavel : ""} · ${-diasAte(a.prazo)} dia(s) de atraso`, "plano-acao.html", "var(--danger)")));
  if (atrasadas.length > 5) itens.push(alerta("…", `Mais ${atrasadas.length - 5} ação(ões) atrasada(s)`, "Veja todas no Plano de Ação.", "plano-acao.html"));
  const estab = membros.filter((m) => m.estabilidade_ate && diasAte(m.estabilidade_ate) >= 0 && diasAte(m.estabilidade_ate) <= 60);
  if (estab.length) itens.push(alerta("🛡️", `${estab.length} membro(s) com estabilidade terminando em até 60 dias`, estab.map((m) => m.nome).join(", "), "membros.html"));
  if (!inspMes.length && mesAtual) itens.push(alerta("🔍", "Nenhuma inspeção registrada neste mês", "Registre as inspeções de segurança do mês.", "inspecoes.html"));
  document.getElementById("alertas").innerHTML = itens.length ? itens.join("") : '<div class="empty-state">Nenhum alerta. Tudo em dia.</div>';
}


// ---------------- DQS, Campanhas e Custo (mesma regra do Cronograma) ----------------
async function montarResumoAcoes(g, hoje) {
  const box = document.getElementById("resumo-acoes");
  const sit = (feito, cancelado, data) => (cancelado ? "c" : feito ? "r" : data && data < hoje ? "p" : "a");
  if (!g) { box.innerHTML = ""; return; }
  const [dq, vc, vs, ev, sp] = await Promise.all([
    supabaseClient.from("cipa_dqs").select("acao,significado,data_prevista,status,classificacao,base_legal").gte("data_prevista", g.inicio).lte("data_prevista", g.fim),
    supabaseClient.from("cipa_vacinacao").select("tema,data_prevista,status,classificacao,base_legal").gte("data_prevista", g.inicio).lte("data_prevista", g.fim),
    supabaseClient.from("cipa_vacinacao").select("tema,status,classificacao,base_legal").is("data_prevista", null),
    supabaseClient.from("cipa_eventos").select("titulo,significado,categoria,data_inicio,data_fim,situacao,classificacao,custo_previsto,custo_real,base_legal").gte("data_inicio", g.inicio).lte("data_inicio", g.fim),
    supabaseClient.from("cipa_sipat").select("id,atividades:cipa_sipat_atividades(data,status,titulo)").eq("gestao_id", g.id),
  ]);
  const sipat = (sp.data || []).flatMap((x) => x.atividades || []).map((a) => ({ s: sit(a.status === "Realizada", a.status === "Cancelada", a.data), o: true, t: "SIPAT · " + (a.titulo || ""), d: a.data, k: "SIPAT", l: "sipat.html", b: 'NR-5, item 5.3.1, alínea "i" (SIPAT)' }));
  const obrig = (c, texto, padrao) => (c ? c === "Obrigatória" : padrao ?? classifPorTexto(texto) === "Obrigatória");
  const dqs = (dq.data || []).map((d) => ({ s: sit(d.status === "Realizado", d.status === "Cancelado", d.data_prevista), o: obrig(d.classificacao, d.acao + " " + (d.significado || "")), t: d.acao, d: d.data_prevista, k: "DQS", l: "dqs.html", b: d.base_legal }));
  const camp = [
    ...(vc.data || []).map((v) => ({ s: sit(v.status === "Realizado", v.status === "Cancelado", v.data_prevista), o: obrig(v.classificacao, "", true), t: "Vacinação · " + v.tema, d: v.data_prevista, k: "Vacinação", l: "calendario.html?aba=eventos", b: v.base_legal })),
    ...(vs.data || []).filter((v) => !/extraordin/i.test(v.tema)).map((v) => ({ s: sit(v.status === "Realizado", v.status === "Cancelado", null), o: obrig(v.classificacao, "", true), t: "Vacinação · " + v.tema, d: null, k: "Vacinação", l: "calendario.html?aba=eventos", b: v.base_legal })),
    ...(ev.data || []).filter((e) => e.categoria === "Campanha").map((e) => ({ s: sit(e.situacao === "Realizada", e.situacao === "Cancelada", e.data_fim || e.data_inicio), o: obrig(e.classificacao, e.titulo + " " + (e.significado || "")), t: e.titulo, d: e.data_inicio, k: "Campanha", l: "calendario.html?aba=eventos", b: e.base_legal })),
  ];
  // Lista das ações obrigatórias por lei
  const lista = [...dqs, ...camp, ...sipat].filter((x) => x.o && x.s !== "c").sort((a, b) => (a.d || "9999").localeCompare(b.d || "9999"));
  const nomeSit = { r: ["Realizado", "#15803d"], p: ["Pendente", "#b91c1c"], a: ["Planejado", "#6b7280"] };
  const feitas = lista.filter((x) => x.s === "r").length, pend = lista.filter((x) => x.s === "p").length;
  const el = document.getElementById("obrig-lista");
  if (el) el.innerHTML = lista.length
    ? `<p class="small text-muted" style="margin:0 0 10px;"><b>${feitas}</b> de <b>${lista.length}</b> realizadas · <b style="color:#b91c1c;">${pend}</b> pendente(s)</p><div class="table-wrap"><table><thead><tr><th>Data</th><th>Ação</th><th>Tipo</th><th>Base legal</th><th>Situação</th></tr></thead><tbody>${lista.map((x) => `<tr style="cursor:pointer;" onclick="location.href='${x.l}'"><td>${x.d ? formatarDataBR(x.d) : "-"}</td><td><b>${escHtml(x.t)}</b></td><td>${x.k}</td><td class="small">${baseLegalHtml(x.b || BASE_LEGAL_PADRAO)}</td><td><b style="color:${nomeSit[x.s][1]};">${nomeSit[x.s][0]}</b></td></tr>`).join("")}</tbody></table></div>`
    : '<div class="empty-state">Nenhuma ação obrigatória nesta gestão.</div>';
  const conta = (l) => {
    const v = l.filter((x) => x.s !== "c");
    return { t: v.length, r: v.filter((x) => x.s === "r").length, p: v.filter((x) => x.s === "p").length, o: v.filter((x) => x.o).length };
  };
  const D = conta(dqs), C = conta(camp), S = conta(sipat);
  const custos = (ev.data || []).filter((e) => e.situacao !== "Cancelada");
  const soma = (k) => custos.reduce((t, e) => t + Number(e[k] || 0), 0);
  const moeda = (n) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
  const card = (cls, href, valor, rot, sub) => `<a class="indicator-card ${cls}" href="${href}"><div class="value">${valor}</div><div class="label">${rot}</div>${sub ? `<div class="sub">${sub}</div>` : ""}</a>`;
  box.innerHTML =
    card("total", "dqs.html", `${D.r}<span class="de"> de ${D.t}</span>`, "DQS realizados", `${D.p} pendente(s) · ${D.o} obrigatório(s)`) +
    card("total", "calendario.html?aba=eventos", `${C.r}<span class="de"> de ${C.t}</span>`, "Campanhas (com vacinação) realizadas", `${C.p} pendente(s) · ${C.o} obrigatória(s)`) +
    card("total", "sipat.html", `${S.r}<span class="de"> de ${S.t}</span>`, "SIPAT: atividades realizadas", `${S.p} pendente(s)`) +
    card("pend", "calendario.html", `${D.p + C.p + S.p}`, "Pendentes (DQS + Campanhas + SIPAT)", "") +
    card("obrig", "calendario.html", `${D.o + C.o}`, "Obrigatórias (Lei 15.377/2026)", "DQS + Campanhas") +
    card("total", "calendario.html?aba=investimento", moeda(soma("custo_real")), "Custo realizado", `previsto ${moeda(soma("custo_previsto"))}`);
}
