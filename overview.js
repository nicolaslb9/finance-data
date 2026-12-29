// ===== N&J Budget — Visao Geral =====
// De cima para baixo: quanto ainda da para gastar, o que pede atencao, contas do mes. Analises ficam em blocos que abrem com um toque.

function renderOverview() {
  const bills = monthBills(currentMonth), transfers = monthTransfers(currentMonth);
  renderHero(bills, transfers);
  renderAttention();
  renderBills(bills, transfers);
  document.getElementById('sum-networth').textContent = fmt(savings.wallets.reduce((s,w) => s + (+w.amount||0), 0));
}

// Livre = renda − ja lancado − contas que faltam − savings que faltam − parte da caixinha ainda nao usada
function freeToSpend(bills, transfers) {
  const income = md().availableStart != null ? +md().availableStart||0 : totalIncome();
  const spent = md().budget.reduce((s,b) => s + spentForCat(b.id), 0);
  const due = bills.reduce((s,x) => s + x.due, 0);
  const save = transfers.reduce((s,x) => s + x.due, 0);
  const box = md().budget.filter(b => b.type === 'provision').reduce((s,b) => s + Math.max(0, (+b.budget||0) - spentForCat(b.id)), 0);
  return { income, spent, due, save, box, free: income - spent - due - save - box };
}

function renderHero(bills, transfers) {
  const f = freeToSpend(bills, transfers), real = monthKeyOf(new Date()), now = new Date();
  const over = f.free < 0, past = currentMonth < real;
  let sub = '';
  if (currentMonth === real && f.free > 0) {
    const days = new Date(now.getFullYear(), now.getMonth()+1, 0).getDate() - now.getDate() + 1;
    sub = days > 1 ? `${fmt(f.free/days)} por dia até o fim do mês` : 'hoje é o último dia do mês';
  } else if (over) sub = 'mais do que entra neste mês';
  else if (!past) sub = 'depois das contas, do savings e da caixinha';
  const row = (lbl, val, sign) => `<div class="ov-row"><span>${lbl}</span><span>${sign}${fmt(val)}</span></div>`;
  document.getElementById('ov-hero').innerHTML = `
    <div class="ov-lbl">${over ? 'Passou da renda' : past ? 'Sobrou no mês' : 'Ainda dá para gastar'}</div>
    <div class="ov-big${over?' neg':''}">${fmt(f.free)}</div>
    <div class="ov-sub">${sub}</div>
    <div class="ov-rows">
      ${row(md().availableStart != null ? 'Disponível no início' : 'Renda do mês', f.income, '')}
      ${row('Já lançado', f.spent, '− ')}
      ${f.due ? row('Contas que faltam', f.due, '− ') : ''}
      ${f.save ? row('Savings a guardar', f.save, '− ') : ''}
      ${f.box ? row('Reservado na caixinha', f.box, '− ') : ''}
    </div>`;
}

// So o que pede alguma acao. Diferenca de centavos ou de ate 2% nao vira alerta.
function attentionItems() {
  const out = [], now = new Date(), real = monthKeyOf(now);
  // Parte do mes que ja passou: gastar 90% no dia 28 e normal, no dia 10 nao
  const elapsed = currentMonth === real ? now.getDate() / new Date(now.getFullYear(), now.getMonth()+1, 0).getDate() : 0;
  md().transactions.filter(t => !(+t.amount)).forEach(t => {
    const b = getBudget(t.cat);
    out.push({ cls:'bad', txt:`<strong>${esc(t.desc || b?.name || 'Gasto')}</strong> está sem valor`, act:`openQuickAdd({id:${t.id}})`, go:'Completar' });
  });
  md().budget.forEach(b => {
    const bud = +b.budget||0, sp = spentForCat(b.id), ex = sp - bud;
    if (bud > 0 && b.type !== 'savings' && ex > Math.max(5, bud*0.02)) out.push({ cls:'bad', txt:`<strong>${esc(b.name)}</strong> passou ${fmt(ex)}`, act:`openCatTx(${b.id})`, go:'Ver' });
    else if (bud > 0 && ['needs','wants'].includes(b.type) && currentMonth >= real && sp >= bud * Math.max(0.85, elapsed + 0.1) && ex < 0) out.push({ cls:'warn', txt:`<strong>${esc(b.name)}</strong> quase no limite: sobram ${fmt(-ex)}`, act:`openCatTx(${b.id})`, go:'Ver' });
  });
  const unalloc = totalIncome() - md().budget.reduce((s,b) => s + (+b.budget||0), 0);
  if (currentMonth >= real) {
    if (unalloc >= 1) out.push({ cls:'warn', txt:`${fmt(unalloc)} da renda sem destino`, act:`showTab('budget')`, go:'Orçar' });
    if (unalloc <= -1) out.push({ cls:'bad', txt:`Orçamento ${fmt(-unalloc)} acima da renda`, act:`showTab('budget')`, go:'Ajustar' });
  }
  return out.sort((x,y) => (x.cls==='bad'?0:1) - (y.cls==='bad'?0:1));
}
function renderAttention() {
  const items = attentionItems(), el = document.getElementById('ov-attention');
  el.hidden = !md().budget.length;
  const row = i => `<button type="button" class="ov-att ${i.cls}" onclick="${i.act}"><span>${i.txt}</span><span class="ov-go">${i.go}</span></button>`;
  el.innerHTML = items.length
    ? `<div class="card-header"><h3>Atenção</h3><span class="sub">${items.length}</span></div>` +
      items.slice(0,3).map(row).join('') + (items.length > 3 ? `<details class="bill-done"${window._attOpen?' open':''} ontoggle="window._attOpen=this.open"><summary>Ver mais ${items.length-3}</summary>${items.slice(3).map(row).join('')}</details>` : '')
    : '<div class="ov-ok">✓ Tudo dentro do orçamento</div>';
}
function openCatTx(id) { setTxCatFilter(String(id)); showTab('transactions'); document.getElementById('tx-list').scrollIntoView({ block:'center' }); }

function billRow(s) {
  const b = s.b, real = monthKeyOf(new Date()), today = new Date().getDate(), save = b.type === 'savings';
  let note = '', late = false;
  if (s.done) note = 'lançado';
  else {
    const bits = [];
    if (s.paid) bits.push(`já foi ${fmt(s.paid)}`);
    if (s.stable && s.parts.length > 1) bits.push(`${s.parts.length} cobranças`);
    if (!s.stable) bits.push('valor muda');
    if (s.day) { late = currentMonth < real || (currentMonth === real && today > s.day + 3); bits.push(late ? `era ~dia ${s.day}` : `~dia ${s.day}`); }
    note = bits.join(' · ');
  }
  const amt = s.done ? s.paid : s.due;
  const btn = s.done ? '<span class="bill-ok" aria-label="Lançado">✓</span>'
    : `<button type="button" class="btn btn-sm bill-btn" onclick="payBill(${b.id})" aria-label="${save?'Guardei':'Paguei'} ${esc(b.name)}">${billOneTap(s) ? (save?'Guardei':'Paguei') : 'Lançar'}</button>`;
  return `<div class="bill${s.done?' done':''}"><span class="tx-em emo">${CAT_EMOJI[b.id]||'•'}</span>
    <span class="tx-main"><span class="tx-name">${esc(b.name)}</span>${note?`<span class="tx-cat${late?' late':''}">${note}</span>`:''}</span>
    <span class="tx-amt">${!s.stable && !s.done && amt ? '~' : ''}${qaMoney(amt)}</span>${btn}</div>`;
}
function renderBills(bills, transfers) {
  const group = (title, list, extra) => {
    if (!list.length) return '';
    const open = list.filter(s => !s.done), done = list.filter(s => s.done);
    const status = open.length ? `faltam ${fmt(open.reduce((t,s) => t + s.due, 0))}` : 'tudo certo ✓';
    return `<div class="bill-group"><div class="card-header"><h3>${title}</h3><span class="sub">${done.length}/${list.length} · ${status}</span></div>
      ${open.map(billRow).join('')}${open.length > 1 ? extra : ''}
      ${done.length ? `<details class="bill-done"${window._billsDoneOpen?' open':''} ontoggle="window._billsDoneOpen=this.open"><summary>Ver ${done.length} já ${done.length>1?'feitas':'feita'}</summary>${done.map(billRow).join('')}</details>` : ''}</div>`;
  };
  const real = monthKeyOf(new Date()), canAll = currentMonth === real || currentMonth === real + 1;
  const left = transfers.reduce((t,s) => t + s.due, 0);
  const h = group('Contas do mês', bills, '') + group('Guardar em savings', transfers, canAll ? `<button type="button" class="btn btn-sm bill-all" onclick="payAllTransfers()">Guardei tudo · ${fmt(left)}</button>` : '');
  document.getElementById('ov-bills').innerHTML = h || '<div class="empty">Nenhuma conta neste mês.</div>';
}

// Blocos de analise: lembra em cada aparelho quais ficaram abertos
function initOverviewBlocks() {
  let open = []; try { open = JSON.parse(localStorage.getItem('ov_open')) || []; } catch(e) {}
  document.querySelectorAll('.ov-block').forEach(d => {
    d.open = open.includes(d.id);
    d.addEventListener('toggle', () => {
      try { localStorage.setItem('ov_open', JSON.stringify([...document.querySelectorAll('.ov-block[open]')].map(x => x.id))); } catch(e) {}
      if (d.open) Object.values(charts).forEach(c => { if (d.contains(c.canvas)) c.resize(); });
    });
  });
}
initOverviewBlocks();
