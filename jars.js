// ===== N&J Budget — Potes =====
// Um pote por categoria do dia a dia (needs, wants e caixinha). O nivel e quanto ainda sobra no mes.

const JAR_COLORS = ['#bfd8c4','#ecd9ae','#bdd0ea','#d3c8e8','#b9dcdc','#e6cfdc','#d5d9b0','#cbd2de'];
const JAR_BY_CAT = { 30:0, 31:1, 40:5, 42:4, 43:2, 44:3, 60:6 };   // cor fixa por categoria
const JAR_LOW = '#eba798';
const JAR_PATH = 'M22 18H78Q78 24 84 29Q92 36 92 48V120Q92 136 76 136H24Q8 136 8 120V48Q8 36 16 29Q22 24 22 18Z';

function jarList() {
  const order = { needs:0, wants:1, provision:2 };
  return md().budget.filter(b => b.type in order && (+b.budget > 0 || spentForCat(b.id) > 0))
    .sort((x,y) => order[x.type] - order[y.type])
    .map(b => {
      const spent = spentForCat(b.id);
      let total = +b.budget||0;
      if (b.type === 'provision') total += caixinhaUntil(currentMonth).anterior;   // a caixinha acumula de um mes para outro
      return { b, total, left: total - spent };
    });
}
function jarSvg(j, i) {   // categoria nova, sem cor fixa, usa a neutra (7)
  const pct = j.total > 0 ? clamp(j.left / j.total, 0, 1) : 0, low = pct < 0.15;
  const color = low ? JAR_LOW : JAR_COLORS[JAR_BY_CAT[j.b.id] ?? 7];
  const y = 136 - 108 * pct;
  return `<svg viewBox="0 0 100 140" aria-hidden="true"><clipPath id="jar${i}"><path d="${JAR_PATH}"/></clipPath>
    <path d="${JAR_PATH}" fill="#fff"/><rect clip-path="url(#jar${i})" x="0" y="${y.toFixed(1)}" width="100" height="140" fill="${color}"/>
    <path d="${JAR_PATH}" class="jar-line" fill="none"/><rect x="19" y="8" width="62" height="10" rx="3" class="jar-line" fill="${color}"/></svg>`;
}
function renderJars() {
  document.getElementById('ov-jars').innerHTML = jarList().map((j,i) => {
    const over = j.left < 0, low = j.total <= 0 || j.left / j.total < 0.15;
    return `<button type="button" class="jar${low?' low':''}" onclick="openCatTx(${j.b.id})" aria-label="${esc(j.b.name)}: ${over?'passou':'sobram'} ${fmt(j.left)} de ${fmt(j.total)}. Ver gastos">
      ${jarSvg(j,i)}<strong>${over?'−':''}${fmt(j.left)}</strong><span>${esc(j.b.name.replace(/^Allowance /,''))}</span></button>`;
  }).join('');
}
