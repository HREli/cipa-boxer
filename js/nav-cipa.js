// Atalhos rápidos entre as telas da CIPA (mesmos botões do Cronograma)
(function () {
  const itens = [
    ["📋 Cronograma geral", "calendario.html", "cronograma"],
    ["📅 Reunião Ordinária", "reuniao.html?tipo=Ordinária", ""],
    ["⚡ Reunião Extraordinária", "reuniao.html?tipo=Extraordinária", ""],
    ["💬 DQS", "dqs.html", ""],
    ["🗳️ Eleição da CIPA", "eleicao.html", ""],
    ["📣 Campanha", "calendario.html?aba=eventos", "eventos"],
    ["🎉 Endomarketing", "endomarketing.html", ""],
    ["🦺 SIPAT", "sipat.html", ""],
    ["🚑 Investigação de Acidentes", "acidentes.html", ""],
    ["🔎 Inspeção de EPI / Ergonomia", "inspecoes.html", ""],
    ["✅ Plano de Ação", "plano-acao.html", ""],
    ["💰 Custo", "calendario.html?aba=investimento", "investimento"],
  ];
  document.addEventListener("DOMContentLoaded", () => {
    const cont = document.querySelector(".container");
    if (!cont || document.querySelector(".nav-cipa") || document.querySelector(".tabs .tab-link")) return;
    const arq = location.pathname.split("/").pop() || "index.html";
    const nav = document.createElement("nav");
    nav.className = "nav-cipa";
    nav.innerHTML = itens.map(([t, h]) => `<a href="${h}" class="${(h.split("?")[0] === arq && (!h.includes("?") ? h !== "calendario.html" : h.split("?")[1].startsWith("tipo=") ? decodeURIComponent(location.search).includes(decodeURIComponent(h.split("?")[1])) || (!location.search.includes("tipo=") && h.includes("Ordinária")) : false)) ? "atual" : ""}">${t}</a>`).join("");
    cont.insertBefore(nav, cont.firstChild);
  });
})();
