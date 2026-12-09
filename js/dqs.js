// =========================================================================
// CIPA BOXER - DQS por tema (planejamento, roteiro e registro) e Vacinação
// =========================================================================

const $ = (id) => document.getElementById(id);
let abaAtual = "dqs";
let listaDqs = [];
let listaVac = [];
let nomesMembros = [];
const STATUS = ["Planejado", "Realizado", "Pendente", "Cancelado"];

const classeStatus = (s) => "st-" + s.toLowerCase();
function statusExibido(r) {
  if (r.status === "Planejado" && r.data_prevista && r.data_prevista < hojeISOLocal()) return "Pendente";
  return r.status;
}
function badgeSit(r) {
  const s = statusExibido(r);
  return `<span class="badge ${classeStatus(s)}">${escHtml(s)}</span>`;
}

document.addEventListener("DOMContentLoaded", async () => {
  mostrarAvisoConfiguracao();
  if (!(await telaPronta())) return;
  document.querySelectorAll(".tab-btn").forEach((b) =>
    b.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((x) => x.classList.remove("active"));
      b.classList.add("active");
      abaAtual = b.dataset.tab;
      $("tab-dqs").style.display = abaAtual === "dqs" ? "block" : "none";
      $("tab-vacinacao").style.display = abaAtual === "vacinacao" ? "block" : "none";
      $("btn-copiar").style.display = acesso.editor && abaAtual === "dqs" ? "" : "none";
      render();
    })
  );
  ["filtro-ano", "filtro-status", "filtro-mes"].forEach((id) => $(id).addEventListener("change", render));
  $("busca").addEventListener("input", render);
  if (acesso.editor) {
    $("btn-novo").style.display = "";
    $("btn-copiar").style.display = "";
    $("btn-novo").addEventListener("click", () => (abaAtual === "dqs" ? abrirDqs(null) : abrirVac(null)));
    $("btn-copiar").addEventListener("click", copiarAno);
  }
  try {
    nomesMembros = (await membrosAtivos(null, null)).map((m) => m.nome);
  } catch (e) {}
  await carregar();
  // Abre direto a ficha vinda do Cronograma (dqs.html?dqs=ID ou ?vac=ID)
  const q = new URLSearchParams(location.search);
  const idDqs = q.get("dqs"), idVac = q.get("vac");
  if (idDqs || idVac) {
    const r = idDqs ? listaDqs.find((x) => x.id === idDqs) : listaVac.find((x) => x.id === idVac);
    if (r) {
      if (idVac) document.querySelector('.tab-btn[data-tab="vacinacao"]').click();
      $("filtro-ano").value = String(r.ano);
      render();
      idDqs ? abrirDqs(idDqs) : q.get("dup") ? abrirVac(null, idVac) : abrirVac(idVac);
    }
  }
});

async function carregar() {
  const [a, b] = await Promise.all([
    supabaseClient.from("cipa_dqs").select("*").order("data_prevista"),
    supabaseClient.from("cipa_vacinacao").select("*").order("created_at"),
  ]);
  if (a.error) showToast("Não foi possível carregar os DQS: " + a.error.message, "error");
  if (b.error) showToast("Não foi possível carregar a vacinação: " + b.error.message, "error");
  listaDqs = a.data || [];
  listaVac = b.data || [];
  const anos = [...new Set([...listaDqs, ...listaVac].map((r) => r.ano))].sort((x, y) => y - x);
  const atual = $("filtro-ano").value;
  const ano0 = new Date().getFullYear();
  if (!anos.includes(ano0)) anos.unshift(ano0);
  $("filtro-ano").innerHTML = anos.sort((x, y) => y - x).map((x) => `<option>${x}</option>`).join("");
  $("filtro-ano").value = anos.map(String).includes(atual) ? atual : String(anos.includes(2027) && !anos.includes(ano0) ? 2027 : anos.find((x) => listaDqs.some((d) => d.ano === x)) || ano0);
  render();
}

let filtroSemResp = false;
let filtroObrig = false;
const classifDqs = (r) => (r.classificacao ? (r.classificacao === "Obrigatória" ? "Obrigatória" : "Não obrigatória") : classifPorTexto((r.acao || "") + " " + (r.significado || "")));
const NOMES_MES = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
function filtrar(lista, camposBusca) {
  const ano = Number($("filtro-ano").value);
  const st = $("filtro-status").value;
  const q = normalizarNome($("busca").value);
  return lista.filter((r) => {
    if (r.ano !== ano) return false;
    if (st !== "todas" && statusExibido(r) !== st) return false;
    if (filtroSemResp && r.responsavel) return false;
    if (($("filtro-mes") || {}).value && $("filtro-mes").value !== "todos" && String(r.data_prevista || "").slice(5, 7) !== $("filtro-mes").value) return false;
    if (q && !normalizarNome(camposBusca.map((c) => r[c] || "").join(" ")).includes(q)) return false;
    return true;
  });
}

function render() {
  if (abaAtual === "dqs") renderDqs();
  else renderVac();
}

function renderDqs() {
  const ano = Number($("filtro-ano").value);
  const todos = listaDqs.filter((r) => r.ano === ano);
  const cont = (s) => todos.filter((r) => statusExibido(r) === s).length;
  const stAtual = $("filtro-status").value;
  const k = (cls, id, v, rot, on) => `<div class="indicator-card ${cls} clicavel kpi ${on ? "aberto" : ""}" data-f="${id}"><div class="value">${v}</div><div class="label">${rot}</div></div>`;
  $("resumo-dqs").innerHTML =
    k("total", "todas", todos.length, "DQS no ano", stAtual === "todas" && !filtroSemResp && !filtroObrig) +
    k("concluida", "Realizado", cont("Realizado"), "Realizados", stAtual === "Realizado") +
    k("andamento", "Planejado", cont("Planejado"), "Planejados", stAtual === "Planejado") +
    k("atrasada", "Pendente", cont("Pendente"), "Pendentes", stAtual === "Pendente") +
    k("obrig", "obrig", todos.filter((r) => classifDqs(r) === "Obrigatória").length, "Obrigatórios (lei)", filtroObrig) +
    k("total", "semresp", todos.filter((r) => !r.responsavel).length, "Sem responsável", filtroSemResp);
  $("resumo-dqs").querySelectorAll(".kpi").forEach((c) =>
    c.addEventListener("click", () => {
      const f = c.dataset.f;
      filtroSemResp = f === "semresp" && !filtroSemResp;
      filtroObrig = f === "obrig" && !filtroObrig;
      $("filtro-status").value = f === "semresp" || f === "obrig" ? "todas" : $("filtro-status").value === f ? "todas" : f;
      render();
      $("tabela-dqs").closest(".panel").scrollIntoView({ behavior: "smooth", block: "start" });
    })
  );
  const selMes = $("filtro-mes"), mesAtual = selMes.value || "todos";
  const meses = [...new Set(todos.map((r) => String(r.data_prevista || "").slice(5, 7)).filter(Boolean))].sort();
  selMes.innerHTML = '<option value="todos">Todos os meses</option>' + meses.map((m) => `<option value="${m}" ${m === mesAtual ? "selected" : ""}>${NOMES_MES[Number(m) - 1]}</option>`).join("");
  const lista = filtrar(listaDqs, ["acao", "responsavel", "frase", "significado"]).filter((r) => !filtroObrig || classifDqs(r) === "Obrigatória");
  $("vazio-dqs").style.display = lista.length ? "none" : "block";
  $("tabela-dqs").innerHTML = lista
    .map(
      (r) => `<tr class="linha-dqs" data-id="${r.id}">
      <td>${escHtml(dqsOrdemRotulo(r.ordem))}</td><td><b>${escHtml(r.acao)}</b><div class="small text-muted">${escHtml((r.significado || "").slice(0, 110))}${(r.significado || "").length > 110 ? "…" : ""}</div></td>
      <td style="white-space:nowrap;">${r.data_prevista ? formatarDataBR(r.data_prevista) : "-"}${r.data_realizada ? `<div class="small text-muted">feito em ${formatarDataBR(r.data_realizada)}</div>` : ""}</td>
      <td>${r.responsavel ? escHtml(r.responsavel) : '<span class="text-muted small">a definir</span>'}</td>
      <td>${classifDqs(r) === "Obrigatória" ? `<b style="color:#b91c1c;">Obrigatória</b><div class="small" style="color:#b91c1c;">⚖️ ${baseLegalHtml(r.base_legal || BASE_LEGAL_PADRAO)}</div>` : "Não obrigatória"}</td>
      <td>${badgeSit(r)}</td></tr>`
    )
    .join("");
  $("tabela-dqs").querySelectorAll(".linha-dqs").forEach((tr) => tr.addEventListener("click", () => abrirDqs(tr.dataset.id)));
}

function renderVac() {
  const lista = filtrar(listaVac, ["tema", "quando_comunicar", "publico", "orientacao_rh", "responsavel", "situacao"]);
  $("vazio-vac").style.display = lista.length ? "none" : "block";
  $("tabela-vac").innerHTML = lista
    .map(
      (r) => `<tr class="linha-dqs" data-id="${r.id}">
      <td><b>${escHtml(r.tema)}</b></td><td>${escHtml(r.quando_comunicar || "")}${r.data_prevista ? `<div class="small text-muted">${formatarDataBR(r.data_prevista)}</div>` : ""}</td>
      <td class="small">${escHtml(r.publico || "")}</td>
      <td>${r.responsavel ? escHtml(r.responsavel) : '<span class="text-muted small">a definir</span>'}</td>
      <td>${badgeSit(r)}<div class="small text-muted" style="margin-top:4px;">${escHtml(r.situacao || "")}</div></td></tr>`
    )
    .join("");
  $("tabela-vac").querySelectorAll(".linha-dqs").forEach((tr) => tr.addEventListener("click", () => abrirVac(tr.dataset.id)));
}

// ---------- campos de formulário (leitura para quem só visualiza) ----------
function campoTexto(id, rotulo, valor, { longo = false, linhas = 3, tipo = "text", cheio = true, lista = "" } = {}) {
  const v = valor == null ? "" : String(valor);
  const ed = acesso.editor;
  let corpo;
  if (!ed) corpo = `<div class="campo-leitura">${v ? escHtml(v) : '<span class="text-muted">-</span>'}</div>`;
  else if (longo) corpo = `<textarea id="${id}" rows="${linhas}">${escHtml(v)}</textarea>`;
  else corpo = `<input type="${tipo}" id="${id}" value="${escHtml(v)}" ${lista ? `list="${lista}"` : ""} />`;
  return `<div class="field ${cheio ? "field-full" : ""}"><label>${rotulo}</label>${corpo}</div>`;
}
const lerCampo = (m, id) => {
  const el = m.querySelector("#" + id);
  return el ? el.value.trim() || null : null;
};
function listaAnexosHtml(anexos) {
  const l = Array.isArray(anexos) ? anexos : [];
  return l.length
    ? l.map((a, i) => `<div class="anexo-item">📎 <a href="${escHtml(a.url)}" target="_blank" rel="noopener">${escHtml(a.nome)}</a>${acesso.editor ? ` <button class="btn-mini" data-rm="${i}" title="Remover">🗑️</button>` : ""}</div>`).join("")
    : '<span class="small text-muted">Nenhum anexo.</span>';
}
function ligarAnexos(modal, anexos) {
  const box = modal.querySelector("#anexos-box");
  const pintar = () => {
    box.innerHTML = listaAnexosHtml(anexos);
    box.querySelectorAll("[data-rm]").forEach((b) => (b.onclick = () => { anexos.splice(Number(b.dataset.rm), 1); pintar(); }));
  };
  pintar();
  const inp = modal.querySelector("#anexo-novo");
  if (inp)
    inp.addEventListener("change", async (e) => {
      for (const f of e.target.files) {
        try {
          const url = await anexarArquivoCipa(f);
          anexos.push({ nome: f.name, url });
        } catch (err) {
          showToast("Erro ao anexar " + f.name + ": " + err.message, "error");
        }
      }
      e.target.value = "";
      pintar();
    });
}
function blocoAnexos() {
  return `<div class="field field-full"><label>Anexos (lista de presença, fotos, folder, cartaz)</label><div id="anexos-box"></div>
    ${acesso.editor ? '<input type="file" id="anexo-novo" multiple accept="image/*,application/pdf" style="margin-top:6px;" />' : ""}</div>`;
}
const CLASSIF_FICHA = ["Obrigatória", "Não obrigatória"];
function campoClassif(id, atual, padrao) {
  const c = atual === "Complementar" || atual === "Não se aplica" ? "Não obrigatória" : atual || padrao;
  if (!acesso.editor) return `<div class="field"><label>Classificação</label><div class="campo-leitura">${escHtml(c)}</div></div>`;
  return `<div class="field"><label>Classificação</label><select id="${id}">${CLASSIF_FICHA.map((x) => `<option value="${x}" ${c === x ? "selected" : ""}>${x === "Obrigatória" ? "Obrigatória (Lei 15.377/2026)" : x}</option>`).join("")}</select></div>`;
}
// Base legal: aparece sozinha quando a ação é obrigatória; pode ser digitada
function campoBaseLegal(id, atual, classifId) {
  if (!acesso.editor) return `<div class="field field-full"><label>Base legal</label><div class="campo-leitura">${atual ? baseLegalHtml(atual) : '<span class="text-muted">-</span>'}</div></div>`;
  return `<div class="field field-full"><label>Base legal (aparece quando a ação é obrigatória)</label><input type="text" id="${id}" value="${escHtml(atual || "")}" placeholder="${escHtml(BASE_LEGAL_PADRAO)}" list="dl-base-legal" /><datalist id="dl-base-legal">${BASES_LEGAIS.map((b) => `<option value="${escHtml(b.texto)}"></option>`).join("")}</datalist>
    <div class="small text-muted">Se for obrigatória por outro motivo, digite a base legal. O texto digitado aparece como "informada pelo usuário, sem validação".</div></div>`;
}
function ligarBaseLegal(modal, classifId, baseId) {
  const sel = modal.querySelector("#" + classifId), inp = modal.querySelector("#" + baseId);
  if (!sel || !inp) return;
  const ajustar = () => { if (sel.value === "Obrigatória" && !inp.value.trim()) inp.value = BASE_LEGAL_PADRAO; };
  sel.addEventListener("change", ajustar);
  ajustar();
}
function selectStatus(atual) {
  if (!acesso.editor) return `<div class="field"><label>Situação</label><div class="campo-leitura">${escHtml(atual)}</div></div>`;
  return `<div class="field"><label>Situação</label><select id="f-status">${opcoesLista(STATUS, atual)}</select></div>`;
}
const datalist = () => `<datalist id="lista-membros">${nomesMembros.map((n) => `<option value="${escHtml(n)}">`).join("")}</datalist>`;

// ---------- Ficha do DQS ----------
function abrirDqs(id) {
  const novo = !id;
  const r = id ? listaDqs.find((x) => x.id === id) : { ano: Number($("filtro-ano").value), status: "Planejado", anexos: [] };
  if (!r) return;
  const anexos = Array.isArray(r.anexos) ? [...r.anexos] : [];
  const modal = abrirModalHtml(
    novo ? "Novo DQS" : escHtml((r.ordem ? dqsOrdemRotulo(r.ordem) + " - " : "") + r.acao),
    `${datalist()}
    <div class="secao-ficha" style="border:0;margin-top:0;padding-top:0;"><h4>1 · Planejamento</h4>
      <div class="form-grid">
        ${campoTexto("f-ordem", "Nº", r.ordem, { cheio: false })}
        ${campoTexto("f-acao", "Ação (campanha) *", r.acao, { cheio: false })}
        ${campoTexto("f-data", "Quando", r.data_prevista, { tipo: "date", cheio: false })}
        ${campoTexto("f-resp", "Responsável (quem vai conduzir)", r.responsavel, { cheio: false, lista: "lista-membros" })}
        ${campoClassif("f-class", r.classificacao, "Não obrigatória")}
        ${campoBaseLegal("f-base", r.base_legal)}
        ${campoTexto("f-sig", "Significado", r.significado, { longo: true, linhas: 2 })}
        ${campoTexto("f-frase", "Frase da campanha", r.frase, { longo: true, linhas: 2 })}
        ${campoTexto("f-holerite", "Frase de conscientização para o holerite", r.frase_holerite, { longo: true, linhas: 2 })}
      </div></div>
    <div class="secao-ficha"><h4>2 · Roteiro (como fazer)</h4>
      <div class="form-grid">
        ${campoTexto("f-ab", "Abertura (1 min)", r.abertura, { longo: true, linhas: 2 })}
        ${campoTexto("f-pc", "Pontos-chave", r.pontos_chave, { longo: true, linhas: 6 })}
        ${campoTexto("f-pe", "Pergunta ao grupo", r.pergunta, { longo: true, linhas: 2 })}
        ${campoTexto("f-fe", "Fechamento", r.fechamento, { longo: true, linhas: 2 })}
      </div></div>
    <div class="secao-ficha"><h4>3 · Registro (o que foi feito)</h4>
      <div class="form-grid">
        ${selectStatus(r.status)}
        ${campoTexto("f-real", "Data em que foi realizado", r.data_realizada, { tipo: "date", cheio: false })}
        ${campoTexto("f-cond", "Quem conduziu", r.conduzido_por, { cheio: false, lista: "lista-membros" })}
        ${campoTexto("f-part", "Participantes (setores ou número de pessoas)", r.participantes, { cheio: false })}
        ${campoTexto("f-pratica", "Ação prática realizada (exame, palestra, coleta etc.)", r.acao_pratica, { longo: true, linhas: 2 })}
        ${campoTexto("f-func", "O que funcionou", r.o_que_funcionou, { longo: true, linhas: 2 })}
        ${campoTexto("f-melh", "O que melhorar na próxima vez", r.a_melhorar, { longo: true, linhas: 2 })}
        ${blocoAnexos()}
      </div></div>
    <div class="row mt-16">
      ${acesso.editor ? '<button class="btn btn-primary" id="f-salvar">Salvar</button>' : ""}
      ${acesso.editor && !novo ? '<button class="btn btn-outline" id="f-excluir">Excluir</button>' : ""}
      <button class="btn btn-secondary" id="f-fechar">Fechar</button>
    </div>`,
    820
  );
  ligarAnexos(modal, anexos);
  ligarBaseLegal(modal, "f-class", "f-base");
  if (novo || !r.classificacao) ligarClassifAuto(modal, { classif: "f-class", base: "f-base", campos: ["f-acao", "f-sig"] });
  modal.querySelector("#f-fechar").onclick = fecharModalHtml;
  if (!acesso.editor) return;
  const ex = modal.querySelector("#f-excluir");
  if (ex)
    ex.onclick = async () => {
      if (!confirmarExclusao(`Excluir o DQS "${r.acao}" e todo o seu registro?`)) return;
      const { error } = await supabaseClient.from("cipa_dqs").delete().eq("id", id);
      if (error) return showToast("Não foi possível excluir: " + error.message, "error");
      showToast("DQS excluído.", "success");
      fecharModalHtml();
      await carregar();
    };
  modal.querySelector("#f-salvar").onclick = async () => {
    const dados = {
      ano: r.ano,
      ordem: lerCampo(modal, "f-ordem"),
      acao: lerCampo(modal, "f-acao"),
      data_prevista: lerCampo(modal, "f-data"),
      responsavel: lerCampo(modal, "f-resp"),
      classificacao: lerCampo(modal, "f-class"),
      base_legal: lerCampo(modal, "f-class") === "Obrigatória" ? lerCampo(modal, "f-base") : lerCampo(modal, "f-base"),
      frase_holerite: lerCampo(modal, "f-holerite"),
      significado: lerCampo(modal, "f-sig"),
      frase: lerCampo(modal, "f-frase"),
      abertura: lerCampo(modal, "f-ab"),
      pontos_chave: lerCampo(modal, "f-pc"),
      pergunta: lerCampo(modal, "f-pe"),
      fechamento: lerCampo(modal, "f-fe"),
      status: modal.querySelector("#f-status").value,
      data_realizada: lerCampo(modal, "f-real"),
      conduzido_por: lerCampo(modal, "f-cond"),
      participantes: lerCampo(modal, "f-part"),
      acao_pratica: lerCampo(modal, "f-pratica"),
      o_que_funcionou: lerCampo(modal, "f-func"),
      a_melhorar: lerCampo(modal, "f-melh"),
      anexos,
      updated_at: new Date().toISOString(),
    };
    if (!dados.acao) return showToast("Informe a ação (campanha).", "error");
    if (dados.status === "Realizado" && !dados.data_realizada) dados.data_realizada = hojeISOLocal();
    if (dados.data_prevista) dados.ano = Number(dados.data_prevista.slice(0, 4));
    const q = novo ? supabaseClient.from("cipa_dqs").insert(dados) : supabaseClient.from("cipa_dqs").update(dados).eq("id", id);
    const { error } = await q;
    if (error) return showToast("Não foi possível salvar: " + error.message, "error");
    showToast("DQS salvo.", "success");
    fecharModalHtml();
    await carregar();
  };
}

// ---------- Ficha da vacinação ----------
function abrirVac(id, copiaDe) {
  const novo = !id;
  const o = copiaDe ? listaVac.find((x) => x.id === copiaDe) : null;
  const r = o
    ? { ...o, id: undefined, data_prevista: null, data_realizada: null, status: "Planejado", como_foi_feito: null, situacao: null, anexos: [] }
    : id ? listaVac.find((x) => x.id === id) : { ano: Number($("filtro-ano").value), status: "Planejado", anexos: [] };
  if (!r) return;
  const anexos = Array.isArray(r.anexos) ? [...r.anexos] : [];
  const modal = abrirModalHtml(
    o ? "Duplicar campanha (confira a data)" : novo ? "Novo item de vacinação" : escHtml(r.tema),
    `${datalist()}
    <div class="secao-ficha" style="border:0;margin-top:0;padding-top:0;"><h4>Planejamento</h4>
      <div class="form-grid">
        ${campoTexto("v-tema", "Ação / tema *", r.tema)}
        ${campoTexto("v-quando", "Quando comunicar", r.quando_comunicar, { cheio: false })}
        ${campoTexto("v-data", "Data prevista (se já houver)", r.data_prevista, { tipo: "date", cheio: false })}
        ${campoTexto("v-resp", "Responsável", r.responsavel, { cheio: false, lista: "lista-membros" })}
        ${campoClassif("v-class", r.classificacao, "Obrigatória")}
        ${campoBaseLegal("v-base", r.base_legal || BASE_LEGAL_PADRAO)}
        ${campoTexto("v-holerite", "Frase de conscientização para o holerite", r.frase_holerite, { longo: true, linhas: 2 })}
        ${campoTexto("v-publico", "Público / relevância", r.publico, { longo: true, linhas: 2 })}
        ${campoTexto("v-orient", "Orientação de RH", r.orientacao_rh, { longo: true, linhas: 3 })}
        ${campoTexto("v-sit", "Situação do ano (ex.: aguardando campanha)", r.situacao)}
      </div></div>
    <div class="secao-ficha"><h4>Registro (o que foi feito)</h4>
      <div class="form-grid">
        ${selectStatus(r.status)}
        ${campoTexto("v-real", "Data em que foi comunicado/realizado", r.data_realizada, { tipo: "date", cheio: false })}
        ${campoTexto("v-como", "Como foi feito (canal, material, unidade de saúde indicada)", r.como_foi_feito, { longo: true, linhas: 3 })}
        ${blocoAnexos()}
      </div></div>
    <div class="row mt-16">
      ${acesso.editor ? '<button class="btn btn-primary" id="f-salvar">Salvar</button>' : ""}
      ${acesso.editor && !novo ? '<button class="btn btn-outline" id="f-duplicar">📄 Duplicar</button><button class="btn btn-outline" id="f-excluir">Excluir</button>' : ""}
      <button class="btn btn-secondary" id="f-fechar">Fechar</button>
    </div>`,
    760
  );
  ligarAnexos(modal, anexos);
  ligarBaseLegal(modal, "v-class", "v-base");
  modal.querySelector("#f-fechar").onclick = fecharModalHtml;
  if (!acesso.editor) return;
  const dp = modal.querySelector("#f-duplicar");
  if (dp) dp.onclick = () => abrirVac(null, id);
  const ex = modal.querySelector("#f-excluir");
  if (ex)
    ex.onclick = async () => {
      if (!confirmarExclusao(`Excluir "${r.tema}"?`)) return;
      const { error } = await supabaseClient.from("cipa_vacinacao").delete().eq("id", id);
      if (error) return showToast("Não foi possível excluir: " + error.message, "error");
      showToast("Item excluído.", "success");
      fecharModalHtml();
      await carregar();
    };
  modal.querySelector("#f-salvar").onclick = async () => {
    const dados = {
      ano: r.ano,
      tema: lerCampo(modal, "v-tema"),
      quando_comunicar: lerCampo(modal, "v-quando"),
      data_prevista: lerCampo(modal, "v-data"),
      responsavel: lerCampo(modal, "v-resp"),
      classificacao: lerCampo(modal, "v-class"),
      base_legal: lerCampo(modal, "v-base"),
      frase_holerite: lerCampo(modal, "v-holerite"),
      publico: lerCampo(modal, "v-publico"),
      orientacao_rh: lerCampo(modal, "v-orient"),
      situacao: lerCampo(modal, "v-sit"),
      status: modal.querySelector("#f-status").value,
      data_realizada: lerCampo(modal, "v-real"),
      como_foi_feito: lerCampo(modal, "v-como"),
      anexos,
      updated_at: new Date().toISOString(),
    };
    if (!dados.tema) return showToast("Informe a ação ou tema.", "error");
    if (dados.status === "Realizado" && !dados.data_realizada) dados.data_realizada = hojeISOLocal();
    const q = novo ? supabaseClient.from("cipa_vacinacao").insert(dados) : supabaseClient.from("cipa_vacinacao").update(dados).eq("id", id);
    const { error } = await q;
    if (error) return showToast("Não foi possível salvar: " + error.message, "error");
    showToast("Item salvo.", "success");
    fecharModalHtml();
    await carregar();
  };
}

// ---------- Copiar o ano (acervo: reaproveita o roteiro) ----------
async function copiarAno() {
  const ano = Number($("filtro-ano").value);
  const destino = ano + 1;
  const fonteDqs = listaDqs.filter((r) => r.ano === ano);
  const fonteVac = listaVac.filter((r) => r.ano === ano);
  if (listaDqs.some((r) => r.ano === destino) || listaVac.some((r) => r.ano === destino)) return showToast(`${destino} já tem registros. Apague-os antes de copiar.`, "error");
  if (!fonteDqs.length && !fonteVac.length) return showToast("Nada para copiar neste ano.", "error");
  if (!confirm(`Copiar ${fonteDqs.length} DQS e ${fonteVac.length} itens de vacinação de ${ano} para ${destino}?\n\nO roteiro e o significado são mantidos. Responsável, situação e registro de execução voltam em branco. As datas avançam 1 ano; ajuste depois.`)) return;
  const mais1 = (d) => (d ? `${Number(d.slice(0, 4)) + 1}${d.slice(4)}` : null);
  const d1 = fonteDqs.map((r) => ({ ano: destino, ordem: r.ordem, acao: r.acao, data_prevista: mais1(r.data_prevista), significado: r.significado, frase: r.frase, abertura: r.abertura, pontos_chave: r.pontos_chave, pergunta: r.pergunta, fechamento: r.fechamento }));
  const v1 = fonteVac.map((r) => ({ ano: destino, tema: r.tema, quando_comunicar: r.quando_comunicar, data_prevista: mais1(r.data_prevista), publico: r.publico, orientacao_rh: r.orientacao_rh, situacao: null }));
  if (d1.length) {
    const { error } = await supabaseClient.from("cipa_dqs").insert(d1);
    if (error) return showToast("Não foi possível copiar: " + error.message, "error");
  }
  if (v1.length) {
    const { error } = await supabaseClient.from("cipa_vacinacao").insert(v1);
    if (error) return showToast("Não foi possível copiar: " + error.message, "error");
  }
  showToast(`Copiado para ${destino}.`, "success");
  await carregar();
  $("filtro-ano").value = String(destino);
  render();
}
