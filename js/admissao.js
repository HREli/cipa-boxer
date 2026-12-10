// Admissão: cartão de boas-vindas para novos colaboradores (nome, cargo, área e foto).
const $ = (id) => document.getElementById(id);
const pad = (n) => String(n).padStart(2, "0");
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const dataBR = (iso) => { const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : ""; };
const isoHoje = (dias) => { const d = new Date(); d.setDate(d.getDate() - (dias || 0)); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

// Texto do cartão: troque aqui para mudar a mensagem.
// Texto do cartão: troque aqui para mudar a mensagem (tr = "ela" ou "ele").
const FINAL = { ela: "Seja muito bem-vinda à Boxer! 💙", ele: "Seja muito bem-vindo à Boxer! 💙" };
const ASSINA = "Recursos Humanos";

let lista = [], fotos = {}, cargos = {}, gestores = {}, trats = {}, editando = null, selecionada = null;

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
const iniciais = (n) => String(n || "?").trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase();
const avatar = (p, px) => fotos[p.id]
  ? `<img class="av" style="width:${px}px;height:${px}px" src="${fotos[p.id]}" alt="">`
  : `<span class="av" style="width:${px}px;height:${px}px;font-size:${Math.round(px / 2.6)}px">${esc(iniciais(p.nome_exibicao || p.nome))}</span>`;
const areaDe = (p) => p.vinculo === "Terceirizado" ? (p.empresa ? `${p.empresa} · Terceirizado(a)` : "Terceirizado(a)") : (p.departamento || "");

function aviso(msg, tipo) {
  const el = $("aviso-adm");
  el.style.display = msg ? "" : "none";
  el.style.borderLeftColor = tipo === "erro" ? "#dc2626" : tipo === "ok" ? "#16a34a" : "#d99a00";
  el.innerHTML = msg;
}

async function carregar() {
  const r = await supabaseClient.rpc("endo_aniv_lista_v2");
  if (r.error) { aviso("Não consegui carregar a lista: " + esc(r.error.message), "erro"); return; }
  lista = (r.data || []).filter((p) => p.ativo);
  if (!$("a-dia").value) { const u = lista.map((p) => p.admissao).filter(Boolean).sort().pop(); if (u) $("a-dia").value = u; }
  render();
  const f = await supabaseClient.rpc("endo_aniv_fotos");
  if (!f.error) { fotos = {}; (f.data || []).forEach((x) => { fotos[x.id] = x.foto; }); }
  const c = await supabaseClient.rpc("endo_aniv_cargos");
  if (!c.error) { cargos = {}; (c.data || []).forEach((x) => { cargos[x.id] = formatarCargo(x.cargo); }); }
  const g = await supabaseClient.rpc("endo_aniv_gestores");
  if (!g.error) { gestores = {}; (g.data || []).forEach((x) => { gestores[x.id] = x.gestor; }); }
  const t = await supabaseClient.rpc("endo_aniv_tratamentos");
  if (!t.error) { trats = {}; (t.data || []).forEach((x) => { trats[x.id] = x.tratamento; }); }
  render();
}

function render() {
  const de = $("a-de").value, ate = $("a-ate").value, q = norm($("a-busca").value);
  const l = lista.filter((p) =>
    (!de || (p.admissao && p.admissao >= de)) && (!ate || (p.admissao && p.admissao <= ate)) &&
    (!q || norm(p.nome + " " + (cargos[p.id] || "") + " " + areaDe(p)).includes(q)))
    .sort((a, b) => String(b.admissao || "").localeCompare(String(a.admissao || "")));
  $("a-tab").innerHTML = l.length ? l.map((p) => `<tr>
    <td><div class="adm-nome">${avatar(p, 40)}<span>${esc(p.nome)}</span></div></td>
    <td>${esc(cargos[p.id] || "—")}</td><td>${esc(areaDe(p) || "—")}</td><td>${dataBR(p.admissao) || "—"}</td>
    <td style="white-space:nowrap"><button class="btn-ic btn-ed" data-cartao="${p.id}">Cartão de boas-vindas</button> <button class="btn-ic" data-editar="${p.id}">Editar</button></td></tr>`).join("")
    : `<tr><td colspan="5" class="text-muted">Ninguém com admissão nesse período. Se a planilha ainda não foi importada, importe em Aniversariantes › Atualizar lista de colaboradores.</td></tr>`;
  const sem = l.filter((p) => !fotos[p.id]).length;
  $("a-cont").textContent = `${l.length} pessoa(s) · ${sem} sem foto`;
}

// ---------- Cartão ----------
function htmlBoasVindas(p) {
  const nome = p.nome_exibicao || p.nome, cargo = cargos[p.id] || "", gestor = gestores[p.id] || "", area = areaDe(p), tr = trats[p.id] === "ela" ? "ela" : "ele";
  const im = fotos[p.id] ? `<img src="${fotos[p.id]}" alt="">` : `<span>${esc(iniciais(nome))}</span>`;
  const b = (t) => `<b>${esc(t)}</b>`;
  const primeiro = String(nome).trim().split(/\s+/)[0];
  let corpo = `É com alegria que recebemos ${b(nome)}, que passa a integrar nosso time`;
  if (area) corpo += p.vinculo === "Terceirizado" ? `, pela ${b(p.empresa || "empresa parceira")}` : ` de ${b(area)}`;
  if (cargo) corpo += ` como ${b(cargo)}`;
  if (gestor) corpo += `, sob a gestão de ${b(gestor)}`;
  corpo += ".";
  return `<div class="bv">
    <svg class="fundo" width="1080" height="1080" viewBox="0 0 1080 1080"><path d="M0 0H1080V300C860 400 640 330 460 370C300 405 140 420 0 360Z" fill="#1d327b"/><circle cx="60" cy="40" r="150" fill="#25bbee" opacity=".18"/><path d="M0 1080V1030C220 990 420 1070 640 1030C820 1000 960 1010 1080 1040V1080Z" fill="#1d327b"/><path d="M0 1080V1060C300 1030 600 1075 1080 1050V1080Z" fill="#25bbee"/></svg>
    <img class="lg" src="assets/aniv/logo-branco-crop.svg" alt="Boxer">
    <h1>Boas-<br><span>vindas!</span></h1><div class="f">${im}</div>
    <div class="id"><div class="n">${esc(nome)}</div>${cargo ? `<div class="c">${esc(cargo)}</div>` : ""}<div class="a">${esc(area)}</div></div>
    <div class="card"><p class="in">Hoje damos as boas-vindas a ${b(nome)}!</p><p>${corpo}</p><p>${esc(primeiro)}, desejamos que essa nova jornada seja repleta de aprendizado, crescimento e grandes conquistas. Conte conosco para apoiar você nessa trajetória!</p><p class="fim">${esc(FINAL[tr])}</p><div class="as">${esc(ASSINA)}</div></div></div>`;
}
// Cartão para 2 a 4 pessoas admitidas no mesmo dia
function htmlBoasVindasVarios(ps) {
  const n = ps.length, w = 984 / n, sz = { 2: 240, 3: 210, 4: 180 }[n], fn = { 2: 34, 3: 30, 4: 26 }[n];
  const todasEla = ps.every((p) => trats[p.id] === "ela");
  const nomes = ps.map((p) => p.nome_exibicao || p.nome), b = (t) => `<b>${esc(t)}</b>`;
  const lista = nomes.length > 1 ? nomes.slice(0, -1).map(b).join(", ") + " e " + b(nomes[nomes.length - 1]) : b(nomes[0]);
  const tiles = ps.map((p, k) => {
    const nm = nomes[k], im = fotos[p.id] ? `<img src="${fotos[p.id]}" alt="">` : `<span>${esc(iniciais(nm))}</span>`;
    return `<div class="t" style="left:${48 + w * k}px;width:${w}px"><div class="f" style="width:${sz}px;height:${sz}px;font-size:${Math.round(sz / 3)}px">${im}</div><div class="n" style="font-size:${fn}px">${esc(nm)}</div>${cargos[p.id] ? `<div class="c">${esc(cargos[p.id])}</div>` : ""}<div class="a">${esc(areaDe(p))}</div></div>`;
  }).join("");
  return `<div class="bv bvm">
    <svg class="fundo" width="1080" height="1080" viewBox="0 0 1080 1080"><path d="M0 0H1080V290C860 370 640 310 460 340C300 370 140 385 0 335Z" fill="#1d327b"/><circle cx="60" cy="30" r="140" fill="#25bbee" opacity=".18"/><path d="M0 1080V1030C220 990 420 1070 640 1030C820 1000 960 1010 1080 1040V1080Z" fill="#1d327b"/><path d="M0 1080V1060C300 1030 600 1075 1080 1050V1080Z" fill="#25bbee"/></svg>
    <img class="lg" src="assets/aniv/logo-branco-crop.svg" alt="Boxer"><h1>Boas-<br><span>vindas!</span></h1>${tiles}
    <div class="card"><p class="in">Hoje damos as boas-vindas a ${lista}!</p><p>É com alegria que recebemos ${todasEla ? "as nossas novas integrantes" : "os nossos novos integrantes"}, que passam a fazer parte do time Boxer.</p><p>Desejamos que essa nova jornada seja repleta de aprendizado, crescimento e grandes conquistas. Conte conosco para apoiar vocês nessa trajetória!</p><p class="fim">${todasEla ? "Sejam muito bem-vindas à Boxer! 💙" : "Sejam muito bem-vindos à Boxer! 💙"}</p><div class="as">${esc(ASSINA)}</div></div></div>`;
}
// Divide o grupo do dia em cartões de até 4 pessoas
function dividir(ps) { const q = Math.ceil(ps.length / 4), base = Math.floor(ps.length / q); let extra = ps.length % q, ini = 0; const r = []; for (let k = 0; k < q; k++) { const t = base + (extra-- > 0 ? 1 : 0); r.push(ps.slice(ini, ini + t)); ini += t; } return r; }
function htmlGrupo(g) { return g.length === 1 ? htmlBoasVindas(g[0]) : htmlBoasVindasVarios(g); }

let cartoes = []; // [{html, arquivo}]
function mostrarGrupo(ps) {
  const sem = ps.filter((p) => !trats[p.id]);
  if (sem.length) { aviso("Defina o <b>Tratamento</b> (Ele / Ela) de " + sem.map((p) => esc(p.nome_exibicao || p.nome)).join(", ") + " em Editar antes de gerar o cartão. Ele é preenchido sozinho na importação da planilha quando a coluna M/F existe.", "erro"); return; }
  const grupos = dividir(ps);
  cartoes = grupos.map((g, k) => ({ html: htmlGrupo(g), arquivo: `Boas-vindas ${g.map((p) => p.nome_exibicao || p.nome).join(" e ")}${grupos.length > 1 ? " (" + (k + 1) + ")" : ""}.png` }));
  const area = $("a-preview"); area.innerHTML = cartoes.map((c) => `<div class="escala-wrap" style="margin-bottom:16px"><div class="escala">${c.html}</div></div>`).join("");
  const disp = Math.min(area.clientWidth - 4, 560), sc = Math.min(1, disp / 1080);
  area.querySelectorAll(".escala-wrap").forEach((wrap) => { const e = wrap.firstChild; e.style.transform = `scale(${sc})`; e.style.transformOrigin = "top left"; wrap.style.width = Math.round(1080 * sc) + "px"; wrap.style.height = Math.round(1080 * sc) + "px"; });
  $("a-acoes").style.display = "";
  const faltam = ps.filter((p) => !cargos[p.id]).length + (ps.length === 1 && !gestores[ps[0].id] ? 1 : 0);
  aviso(faltam ? "Faltam cargo ou gestor? Clique em Editar para preencher; o cartão sai sem o trecho que estiver vazio." : "");
}
function mostrarCartao(p) { mostrarGrupo([p]); }
function mostrarDia() {
  const d = $("a-dia").value; if (!d) return;
  const ps = lista.filter((p) => p.admissao === d);
  if (!ps.length) { aviso("Ninguém com admissão em " + dataBR(d) + ".", ""); $("a-preview").innerHTML = ""; $("a-acoes").style.display = "none"; cartoes = []; return; }
  mostrarGrupo(ps);
}
async function baixar() {
  if (!cartoes.length) return;
  try {
    if (!window.html2canvas) throw new Error("A biblioteca de imagem não carregou. Verifique a internet.");
    await document.fonts.ready;
    for (const c of cartoes) {
      const host = document.createElement("div");
      host.style.cssText = "position:fixed;left:-3000px;top:0"; host.innerHTML = c.html; document.body.appendChild(host);
      try {
        const cv = await window.html2canvas(host.firstElementChild, { width: 1080, height: 1080, scale: 1, backgroundColor: "#ffffff", useCORS: true });
        const a = document.createElement("a"); a.href = cv.toDataURL("image/png"); a.download = c.arquivo; a.click();
      } finally { host.remove(); }
      await new Promise((r) => setTimeout(r, 400));
    }
  } catch (e) { aviso("Não consegui gerar a imagem: " + esc(e.message), "erro"); }
}

// ---------- Foto ----------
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
  const sy = bmp.height > bmp.width ? Math.round((bmp.height - lado) * 0.12) : 0;
  const cv = document.createElement("canvas"); cv.width = cv.height = 480;
  cv.getContext("2d").drawImage(bmp, sx, sy, lado, lado, 0, 0, 480, 480);
  return cv.toDataURL("image/jpeg", 0.82);
}

function porMes() {
  const m = Number($("a-mes").value), a = Number($("a-ano").value);
  if (!m || !a) return;
  const ult = new Date(a, m, 0).getDate();
  $("a-de").value = `${a}-${pad(m)}-01`; $("a-ate").value = `${a}-${pad(m)}-${pad(ult)}`; render();
}
function iniciar() {
  const ha = new Date().getFullYear(); $("a-ano").innerHTML = [ha - 3, ha - 2, ha - 1, ha, ha + 1].map((y) => `<option ${y === ha ? "selected" : ""}>${y}</option>`).join("");
  $("a-mes").onchange = porMes; $("a-ano").onchange = porMes;
  $("a-de").value = isoHoje(60); $("a-ate").value = isoHoje(0);
  ["a-de", "a-ate"].forEach((id) => { $(id).onchange = render; });
  $("a-busca").oninput = render;
  $("a-60").onclick = () => { $("a-mes").value = ""; $("a-de").value = isoHoje(60); $("a-ate").value = isoHoje(0); render(); };
  $("a-todos").onclick = () => { $("a-mes").value = ""; $("a-de").value = ""; $("a-ate").value = ""; render(); };
  $("a-baixar").onclick = baixar;
  $("a-dia").onchange = mostrarDia; $("a-ver").onclick = mostrarDia;
  $("a-cancelar").onclick = () => $("a-dlg").close();
  document.addEventListener("click", (ev) => {
    const bc = ev.target.closest("[data-cartao]"), be = ev.target.closest("[data-editar]");
    if (bc) { const p = lista.find((x) => x.id === bc.dataset.cartao); if (p) { mostrarCartao(p); $("a-preview").scrollIntoView({ behavior: "smooth", block: "start" }); } }
    if (be) {
      const p = lista.find((x) => x.id === be.dataset.editar); if (!p) return;
      editando = p; $("a-dlg-tit").textContent = "Editar " + (p.nome_exibicao || p.nome);
      $("a-exib").value = p.nome_exibicao || ""; $("a-cargo").value = cargos[p.id] || ""; $("a-gestor").value = gestores[p.id] || ""; $("a-trat").value = trats[p.id] || ""; $("a-foto").value = "";
      $("a-prev").innerHTML = avatar(p, 72); $("a-dlg").showModal();
    }
  });
  $("a-foto").onchange = () => {
    const f = $("a-foto").files[0]; if (!f) return;
    if (/heic|heif/i.test(f.type) || /\.(heic|heif)$/i.test(f.name)) { $("a-prev").innerHTML = `<span class="av" style="width:72px;height:72px;font-size:11px;text-align:center">${esc(f.name.slice(0, 14))}</span>`; return; }
    $("a-prev").innerHTML = `<img class="av" style="width:72px;height:72px" src="${URL.createObjectURL(f)}" alt="">`;
  };
  $("a-form").onsubmit = async (ev) => {
    ev.preventDefault(); if (!editando) return;
    const p = editando, arq = $("a-foto").files[0]; $("a-dlg").close(); aviso("Salvando...");
    try {
      let foto = null;
      if (arq) foto = await arquivoParaFoto(arq);
      let r = await supabaseClient.rpc("endo_aniv_atualizar", { p_id: p.id, p_nome_exibicao: $("a-exib").value.trim() || null, p_foto: foto, p_remover_foto: false });
      if (r.error) throw new Error(r.error.message);
      r = await supabaseClient.rpc("endo_aniv_cargo_definir", { p_id: p.id, p_cargo: $("a-cargo").value.trim() });
      if (r.error) throw new Error(r.error.message);
      r = await supabaseClient.rpc("endo_aniv_gestor_definir", { p_id: p.id, p_gestor: $("a-gestor").value.trim() });
      if (r.error) throw new Error(r.error.message);
      r = await supabaseClient.rpc("endo_aniv_tratamento_definir", { p_id: p.id, p_tratamento: $("a-trat").value });
      if (r.error) throw new Error(r.error.message);
      aviso("Dados salvos.", "ok"); await carregar();
      if (selecionada && selecionada.id === p.id) mostrarCartao(lista.find((x) => x.id === p.id));
    } catch (e) { aviso("Erro ao salvar: " + esc(e.message), "erro"); }
  };
  carregar();
}
document.addEventListener("DOMContentLoaded", () => { if (typeof mostrarAvisoConfiguracao === "function") mostrarAvisoConfiguracao(); iniciar(); });
