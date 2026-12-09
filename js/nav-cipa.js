// Atalhos rápidos entre as telas da CIPA (mesmos botões do Cronograma)
(function () {
  const itens = [
    ["📋 Cronograma geral", "calendario.html", "cronograma"],
    ["📅 Reuniões mensais", "calendario.html?aba=reunioes", "reunioes"],
    ["📝 Reunião e ATA", "reuniao.html", ""],
    ["✅ Plano de Ação", "plano-acao.html", ""],
    ["🗓️ Campanhas e eleição", "calendario.html?aba=eventos", "eventos"],
    ["💰 Custo", "calendario.html?aba=investimento", "investimento"],
  ];
  document.addEventListener("DOMContentLoaded", () => {
    const cont = document.querySelector(".container");
    if (!cont || document.querySelector(".nav-cipa") || document.querySelector(".tabs .tab-link")) return;
    const arq = location.pathname.split("/").pop() || "index.html";
    const nav = document.createElement("nav");
    nav.className = "nav-cipa";
    nav.innerHTML = itens.map(([t, h]) => `<a href="${h}" class="${h.split("?")[0] === arq && !h.includes("?") && h !== "calendario.html" ? "atual" : ""}">${t}</a>`).join("");
    cont.insertBefore(nav, cont.firstChild);
  });
})();
