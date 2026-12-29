// ===== N&J Budget — Troca de mes =====
// Todo <div class="month-nav"> vira ‹ Dez 2026 ›. As setas mudam um mes; o nome abre a grade do ano.

let monthPopYear = null;   // ano aberto na grade; null = fechada

// O ano seguinte aparece sozinho em dezembro
function lastMonthKey() {
  const now = new Date();
  const y = Math.max(2027, now.getFullYear() + (now.getMonth()===11?1:0), monthYear(currentMonth), ...Object.keys(data).map(k => monthYear(+k)));
  return (y - BASE_YEAR) * 12 + 11;
}
function stepMonth(d) { changeMonth(currentMonth + d); }

function syncMonthSelectors() {
  document.querySelectorAll('.month-nav').forEach(el => {
    if (!el.firstChild) el.innerHTML = `
      <button type="button" class="mn-arrow" aria-label="Mês anterior" onclick="stepMonth(-1)">‹</button>
      <button type="button" class="mn-label" aria-haspopup="dialog" onclick="toggleMonthPop(this)"></button>
      <button type="button" class="mn-arrow" aria-label="Próximo mês" onclick="stepMonth(1)">›</button>`;
    const [prev, label, next] = el.children;
    label.textContent = monthShort(currentMonth);
    label.setAttribute('aria-label', `Mês aberto: ${monthLong(currentMonth)}. Escolher outro`);
    prev.disabled = currentMonth <= 0; next.disabled = currentMonth >= lastMonthKey();
  });
  const lbl = document.getElementById('month-label');
  if (lbl) lbl.textContent = monthShort(currentMonth);
}

function toggleMonthPop(btn) {
  if (monthPopYear !== null) { closeMonthPop(); return; }
  monthPopYear = monthYear(currentMonth);
  const el = document.createElement('div');
  el.id = 'month-pop'; el.setAttribute('role','dialog'); el.setAttribute('aria-label','Escolher mês');
  document.body.appendChild(el);
  renderMonthPop();
  // Logo abaixo do botao, sem sair da tela
  const r = btn.getBoundingClientRect(), w = el.offsetWidth;
  el.style.top = r.bottom + 6 + 'px';
  el.style.left = Math.max(12, Math.min(r.left + r.width/2 - w/2, document.documentElement.clientWidth - w - 12)) + 'px';
  el._btn = btn;
  (el.querySelector('.on') || el.querySelector('button')).focus({ preventScroll:true });
}
function closeMonthPop(refocus) {
  const el = document.getElementById('month-pop'); monthPopYear = null;
  if (el) { el.remove(); if (refocus) el._btn.focus({ preventScroll:true }); }
}
function stepPopYear(d) { monthPopYear += d; renderMonthPop(); }
function pickMonth(mk) { closeMonthPop(true); if (mk !== currentMonth) changeMonth(mk); }

function renderMonthPop() {
  const real = monthKeyOf(new Date()), first = (monthPopYear - BASE_YEAR) * 12;
  document.getElementById('month-pop').innerHTML = `
    <div class="mp-head">
      <button type="button" class="mn-arrow" aria-label="Ano anterior" onclick="stepPopYear(-1)"${first <= 0?' disabled':''}>‹</button>
      <strong>${monthPopYear}</strong>
      <button type="button" class="mn-arrow" aria-label="Próximo ano" onclick="stepPopYear(1)"${first + 11 >= lastMonthKey()?' disabled':''}>›</button>
    </div>
    <div class="mp-grid">${MONTHS.map((m,i) => { const mk = first + i;
      return `<button type="button" class="${mk===currentMonth?'on':''}${mk===real?' now':''}${data[mk]?'':' none'}" aria-label="${m} ${monthPopYear}"${mk===currentMonth?' aria-current="true"':''} onclick="pickMonth(${mk})">${m.slice(0,3)}</button>`; }).join('')}</div>
    ${currentMonth !== real ? `<button type="button" class="mp-today" onclick="pickMonth(${real})">Ir para o mês atual</button>` : ''}`;
}
// pointerdown roda antes do clique, entao trocar o conteudo da grade nao a fecha
document.addEventListener('pointerdown', e => { if (monthPopYear !== null && !e.target.closest('#month-pop, .mn-label')) closeMonthPop(); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && monthPopYear !== null) closeMonthPop(true); });
window.addEventListener('scroll', () => { if (monthPopYear !== null) closeMonthPop(); }, { passive:true });
