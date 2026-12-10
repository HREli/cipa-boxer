// Admissão: cartão de boas-vindas para novos colaboradores (nome, cargo, área e foto).
const $ = (id) => document.getElementById(id);
const pad = (n) => String(n).padStart(2, "0");
const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const dataBR = (iso) => { const m = String(iso || "").match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : ""; };
const isoHoje = (dias) => { const d = new Date(); d.setDate(d.getDate() - (dias || 0)); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

// Texto do cartão: troque aqui para mudar a mensagem.
// Textos do cartão (ela = feminino, ele = masculino). Troque aqui para mudar a mensagem.
const TEXTO = {
  ela: ["Contamos com todos para recebê-la com carinho e contribuir para que sua integração seja uma experiência positiva.", "Desejamos muito sucesso nessa nova etapa, repleta de aprendizados, conquistas e boas experiências!"],
  ele: ["Contamos com todos para recebê-lo com carinho e contribuir para que sua integração seja uma experiência positiva.", "Desejamos muito sucesso nessa nova etapa, repleta de aprendizados, conquistas e boas experiências!"],
};
const FINAL = { ela: "Seja muito bem-vinda ao time Boxer! 💙", ele: "Seja muito bem-vindo ao time Boxer! 💙" };
const ASSINA = "RH | Gestão de Pessoas";

let lista = [], fotos = {}, cargos = {}, gestores = {}, trats = {}, editando = null, selecionada = null;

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
  render();
  const f = await supabaseClient.rpc("endo_aniv_fotos");
  if (!f.error) { fotos = {}; (f.data || []).forEach((x) => { fotos[x.id] = x.foto; }); }
  const c = await supabaseClient.rpc("endo_aniv_cargos");
  if (!c.error) { cargos = {}; (c.data || []).forEach((x) => { cargos[x.id] = x.cargo; }); }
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
  let intro = `Hoje damos as boas-vindas a ${b(nome)}, que passa a integrar nosso time`;
  if (area) intro += p.vinculo === "Terceirizado" ? `, pela ${b(p.empresa || "empresa parceira")}` : ` de ${b(area)}`;
  if (cargo) intro += `, atuando como ${b(cargo)}`;
  if (gestor) intro += `, sob a gestão de ${b(gestor)}`;
  intro += ".";
  return `<div class="bv">
    <svg class="fundo" width="1080" height="1080" viewBox="0 0 1080 1080"><path d="M0 0H1080V300C860 400 640 330 460 370C300 405 140 420 0 360Z" fill="#1d327b"/><circle cx="60" cy="40" r="150" fill="#25bbee" opacity=".18"/><path d="M0 1080V1030C220 990 420 1070 640 1030C820 1000 960 1010 1080 1040V1080Z" fill="#1d327b"/><path d="M0 1080V1060C300 1030 600 1075 1080 1050V1080Z" fill="#25bbee"/></svg>
    <img class="lg" src="assets/aniv/logo-branco-crop.svg" alt="Boxer">
    <h1>Boas-<br><span>vindas!</span></h1><div class="f">${im}</div>
    <div class="id"><div class="n">${esc(nome)}</div>${cargo ? `<div class="c">${esc(cargo)}</div>` : ""}<div class="a">${esc(area)}</div></div>
    <div class="card"><p class="in">${intro}</p>${TEXTO[tr].map((t) => `<p>${esc(t)}</p>`).join("")}<p class="fim">${esc(FINAL[tr])}</p><div class="as"><i></i>${esc(ASSINA)}</div></div></div>`;
}
function mostrarCartao(p) {
  if (!trats[p.id]) { aviso("Defina o <b>Tratamento</b> (Ele / Ela) de " + esc(p.nome_exibicao || p.nome) + " em Editar antes de gerar o cartão. Ele é preenchido sozinho na importação da planilha quando a coluna M/F existe.", "erro"); return; }
  selecionada = p;
  const area = $("a-preview");
  area.innerHTML = `<div class="escala-wrap"><div class="escala">${htmlBoasVindas(p)}</div></div>`;
  const wrap = area.firstChild, e = wrap.firstChild, disp = Math.min(area.clientWidth - 4, 560), s = Math.min(1, disp / 1080);
  e.style.transform = `scale(${s})`; e.style.transformOrigin = "top left";
  wrap.style.width = Math.round(1080 * s) + "px"; wrap.style.height = Math.round(1080 * s) + "px";
  $("a-acoes").style.display = "";
  if (!cargos[p.id] || !gestores[p.id]) aviso("Faltam cargo ou gestor? Clique em Editar para preencher; o cartão sai sem o trecho que estiver vazio.", "");
}
async function baixar() {
  if (!selecionada) return;
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-3000px;top:0";
  host.innerHTML = htmlBoasVindas(selecionada);
  document.body.appendChild(host);
  try {
    if (!window.html2canvas) throw new Error("A biblioteca de imagem não carregou. Verifique a internet.");
    await document.fonts.ready;
    const c = await window.html2canvas(host.firstElementChild, { width: 1080, height: 1080, scale: 1, backgroundColor: "#ffffff", useCORS: true });
    const a = document.createElement("a");
    a.href = c.toDataURL("image/png"); a.download = `Boas-vindas ${selecionada.nome_exibicao || selecionada.nome}.png`; a.click();
  } catch (e) { aviso("Não consegui gerar a imagem: " + esc(e.message), "erro"); }
  host.remove();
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

function iniciar() {
  $("a-de").value = isoHoje(60); $("a-ate").value = isoHoje(0);
  ["a-de", "a-ate"].forEach((id) => { $(id).onchange = render; });
  $("a-busca").oninput = render;
  $("a-60").onclick = () => { $("a-de").value = isoHoje(60); $("a-ate").value = isoHoje(0); render(); };
  $("a-todos").onclick = () => { $("a-de").value = ""; $("a-ate").value = ""; render(); };
  $("a-baixar").onclick = baixar;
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
