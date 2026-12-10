// =========================================================================
// ENDOMARKETING — Aniversariantes: base protegida + geração das peças aprovadas
// (tag de mesa A4 com 4 tags A6, mural A4 e cartão do dia para o WhatsApp)
// Dados: somente nome, dia/mês e departamento (sem ano de nascimento, salário ou CPF).
// =========================================================================
const MESES = ["Janeiro","Fevereiro","Março","Abril","Maio","Junho","Julho","Agosto","Setembro","Outubro","Novembro","Dezembro"];
const DIAS = ["domingo","segunda-feira","terça-feira","quarta-feira","quinta-feira","sexta-feira","sábado"];
const LOGO_COR = "assets/aniv/logo-colorido.svg";
const LOGO_BRANCO = "assets/aniv/logo-branco-crop.svg";
const SVG_BOLO = (s, c) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="${c}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" style="flex:none"><path d="M4 21h16M5 21v-7h14v7M5 17c2 2 4-2 7 0s5-2 7 0M12 14V9M12 4c1 1.2 1 2.4 0 3.2-1-.8-1-2 0-3.2z"/></svg>`;
const SVG_CHAPEU = (s) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}" fill="none" stroke="#25bbee" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 21 12 6l7 15z"/><path d="M8.6 14.5h6.8M6.9 18.5h10.2"/><circle cx="12" cy="4" r="1.2"/></svg>`;

let anoSel = new Date().getFullYear();
let mesSel = new Date().getMonth() + 1;
let pessoasMes = [];     // com foto
let listaGeral = [];     // sem foto (admin)
// Cargo: Title Case com acentos (a planilha vem em maiúsculas e sem acento).
const ACENTOS = { producao: "Produção", expedicao: "Expedição", inspecao: "Inspeção", aplicacao: "Aplicação", operacoes: "Operações", operacao: "Operação", logistica: "Logística", tecnico: "Técnico", grafico: "Gráfico", eletronica: "Eletrônica", eletronico: "Eletrônico", contabil: "Contábil", comercio: "Comércio", industria: "Indústria", excelencia: "Excelência", estagiario: "Estagiário", lider: "Líder", pos: "Pós", gestao: "Gestão", comunicacao: "Comunicação", manutencao: "Manutenção", qualidade: "Qualidade", administrativo: "Administrativo", auxiliar: "Auxiliar", analise: "Análise", assistencia: "Assistência", relacoes: "Relações", educacao: "Educação", seguranca: "Segurança", engenharia: "Engenharia", mecanico: "Mecânico", mecanica: "Mecânica", tecnologia: "Tecnologia", automacao: "Automação", importacao: "Importação", exportacao: "Exportação", distribuicao: "Distribuição" };
const MIUDAS = ["de", "da", "do", "das", "dos", "e", "a", "o", "ao", "em", "para"];
function formatarCargo(c) {
  const t = String(c || "").trim().replace(/\s+/g, " "); if (!t) return "";
  return t.split(" ").map((w0, i) => w0.split("/").map((w) => {
    const b = w.toLowerCase(), sem = b.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[.,]/g, "");
    if (/^(i|ii|iii|iv|v|vi)$/.test(sem)) return w.toUpperCase();
    if (/^(jr|pl|sr)$/.test(sem)) return sem.charAt(0).toUpperCase() + sem.slice(1) + (w.endsWith(".") ? "." : "");
    if (sem === "e-commerce") return "E-commerce";
    if (ACENTOS[sem]) return ACENTOS[sem];
    if (i > 0 && MIUDAS.includes(sem)) return b;
    return b.split("-").map((p) => p.charAt(0).toUpperCase() + p.slice(1)).join("-");
  }).join("/")).join(" ");
}
let editando = null, tratPorId = {};
let listaCarregada = false;

const $ = (id) => document.getElementById(id);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const pad = (n) => String(n).padStart(2, "0");
const rotulo = (p) => p.vinculo === "Terceirizado" ? (p.empresa ? `${p.empresa} · Terceirizado(a)` : "Terceirizado(a)") : (p.departamento || "");
const dataBR = (iso) => { const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : ""; };
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
function aviso(msg, tipo) {
  const el = $("aviso-aniv");
  el.className = "aviso-lgpd";
  el.style.display = msg ? "" : "none";
  el.style.borderLeftColor = tipo === "erro" ? "#dc2626" : tipo === "ok" ? "#16a34a" : "#d99a00";
  el.innerHTML = msg;
}

// ---------- Regras de data ----------
// Bolo: a data vem do cronograma (ação "Aniversariantes de [Mês] — Bolo de aniversário").
// Se a ação não existir, usa a regra padrão: dia 18; de sexta a domingo, antecipa para a quinta anterior.
let boloCron = null; // ISO "aaaa-mm-dd" da ação do cronograma, ou null
function dataBolo(ano, mes) {
  const regra = new Date(ano, mes - 1, 18), dow18 = regra.getDay();
  let d = regra;
  if (boloCron) { const [a, m, dd] = boloCron.split("-").map(Number); d = new Date(a, m - 1, dd); }
  else if (dow18 === 5 || dow18 === 6 || dow18 === 0) { d = new Date(ano, mes - 1, 18 - (dow18 === 0 ? 3 : dow18 === 6 ? 2 : 1)); }
  const antecipado = d.getDate() !== 18 && (dow18 === 5 || dow18 === 6 || dow18 === 0);
  return { dia: d.getDate(), texto: `${DIAS[d.getDay()]}, ${pad(d.getDate())}/${pad(d.getMonth() + 1)}`, antecipado, original: DIAS[dow18], doCronograma: !!boloCron };
}

// Nome nas peças: primeiro nome; se repetir no mês, acrescenta a inicial do último sobrenome.
function nomesPecas(lista) {
  const cont = {};
  lista.forEach((p) => { const k = norm(p.nome_exibicao); cont[k] = (cont[k] || 0) + 1; });
  return lista.map((p) => {
    let n = p.nome_exibicao;
    if (cont[norm(n)] > 1) {
      const partes = String(p.nome).split(" ").filter((w) => !["de","da","do","dos","das"].includes(w.toLowerCase()));
      const ult = partes[partes.length - 1];
      if (ult && norm(ult) !== norm(n)) n += " " + ult[0].toUpperCase() + ".";
    }
    return { ...p, exib: n };
  });
}
const inicial = (p) => (p.exib || p.nome_exibicao || "?").slice(0, 2);
const fotoHtml = (p, extra = "") => p.foto ? `<img src="${esc(p.foto)}" alt="" ${extra}>` : `<span>${esc(inicial(p))}</span>`;
const varal = (n, passo, ini) => Array.from({ length: n }, (_, i) => `<i style="left:${ini + i * passo}px"></i>`).join("");

// ---------- Peça 1: Tag de mesa (A4 com 4 tags A6) ----------
function htmlTagUnica(pessoas, mes) {
  const n = pessoas.length, cols = n <= 4 ? 2 : 3;
  const ph = n <= 4 ? 26 : n <= 6 ? 24 : 21, fs = n <= 4 ? 4.2 : n <= 6 ? 3.6 : 3.3;
  const bands = Array.from({ length: 11 }, (_, i) => `<i style="left:${(i * 9.2).toFixed(1)}mm"></i>`).join("");
  const itens = pessoas.map((p) => `<div class="p"><div class="f" style="width:${ph - 3}mm;height:${ph - 3}mm;font-size:${(ph / 3.5).toFixed(1)}mm">${fotoHtml(p)}</div><div class="dia" style="font-size:${(fs + 1.2).toFixed(1)}mm">${pad(p.dia)}/${pad(p.mes)}</div><div class="n" style="font-size:${fs}mm">${esc(p.exib)}</div></div>`).join("");
  return `<div class="tag"><div class="cord"></div><div class="band">${bands}</div>
    <img class="lg" src="${LOGO_COR}" alt="Boxer"><div class="kk">${SVG_BOLO("3.6mm", "#1d327b")}<span>${MESES[mes - 1]}</span></div>
    <h1>Hora do <span>parabéns!</span></h1><div class="fio"></div>
    <div class="g" style="grid-template-columns:repeat(${cols},1fr)">${itens}</div></div>`;
}
function htmlFolhasTag(pessoas, mes) {
  const grupos = [];
  for (let i = 0; i < pessoas.length; i += 9) grupos.push(pessoas.slice(i, i + 9));
  return grupos.map((g) => { const t = htmlTagUnica(g, mes); return `<div class="folha-tag">${t}${t}${t}${t}</div>`; }).join("");
}

// ---------- Peça 2: Mural (A4, 1240x1754) ----------
function htmlMural(pessoas, mes, ano) {
  const n = pessoas.length, duas = n > 4;
  const g = n <= 6 ? [120, 40, 52, 24] : n <= 9 ? [110, 36, 46, 22] : [96, 32, 42, 20];
  const ph = duas ? g[0] : 124, fn = duas ? g[1] : 46, fd = duas ? g[2] : 62, fs = duas ? g[3] : 28, dw = duas ? 100 : 130;
  const b = dataBolo(ano, mes);
  const nota = b.antecipado ? `Como o dia 18 cai ${b.original === "sexta-feira" ? "numa" : "num"} ${b.original}, antecipamos a data. Venha celebrar com a gente!` : "Venha celebrar com a gente!";
  const itens = pessoas.map((p) => `<div class="it" style="gap:${duas ? 18 : 30}px;padding:${duas ? 8 : 12}px ${duas ? 20 : 34}px"><div class="dia" style="font-size:${fd}px;width:${dw}px">${pad(p.dia)}</div><div class="foto" style="width:${ph}px;height:${ph}px;font-size:${Math.round(ph / 2.7)}px">${fotoHtml(p)}</div><div><div class="n" style="font-size:${fn}px">${esc(p.exib)}</div><div class="s" style="font-size:${fs}px">${esc(rotulo(p))}</div></div></div>`).join("");
  const rows = duas ? Math.ceil(n / 2) : n;
  return `<div class="mural-a4"><div class="cab"><img class="logo" src="${LOGO_BRANCO}" alt="Boxer"><span class="t">Mural oficial · Recursos Humanos</span></div>
    <div class="var">${varal(12, 104, 20)}</div><div class="chapeu">${SVG_CHAPEU(92)}</div>
    <h1>Aniversariantes<br>de <span>${MESES[mes - 1]}</span></h1>
    <div class="sub">Parabéns a cada aniversariante, e que a gente construa junto um novo ano de conquistas.</div>
    <div class="lista" style="grid-template-columns:repeat(${duas ? 2 : 1},1fr);grid-auto-flow:column;grid-template-rows:repeat(${rows},auto)">${itens}</div>
    <div class="bolo"><div style="display:flex;gap:22px;align-items:center">${SVG_BOLO(64, "#fff")}<div>Parabéns coletivo com bolo: ${b.texto}<small>${nota}</small></div></div></div>
    <div class="rod"><span>www.boxersoldas.com.br</span><span>@boxersoldas</span></div></div>`;
}

// ---------- Peça 3: Cartão do dia (WhatsApp, 1080x1080) ----------
function htmlCartao(pessoas, dia, mes) {
  const n = pessoas.length, cols = n <= 3 ? n : n === 4 ? 2 : 3;
  const ph = { 1: 430, 2: 340, 3: 290 }[n] || (n <= 4 ? 250 : 200), fs = { 1: 64, 2: 54, 3: 48 }[n] || (n <= 4 ? 42 : 36);
  const itens = pessoas.map((p) => `<div class="p"><div class="f" style="width:${ph}px;height:${ph}px;font-size:${Math.round(ph / 3)}px">${fotoHtml(p)}</div><div class="n" style="font-size:${fs}px">${esc(p.exib)}</div><div class="s" style="font-size:${Math.round(fs / 2) + 6}px">${esc(rotulo(p))}</div></div>`).join("");
  const frase = n === 1 ? "Parabéns! Que a gente construa junto um novo ano de conquistas." : "Parabéns a vocês! Que a gente construa junto um novo ano de conquistas.";
  return `<div class="cartao"><div class="cord"></div><div class="band">${varal(12, 100, 0)}</div>
    <img class="lg" src="${LOGO_COR}" alt="Boxer"><div class="kk">${SVG_BOLO(40, "#1d327b")}<span>${dia} de ${MESES[mes - 1].toLowerCase()}</span></div>
    <h1>Feliz <span>aniversário!</span></h1><div class="g" style="grid-template-columns:repeat(${cols},1fr)">${itens}</div>
    <div class="rod2"></div><div class="rod">${SVG_BOLO(62, "#1d327b")}<span style="max-width:860px">${frase}</span></div></div>`;
}

// ---------- Carregamento ----------
async function carregarMes() {
  const { data, error } = await supabaseClient.rpc("endo_aniv_mes_v2", { p_mes: mesSel });
  if (error) { aviso("Não consegui carregar os aniversariantes: " + esc(error.message), "erro"); return; }
  pessoasMes = nomesPecas(data || []);
  boloCron = null;
  try {
    const r = await supabaseClient.from("endo_acoes").select("dados").eq("ano", anoSel);
    const alvo = norm(`Aniversariantes de ${MESES[mesSel - 1]} — Bolo de aniversário`);
    const a = (r.data || []).map((x) => x.dados || {}).find((d) => norm(d.nome) === alvo && d.status !== "Cancelada" && d.data);
    if (a) boloCron = a.data;
  } catch (e) { /* sem cronograma: usa a regra padrão */ }
  renderMes();
}
let fotosPorId = {};
const iniciais = (n) => String(n || "?").trim().split(/\s+/).filter((w) => w.length > 2 || true).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
const avatar = (p, px) => fotosPorId[p.id]
  ? `<img class="av" style="width:${px}px;height:${px}px" src="${fotosPorId[p.id]}" alt="">`
  : `<span class="av" style="width:${px}px;height:${px}px;font-size:${Math.round(px / 2.6)}px">${esc(iniciais(p.nome_exibicao || p.nome))}</span>`;
async function carregarLista() {
  const { data, error } = await supabaseClient.rpc("endo_aniv_lista_v2");
  if (error) { aviso("Não consegui carregar a lista geral: " + esc(error.message), "erro"); return; }
  listaGeral = data || []; listaCarregada = true;
  renderGeral();
  const f = await supabaseClient.rpc("endo_aniv_fotos");
  if (!f.error) { fotosPorId = {}; (f.data || []).forEach((x) => { fotosPorId[x.id] = x.foto; }); renderGeral(); }
  const t = await supabaseClient.rpc("endo_aniv_tratamentos");
  if (!t.error) { tratPorId = {}; (t.data || []).forEach((x) => { tratPorId[x.id] = x.tratamento; }); renderGeral(); }
}

// ---------- Tela ----------
function renderMes() {
  const sem = pessoasMes.filter((p) => !p.foto).length;
  $("tit-mes").textContent = `${MESES[mesSel - 1]} de ${anoSel}`;
  $("aniv-lista").innerHTML = pessoasMes.length ? pessoasMes.map((p) => `
    <div class="aniv-card" data-id="${p.id}">
      <div class="aniv-foto">${p.foto ? `<img src="${esc(p.foto)}" alt="">` : esc(inicial(p))}</div>
      <div><div class="dia">${pad(p.dia)}/${pad(p.mes)}</div><div class="nome">${esc(p.exib)}</div><div class="dep">${esc(rotulo(p))}</div></div>
      <div class="acoes"><button class="btn-ic" data-foto="${p.id}" title="Trocar foto">📷</button><button class="btn-ic" data-nome="${p.id}" title="Como o nome aparece nas peças">✏️</button></div>
    </div>`).join("") : `<p class="text-muted">Nenhum aniversariante neste mês.</p>`;
  const b = dataBolo(anoSel, mesSel);
  $("info-bolo").textContent = `Bolo coletivo: ${b.texto} — ${b.doCronograma ? "data do cronograma" : "cronograma sem essa ação; usando a regra padrão (dia 18)"}${b.antecipado ? ` · dia 18 cai em ${b.original}, antecipado` : ""}`;
  $("info-fotos").textContent = pessoasMes.length ? (sem ? `${sem} de ${pessoasMes.length} sem foto: as peças usam as iniciais.` : "Todos com foto.") : "";
  const dias = [...new Set(pessoasMes.map((p) => p.dia))];
  $("sel-dia").innerHTML = dias.map((d) => `<option value="${d}">${pad(d)}/${pad(mesSel)}</option>`).join("");
  ["btn-tag", "btn-mural", "btn-cartao", "btn-baixar"].forEach((i) => ($(i).disabled = !pessoasMes.length));
  $("preview").innerHTML = "";
}

function mostrarPreview(html, larguraPx) {
  const area = $("preview");
  area.innerHTML = `<div class="escala-wrap"><div class="escala">${html}</div></div>`;
  const wrap = area.firstChild, esc_ = wrap.firstChild;
  const disp = Math.min(area.clientWidth - 32, 760), s = Math.min(1, disp / larguraPx);
  esc_.style.transform = `scale(${s})`; esc_.style.transformOrigin = "top left";
  wrap.style.width = Math.round(larguraPx * s) + "px"; wrap.style.height = Math.round(esc_.firstElementChild.offsetHeight * s) + "px";
}
function pessoasDoDia() { const d = Number($("sel-dia").value); return pessoasMes.filter((p) => p.dia === d); }

function imprimir(html, classeEscala) {
  $("area-impressao").innerHTML = classeEscala ? `<div class="${classeEscala}">${html}</div>` : html;
  document.body.classList.add("imprimindo");
  const fim = () => { document.body.classList.remove("imprimindo"); $("area-impressao").innerHTML = ""; window.removeEventListener("afterprint", fim); };
  window.addEventListener("afterprint", fim);
  setTimeout(() => window.print(), 150);
}

async function baixarCartao() {
  const pes = pessoasDoDia(); if (!pes.length) return;
  const dia = Number($("sel-dia").value);
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-3000px;top:0";
  host.innerHTML = htmlCartao(pes, pad(dia), mesSel);
  document.body.appendChild(host);
  try {
    if (!window.html2canvas) throw new Error("A biblioteca de imagem não carregou. Verifique a internet.");
    await document.fonts.ready;
    const c = await window.html2canvas(host.firstElementChild, { width: 1080, height: 1080, scale: 1, backgroundColor: "#ffffff", useCORS: true });
    const a = document.createElement("a");
    a.href = c.toDataURL("image/png"); a.download = `Cartao aniversario ${pad(dia)}-${pad(mesSel)}.png`; a.click();
  } catch (e) { aviso("Não consegui gerar a imagem: " + esc(e.message), "erro"); }
  host.remove();
}

// ---------- Foto: recorte quadrado, 480px, JPEG ----------
async function arquivoParaFoto(file) {
  let blob = file;
  if (/heic|heif/i.test(file.type) || /\.(heic|heif)$/i.test(file.name)) {
    if (!window.heic2any) throw new Error("Conversor de HEIC não carregou");
    const r = await window.heic2any({ blob: file, toType: "image/jpeg", quality: 0.9 });
    blob = Array.isArray(r) ? r[0] : r;
  }
  const bmp = await createImageBitmap(blob);
  const lado = Math.min(bmp.width, bmp.height);
  const sx = Math.round((bmp.width - lado) / 2);
  const sy = bmp.height > bmp.width ? Math.round((bmp.height - lado) * 0.12) : 0; // retrato: prioriza o rosto
  const cv = document.createElement("canvas"); cv.width = cv.height = 480;
  cv.getContext("2d").drawImage(bmp, sx, sy, lado, lado, 0, 0, 480, 480);
  return cv.toDataURL("image/jpeg", 0.82);
}
async function salvarFoto(id, file) {
  const foto = await arquivoParaFoto(file);
  const { error } = await supabaseClient.rpc("endo_aniv_atualizar", { p_id: id, p_nome_exibicao: null, p_foto: foto, p_remover_foto: false });
  if (error) throw new Error(error.message);
}

function escolherArquivos(accept, multiple) {
  return new Promise((res) => {
    const i = document.createElement("input"); i.type = "file"; i.accept = accept; i.multiple = !!multiple; i.style.display = "none";
    document.body.appendChild(i);
    const fim = (v) => { res(v); setTimeout(() => i.remove(), 0); };
    i.onchange = () => fim(Array.from(i.files || []));
    i.addEventListener("cancel", () => fim([]));
    i.click();
  });
}

// Fotos em lote: o nome do arquivo precisa identificar UMA pessoa (ex.: "MURILU.jpg", "JÉSSICA RAMOS.jpg")
async function fotosEmLote() {
  const arqs = await escolherArquivos("image/*,.heic,.heif", true);
  if (!arqs.length) return;
  if (!listaCarregada) await carregarLista();
  aviso(`Processando ${arqs.length} foto(s)...`);
  const ok = [], amb = [], nao = [], erro = [];
  for (const f of arqs) {
    const stem = norm(f.name.replace(/\.[^.]+$/, "")).replace(/[^a-z0-9 ]/g, " ").replace(/\s+/g, " ").trim();
    const toks = stem.split(" ").filter(Boolean);
    const cand = listaGeral.filter((p) => p.ativo && toks.every((t) => norm(p.nome).split(" ").includes(t)));
    if (!toks.length || !cand.length) { nao.push(f.name); continue; }
    if (cand.length > 1) { amb.push(f.name); continue; }
    try { await salvarFoto(cand[0].id, f); ok.push(f.name); } catch (e) { erro.push(f.name + " (" + e.message + ")"); }
  }
  let m = `<b>${ok.length}</b> foto(s) salva(s).`;
  if (amb.length) m += `<br>Mais de uma pessoa com esse nome (use nome e sobrenome no arquivo, ou o botão 📷 do cartão): ${esc(amb.join(", "))}`;
  if (nao.length) m += `<br><b>Foto sem nome na planilha</b> (renomeie o arquivo igual ao nome da planilha): ${esc(nao.join(", "))}`;
  if (erro.length) m += `<br>Erro em: ${esc(erro.join(", "))}`;
  await carregarMes(); await carregarLista();
  const sem = listaGeral.filter((p) => p.ativo && !p.tem_foto).map((p) => p.nome);
  if (sem.length) m += `<br><b>Nome na planilha sem foto (${sem.length})</b>: ${esc(sem.join(", "))}`;
  aviso(m, erro.length || nao.length || amb.length || sem.length ? "erro" : "ok");
}

// ---------- Lista de colaboradores (XLSX): só nome, nascimento e departamento ----------
function lerNascimento(v) {
  if (v instanceof Date) return { dia: v.getDate(), mes: v.getMonth() + 1 };
  if (typeof v === "number") { const d = new Date(Math.round((v - 25569) * 86400 * 1000)); return { dia: d.getUTCDate(), mes: d.getUTCMonth() + 1 }; }
  const m = String(v || "").match(/(\d{1,2})[\/.-](\d{1,2})/);
  return m ? { dia: Number(m[1]), mes: Number(m[2]) } : null;
}
function lerData(v) {
  let d = null;
  if (v instanceof Date) d = new Date(Date.UTC(v.getFullYear(), v.getMonth(), v.getDate()));
  else if (typeof v === "number") d = new Date(Math.round((v - 25569) * 86400 * 1000));
  else {
    const t = String(v || "").trim(); let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    else if ((m = t.match(/(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})/))) { let a = +m[3]; if (a < 100) a += a <= 69 ? 2000 : 1900; d = new Date(Date.UTC(a, +m[2] - 1, +m[1])); }
  }
  return d && !isNaN(d) ? d.toISOString().slice(0, 10) : "";
}
async function importarLista() {
  const [f] = await escolherArquivos(".xlsx,.xls", false);
  if (!f) return;
  try {
    if (!window.XLSX) throw new Error("Leitor de planilha não carregou. Verifique a internet.");
    const wb = window.XLSX.read(await f.arrayBuffer(), { type: "array", cellDates: false });
    const ws = wb.Sheets["Ativos"] || wb.Sheets[wb.SheetNames[0]];
    const linhas = window.XLSX.utils.sheet_to_json(ws, { header: 1, raw: true, defval: "" });
    const hi = linhas.findIndex((l) => l.some((c) => norm(c) === "nome") && l.some((c) => norm(c).startsWith("data nasc")));
    if (hi < 0) throw new Error('Não achei as colunas "Nome" e "Data Nasc" na planilha.');
    const cab = linhas[hi].map(norm), iN = cab.indexOf("nome"), iD = cab.findIndex((c) => c.startsWith("data nasc")), iP = cab.findIndex((c) => c === "departamento" || c === "area"), iA = cab.findIndex((c) => c.includes("admiss") || /^(data|dt)\.? ?(de )?adm/.test(c)), iC = cab.findIndex((c) => /^(cargo|funcao)/.test(c)), iS = cab.findIndex((c) => /^(sexo|genero)$/.test(c) || c === "m/f" || c === "sx");
    const dados = [], falhas = [], cargosPl = [], trat = [];
    for (const l of linhas.slice(hi + 1)) {
      const nome = String(l[iN] || "").trim(); if (!nome) continue;
      const nasc = lerNascimento(l[iD]);
      if (!nasc || nasc.mes < 1 || nasc.mes > 12) { falhas.push(nome); continue; }
      const adm = iA >= 0 ? lerData(l[iA]) : "";
      const dep = String(l[iP] || "").trim().replace(/^EXpedição/i, "Expedição").replace(/^Gest[ãa]o de Pessoas$/i, "Recursos Humanos");
      const bonito = nome.toLowerCase().split(" ").map((w) => ["de","da","do","dos","das"].includes(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
      dados.push({ chave: norm(nome), nome: bonito, nome_exibicao: bonito.split(" ")[0], dia: nasc.dia, mes: nasc.mes, departamento: dep, admissao: adm });
      const cg = iC >= 0 ? String(l[iC] || "").trim() : ""; if (cg) cargosPl.push({ chave: norm(nome), cargo: formatarCargo(cg) });
      const sx = iS >= 0 ? norm(l[iS]).charAt(0) : ""; if (sx === "f" || sx === "m") trat.push({ chave: norm(nome), tratamento: sx === "f" ? "ela" : "ele" });
    }
    if (!dados.length) throw new Error("Nenhum colaborador lido.");
    const sai = listaCarregada ? listaGeral.filter((p) => p.ativo && p.origem === "planilha" && !dados.some((d) => d.chave === norm(p.nome))).length : 0;
    if (!confirm(`Atualizar a lista com ${dados.length} colaboradores?\n\nSó nome, dia/mês de nascimento, área, cargo, M/F e data de admissão são enviados (salário, CPF e ano de nascimento ficam no seu computador).\n${sai ? `${sai} pessoa(s) que não estão mais na planilha serão desativadas.` : ""}`)) return;
    const { data, error } = await supabaseClient.rpc("endo_aniv_sincronizar_v2", { p_dados: dados });
    if (error) throw new Error(error.message);
    let nCargos = 0;
    if (cargosPl.length) { const rc = await supabaseClient.rpc("endo_aniv_cargos_sincronizar", { p_dados: cargosPl }); if (rc.error) throw new Error(rc.error.message); nCargos = rc.data || 0; }
    let nTrat = 0;
    if (trat.length) { const rt = await supabaseClient.rpc("endo_aniv_tratamentos_sincronizar", { p_dados: trat }); if (rt.error) throw new Error(rt.error.message); nTrat = rt.data || 0; }
    aviso(`Lista atualizada: <b>${data.processados}</b> colaboradores, <b>${data.desativados}</b> desativado(s).${iA < 0 ? `<br><b>Não achei a coluna de admissão.</b> Colunas da planilha: ${esc(linhas[hi].filter(Boolean).join(", "))}` : `<br>Admissão: <b>${dados.filter((d) => d.admissao).length}</b> de ${dados.length} datas lidas (coluna "${esc(String(linhas[hi][iA]))}").`}${iC >= 0 ? `<br>Cargo: <b>${nCargos}</b> atualizado(s).` : "<br>Coluna de cargo não encontrada (opcional)."}${iS >= 0 ? `<br>Tratamento (M/F): <b>${trat.length}</b> lidos, <b>${nTrat}</b> alterado(s).` : "<br>Coluna de sexo (M/F) não encontrada."}${falhas.length ? `<br>Sem data de nascimento válida: ${esc(falhas.join(", "))}` : ""}`, "ok");
    await carregarMes(); await carregarLista();
  } catch (e) { aviso("Não consegui importar: " + esc(e.message), "erro"); }
}

// ---------- Lista geral ----------
function vincTela() { $("ed-emp-box").style.display = $("ed-vinc").value === "Terceirizado" ? "" : "none"; }
function renderGeral() {
  const q = norm($("busca-geral").value), fm = $("f-mes").value, fd = $("f-dia").value, fv = $("f-vinc").value, a1 = $("f-adm1").value, a2 = $("f-adm2").value, am = $("f-admmes").value;
  const l = listaGeral.filter((p) =>
    (!q || norm(p.nome + " " + (p.departamento || "") + " " + (p.empresa || "")).includes(q)) &&
    (!fm || p.mes === Number(fm)) && (!fd || p.dia === Number(fd)) && (!fv || p.vinculo === fv) &&
    (!am || (p.admissao && Number(p.admissao.slice(5, 7)) === Number(am))) && (!a1 || (p.admissao && p.admissao >= a1)) && (!a2 || (p.admissao && p.admissao <= a2)));
  $("tab-geral").innerHTML = l.map((p) => `<tr style="${p.ativo ? "" : "opacity:.5"}"><td><div style="display:flex;align-items:center;gap:10px">${avatar(p, 34)}<span>${esc(p.nome)}${p.ativo ? "" : " (inativo)"}</span></div></td><td>${esc(p.nome_exibicao)}</td><td>${tratPorId[p.id] === "ela" ? "F" : tratPorId[p.id] === "ele" ? "M" : "—"}</td><td>${p.vinculo === "Terceirizado" ? `Terceirizado${p.empresa ? " · " + esc(p.empresa) : ""}` : "Boxer"}</td><td>${pad(p.dia)}/${pad(p.mes)}</td><td>${dataBR(p.admissao) || "—"}</td><td>${esc(p.departamento || "")}</td><td style="white-space:nowrap"><button class="btn-ic btn-ed" data-editar="${p.id}" title="Editar dados">Editar</button> <button class="btn-ic ${p.ativo ? "btn-des" : ""}" data-ativar="${p.id}" data-para="${p.ativo ? 0 : 1}" title="${p.ativo ? "Desativar (saiu da empresa)" : "Reativar"}">${p.ativo ? "Desativar" : "Reativar"}</button></td></tr>`).join("");
  const ativos = listaGeral.filter((p) => p.ativo), ult = ativos.map((p) => p.admissao).filter(Boolean).sort().pop();
  $("cont-geral").textContent = `${l.length} exibidos · ${ativos.length} ativos · ${ativos.filter((p) => !p.tem_foto).length} sem foto · última admissão na lista: ${ult ? dataBR(ult) : "ainda sem datas (importe a planilha)"}`;
}

// ---------- Eventos ----------
function iniciar() {
  const selMes = $("sel-mes"), selAno = $("sel-ano");
  selMes.innerHTML = MESES.map((m, i) => `<option value="${i + 1}" ${i + 1 === mesSel ? "selected" : ""}>${m}</option>`).join("");
  selAno.innerHTML = [anoSel - 1, anoSel, anoSel + 1, anoSel + 2].map((a) => `<option ${a === anoSel ? "selected" : ""}>${a}</option>`).join("");
  selMes.onchange = () => { mesSel = Number(selMes.value); carregarMes(); };
  selAno.onchange = () => { anoSel = Number(selAno.value); carregarMes(); };
  $("btn-tag").onclick = () => { const h = htmlFolhasTag(pessoasMes, mesSel); mostrarPreview(`<div style="width:210mm">${h}</div>`, 794); };
  $("btn-tag-imp").onclick = () => imprimir(htmlFolhasTag(pessoasMes, mesSel));
  $("btn-mural").onclick = () => mostrarPreview(htmlMural(pessoasMes, mesSel, anoSel), 1240);
  $("btn-mural-imp").onclick = () => imprimir(htmlMural(pessoasMes, mesSel, anoSel), "mural-esc");
  $("btn-cartao").onclick = () => mostrarPreview(htmlCartao(pessoasDoDia(), pad(Number($("sel-dia").value)), mesSel), 1080);
  $("sel-dia").onchange = () => $("btn-cartao").click();
  $("btn-baixar").onclick = baixarCartao;
  $("btn-importar").onclick = importarLista;
  $("btn-fotos").onclick = fotosEmLote;
  $("busca-geral").oninput = renderGeral;
  document.addEventListener("click", async (ev) => {
    const bf = ev.target.closest("[data-foto]"), bn = ev.target.closest("[data-nome]"), ba = ev.target.closest("[data-ativar]"), be = ev.target.closest("[data-editar]");
    if (be) {
      const p = listaGeral.find((x) => x.id === be.dataset.editar); if (!p) return;
      editando = p; $("ed-tit").textContent = "Editar colaborador";
      $("ed-trat").value = tratPorId[p.id] || ""; $("ed-adm").value = p.admissao || ""; $("ed-vinc").value = p.vinculo || "Boxer"; $("ed-emp").value = p.empresa || ""; vincTela();
      $("ed-nome").value = p.nome; $("ed-exib").value = p.nome_exibicao; $("ed-dia").value = p.dia; $("ed-mes").value = p.mes;
      $("ed-dep").value = p.departamento || ""; $("ed-rmfoto").checked = false;
      $("ed-rmfoto").parentElement.style.display = p.tem_foto ? "" : "none";
      $("ed-foto").value = ""; $("ed-prev").innerHTML = avatar(p, 72);
      $("dlg-editar").showModal(); return;
    }
    if (ba) {
      const p = listaGeral.find((x) => x.id === ba.dataset.ativar); if (!p) return;
      const novo = ba.dataset.para === "1";
      if (!confirm(novo ? `Reativar ${p.nome}? Volta a aparecer nas peças.` : `Desativar ${p.nome}? Deixa de aparecer nas peças (cadastro e foto ficam guardados).`)) return;
      const { error } = await supabaseClient.rpc("endo_aniv_ativar", { p_id: p.id, p_ativo: novo });
      if (error) aviso("Erro: " + esc(error.message), "erro"); else { aviso(novo ? "Reativado." : "Desativado.", "ok"); await carregarLista(); await carregarMes(); }
      return;
    }
    if (bf) {
      const [f] = await escolherArquivos("image/*,.heic,.heif", false); if (!f) return;
      aviso(`Enviando a foto ${esc(f.name)}...`);
      try { await salvarFoto(bf.dataset.foto, f); aviso("Foto salva.", "ok"); await carregarMes(); if (listaCarregada) await carregarLista(); } catch (e) { aviso("Erro na foto: " + esc(e.message), "erro"); }
    }
    if (bn) {
      const p = pessoasMes.find((x) => x.id === bn.dataset.nome); if (!p) return;
      const n = prompt("Como o nome deve aparecer nas peças?", p.nome_exibicao); if (n === null || !n.trim()) return;
      const { error } = await supabaseClient.rpc("endo_aniv_atualizar", { p_id: p.id, p_nome_exibicao: n.trim(), p_foto: null, p_remover_foto: false });
      if (error) aviso("Erro: " + esc(error.message), "erro"); else { await carregarMes(); if (listaCarregada) await carregarLista(); }
    }
  });
  $("f-admmes").innerHTML = '<option value="">Todos</option>' + MESES.map((m, i) => `<option value="${i + 1}">${m}</option>`).join("");
  const fm = $("f-mes"); fm.innerHTML = '<option value="">Todos</option>' + MESES.map((m, i) => `<option value="${i + 1}">${m}</option>`).join("");
  $("f-dia").innerHTML = '<option value="">Todos</option>' + Array.from({ length: 31 }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join("");
  ["f-mes", "f-dia", "f-vinc", "f-admmes", "f-adm1", "f-adm2"].forEach((id) => { $(id).onchange = renderGeral; });
  $("f-limpar").onclick = () => { ["f-mes", "f-dia", "f-vinc", "f-admmes", "f-adm1", "f-adm2", "busca-geral"].forEach((id) => { $(id).value = ""; }); renderGeral(); };
  $("ed-vinc").onchange = vincTela;
  $("btn-novo").onclick = async () => {
    if (!listaCarregada) await carregarLista();
    editando = null; $("ed-tit").textContent = "Novo colaborador";
    ["ed-nome", "ed-exib", "ed-dia", "ed-mes", "ed-dep", "ed-adm", "ed-emp"].forEach((id) => { $(id).value = ""; });
    $("ed-vinc").value = "Boxer"; $("ed-trat").value = ""; vincTela(); $("ed-rmfoto").checked = false; $("ed-rmfoto").parentElement.style.display = "none";
    $("ed-foto").value = ""; $("ed-prev").innerHTML = `<span class="av" style="width:72px;height:72px;font-size:28px">+</span>`;
    $("dlg-editar").showModal();
  };
  $("ed-cancelar").onclick = () => $("dlg-editar").close();
  $("ed-foto").onchange = () => {
    const f = $("ed-foto").files[0]; if (!f) return;
    if (/heic|heif/i.test(f.type) || /\.(heic|heif)$/i.test(f.name)) { $("ed-prev").innerHTML = `<span class="av" style="width:72px;height:72px;font-size:11px;text-align:center">${esc(f.name.slice(0, 14))}</span>`; return; }
    $("ed-prev").innerHTML = `<img class="av" style="width:72px;height:72px" src="${URL.createObjectURL(f)}" alt="">`;
    $("ed-rmfoto").checked = false;
  };
  $("form-editar").onsubmit = async (ev) => {
    ev.preventDefault();
    const nome = $("ed-nome").value.trim(), vinc = $("ed-vinc").value;
    if (!editando) {
      if (listaGeral.some((x) => norm(x.nome) === norm(nome))) { alert("Já existe alguém com esse nome na lista."); return; }
      const r = await supabaseClient.rpc("endo_aniv_criar", { p_chave: norm(nome), p_nome: nome, p_nome_exibicao: $("ed-exib").value.trim(), p_dia: Number($("ed-dia").value), p_mes: Number($("ed-mes").value), p_departamento: $("ed-dep").value.trim(), p_admissao: $("ed-adm").value || null, p_vinculo: vinc, p_empresa: $("ed-emp").value.trim() });
      $("dlg-editar").close();
      if (r.error) { aviso("Erro ao incluir: " + esc(r.error.message), "erro"); return; }
      const arq = $("ed-foto").files[0]; let msgF = "";
      if ($("ed-trat").value) await supabaseClient.rpc("endo_aniv_tratamento_definir", { p_id: r.data, p_tratamento: $("ed-trat").value });
      if (arq) { try { aviso("Enviando a foto..."); await salvarFoto(r.data, arq); } catch (e) { msgF = " Mas a foto não foi enviada: " + esc(e.message); } }
      aviso("Colaborador incluído." + msgF, msgF ? "erro" : "ok"); await carregarLista(); await carregarMes(); return;
    }
    const { error } = await supabaseClient.rpc("endo_aniv_editar_v2", { p_id: editando.id, p_chave: norm(nome), p_nome: nome, p_nome_exibicao: $("ed-exib").value.trim(), p_dia: Number($("ed-dia").value), p_mes: Number($("ed-mes").value), p_departamento: $("ed-dep").value.trim(), p_remover_foto: $("ed-rmfoto").checked, p_admissao: $("ed-adm").value || null, p_vinculo: vinc, p_empresa: $("ed-emp").value.trim() });
    const arq = $("ed-foto").files[0]; const idEd = editando.id; $("dlg-editar").close();
    if (error) { aviso("Erro ao salvar: " + esc(error.message), "erro"); return; }
    let msgF = "";
    await supabaseClient.rpc("endo_aniv_tratamento_definir", { p_id: idEd, p_tratamento: $("ed-trat").value });
    if (arq) { try { aviso("Enviando a foto..."); await salvarFoto(idEd, arq); } catch (e) { msgF = " Mas a foto não foi enviada: " + esc(e.message); } }
    aviso("Dados salvos." + msgF, msgF ? "erro" : "ok"); await carregarLista(); await carregarMes();
  };
  carregarMes(); carregarLista();
}
document.addEventListener("DOMContentLoaded", () => { if (typeof mostrarAvisoConfiguracao === "function") mostrarAvisoConfiguracao(); iniciar(); });
