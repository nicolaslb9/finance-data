// ===== N&J Budget — Janela rapida de gastos (adicionar e editar) =====
// Nada e salvo ate tocar em Salvar. A categoria e sugerida pelo historico de gastos.

let qa = null;   // estado da janela aberta: {id, fromMk, mk, cat, catAuto, dupOk}

// ── Texto e valor ──
function qaNorm(s) { return String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim(); }

// Aceita 12.50, 12,50, 1,250.00, 1.250,00 e somas como 10+5,50
function qaParseAmount(txt) {
  const parts = String(txt||'').replace(/[$\s]/g,'').split('+').filter(p => p !== '');
  if (!parts.length) return NaN;
  let sum = 0;
  for (let p of parts) {
    if (!/^[\d.,]+$/.test(p)) return NaN;
    const c = p.lastIndexOf(','), d = p.lastIndexOf('.');
    if (c >= 0 && d >= 0) p = c > d ? p.replace(/\./g,'').replace(',','.') : p.replace(/,/g,'');
    else if (c >= 0) p = /^\d*,\d{1,2}$/.test(p) ? p.replace(',','.') : p.replace(/,/g,'');
    const n = Number(p);
    if (!isFinite(n)) return NaN;
    sum += n;
  }
  return Math.round(sum*100)/100;
}
function qaMoney(n) { return '$' + (+n||0).toLocaleString('en-CA',{minimumFractionDigits:2,maximumFractionDigits:2}); }

// ── Historico: aprende descricao → categoria ──
function qaHistory() {
  const map = new Map();
  Object.keys(data).map(Number).sort((a,b)=>a-b).forEach(mk => (data[mk].transactions||[]).forEach(t => {
    const key = qaNorm(t.desc); if (key.length < 2 || !(+t.amount)) return;
    const h = map.get(key) || {desc:t.desc.trim(), n:0, last:'', cats:{}};
    h.n++; h.cats[t.cat] = (h.cats[t.cat]||0) + 1;
    if (t.date >= h.last) { h.last = t.date; h.desc = t.desc.trim(); }
    map.set(key, h);
  }));
  return map;
}
// Lojas comuns, para quando ainda nao ha historico
const QA_STORES = [
  [30, /walmart|superstore|costco|t&t|save.?on|no frills|safeway|grocer/],
  [31, /petro|shell|esso|chevron|gasolina|\bgas\b/],
  [40, /restaurant|uber eats|doordash|skip|\bbar\b|cafe|coffee|pizza|sushi|starbucks|tim hortons|jantar|almoco/],
  [42, /netflix|spotify|youtube|disney|prime|subscription|assinatura/],
  [60, /estacionamento|parking|presente|remedio|farmacia|shoppers|pharma/],
];
function qaSuggestCat(desc, hist, allowed) {
  const q = qaNorm(desc); if (q.length < 3) return null;
  // So sugere com maioria clara; na duvida, deixa a pessoa escolher
  const pick = (votes, min, share) => {
    const e = Object.entries(votes).filter(([c]) => allowed.has(+c)).sort((a,b)=>b[1]-a[1]);
    const total = e.reduce((s,x)=>s+x[1],0);
    return e.length && total >= min && e[0][1]/total >= share ? +e[0][0] : null;
  };
  const add = (v, cats, w) => { for (const c in cats) v[c] = (v[c]||0) + cats[c]*w; };
  if (hist.has(q)) { const c = pick(hist.get(q).cats, 1, 0.75); if (c) return c; else return null; }
  const near = {}, words = {}, tokens = q.split(' ').filter(t => t.length >= 4);
  hist.forEach((h,k) => {
    if (k.startsWith(q) || (k.length >= 4 && q.startsWith(k))) add(near, h.cats, 1);
    const kt = k.split(' '), hit = tokens.filter(t => kt.includes(t)).length;
    if (hit) add(words, h.cats, hit);
  });
  const byName = pick(near, 1, 0.75);
  if (byName) return byName;
  const s = QA_STORES.find(([c,re]) => allowed.has(c) && re.test(q));
  return s ? s[0] : pick(words, 2, 0.8);
}
// Categorias mais usadas primeiro (ultimos 3 meses com gastos)
function qaRankedCats(mk) {
  const use = {};
  Object.keys(data).map(Number).filter(k => (data[k].transactions||[]).length).sort((a,b)=>b-a).slice(0,3)
    .forEach(k => data[k].transactions.forEach(t => { use[t.cat] = (use[t.cat]||0) + 1; }));
  return [...(data[mk]?.budget||[])].sort((a,b) => (use[b.id]||0) - (use[a.id]||0));
}

// ── Janela ──
function qaBuild() {
  if (document.getElementById('qa')) return;
  const d = document.createElement('dialog');
  d.id = 'qa'; d.setAttribute('aria-labelledby','qa-title');
  d.innerHTML = `<form id="qa-form" novalidate autocomplete="off">
    <div class="qa-head"><h3 id="qa-title"></h3><button type="button" class="qa-x" aria-label="Fechar" onclick="closeQuickAdd()">×</button></div>
    <div class="qa-body">
      <label class="qa-amount"><span aria-hidden="true">$</span><input id="qa-amount" type="text" inputmode="decimal" enterkeyhint="next" placeholder="0.00" aria-label="Valor"></label>
      <div id="qa-amount-hint" class="qa-hint" aria-live="polite"></div>
      <label class="qa-lbl" for="qa-desc">Onde ou o quê</label>
      <input id="qa-desc" type="text" enterkeyhint="done" placeholder="Ex: costco" maxlength="80">
      <div id="qa-recent" class="qa-chips"></div>
      <div class="qa-lbl" id="qa-cat-lbl">Categoria <span id="qa-cat-note"></span></div>
      <div id="qa-cats" class="qa-chips" role="group" aria-labelledby="qa-cat-lbl"></div>
      <select id="qa-cat-all" aria-label="Outras categorias"></select>
      <div class="qa-row">
        <div><label class="qa-lbl" for="qa-date">Data</label><input id="qa-date" type="date"></div>
        <div><label class="qa-lbl" for="qa-month">Entra em</label><select id="qa-month"></select></div>
      </div>
      <div id="qa-date-hint" class="qa-hint"></div>
      <div id="qa-error" class="qa-error" role="alert"></div>
    </div>
    <div class="qa-foot">
      <button type="button" id="qa-delete" class="btn qa-del">Apagar</button>
      <button type="button" id="qa-more" class="btn">Salvar e lançar outro</button>
      <button type="submit" id="qa-save" class="btn btn-primary">Salvar</button>
    </div></form>`;
  document.body.appendChild(d);
  const $ = id => document.getElementById(id);
  $('qa-form').addEventListener('submit', e => { e.preventDefault(); qaSave(false); });
  $('qa-more').addEventListener('click', () => qaSave(true));
  $('qa-delete').addEventListener('click', qaDelete);
  $('qa-amount').addEventListener('input', () => { qa.dupOk = false; qaHints(); });
  $('qa-amount').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); $('qa-desc').focus(); } });
  $('qa-desc').addEventListener('input', () => { qa.dupOk = false; qaAutoCat(); qaRecent(); });
  $('qa-date').addEventListener('change', () => { qa.dupOk = false; qaHints(); });
  $('qa-month').addEventListener('change', e => { qaSetMonth(+e.target.value); });
  $('qa-cat-all').addEventListener('change', e => { if (e.target.value) qaPickCat(+e.target.value, false); });
  d.addEventListener('click', e => { if (e.target === d) closeQuickAdd(); });   // toque fora fecha
  d.addEventListener('close', () => { document.body.classList.remove('qa-open'); qa = null; });
}

function openQuickAdd(opts = {}) {
  qaBuild();
  if (!window._loadComplete && !md().budget.length) { showToast('Conecte este aparelho em Configurações primeiro.'); return; }
  const tx = opts.id ? getTx(opts.id) : null;
  if (opts.id && !tx) return;
  const $ = id => document.getElementById(id);
  qa = { id: tx?tx.id:null, fromMk: currentMonth, mk: currentMonth, cat: tx?tx.cat:(opts.cat||null), catAuto: !tx && !opts.cat, dupOk: false, hist: qaHistory() };
  $('qa-title').textContent = tx ? 'Editar gasto' : 'Novo gasto';
  $('qa-amount').value = tx ? (+tx.amount ? String(tx.amount) : '') : (opts.amount ? String(opts.amount) : '');
  $('qa-desc').value = tx ? tx.desc||'' : '';
  $('qa-date').value = tx ? tx.date : localToday();
  $('qa-delete').hidden = !tx; $('qa-more').hidden = !!tx;
  // Mes aberto, mes atual e vizinhos
  const real = monthKeyOf(new Date());
  const mks = [...new Set([real-1, real, real+1, currentMonth])].filter(k => k >= 0 && (data[k] || k >= real)).sort((a,b)=>a-b);
  $('qa-month').innerHTML = mks.map(k => `<option value="${k}">${monthShort(k)}</option>`).join('');
  qaSetMonth(currentMonth);
  qaRecent();
  const d = $('qa');
  if (!d.open) d.showModal();
  document.body.classList.add('qa-open');
  $('qa-amount').focus();
}
function closeQuickAdd() { const d = document.getElementById('qa'); if (d && d.open) d.close(); }

function qaBudget(mk) { return (data[mk] || newMonthData(mk)).budget; }
function qaSetMonth(mk) {
  qa.mk = mk; qa.dupOk = false;
  document.getElementById('qa-month').value = mk;
  if (qa.cat && !qaBudget(mk).some(b => b.id === qa.cat)) { qa.cat = null; qa.catAuto = true; }
  qaAutoCat(); qaCats(); qaHints();
}
function qaPickCat(id, auto) { qa.cat = id; qa.catAuto = auto; qa.dupOk = false; qaCats(); qaRecent(); qaHints(); }
function qaAutoCat() {
  if (!qa.catAuto) return;   // escolha manual nunca e trocada
  const c = qaSuggestCat(document.getElementById('qa-desc').value, qa.hist, new Set(qaBudget(qa.mk).map(b=>b.id)));
  if (c !== qa.cat) { qa.cat = c; qaCats(); qaHints(); }
}
function qaCats() {
  const budget = qaBudget(qa.mk);
  const ranked = data[qa.mk] ? qaRankedCats(qa.mk) : budget;
  const top = ranked.slice(0,7), cur = budget.find(b => b.id === qa.cat);
  if (cur && !top.includes(cur)) { top.pop(); top.unshift(cur); }
  document.getElementById('qa-cats').innerHTML = top.map(b =>
    `<button type="button" class="qa-chip${b.id===qa.cat?' on':''}" aria-pressed="${b.id===qa.cat}" onclick="qaPickCat(${b.id},false)">${catLabel(b.id,b.name)}</button>`).join('');
  const rest = budget.filter(b => !top.includes(b)).sort((a,b)=>a.name.localeCompare(b.name));
  const sel = document.getElementById('qa-cat-all');
  sel.innerHTML = '<option value="">Outras categorias…</option>' + rest.map(b => `<option value="${b.id}">${esc(b.name)}</option>`).join('');
  sel.hidden = !rest.length;
  document.getElementById('qa-cat-note').textContent = qa.cat && qa.catAuto ? '· sugerida' : '';
}
// Atalhos: descricoes ja usadas que combinam com o que foi digitado
function qaRecent() {
  const q = qaNorm(document.getElementById('qa-desc').value);
  const ids = new Set(qaBudget(qa.mk).map(b=>b.id));
  let l = [...qa.hist.entries()].filter(([k,h]) => k !== q && (q ? k.includes(q) : h.n > 1));
  if (qa.cat && !qa.catAuto) l = l.filter(([,h]) => h.cats[qa.cat]);
  l = l.filter(([,h]) => Object.keys(h.cats).some(c => ids.has(+c)))
       .sort((a,b) => (q ? b[0].startsWith(q)-a[0].startsWith(q) : 0) || b[1].n-a[1].n || b[1].last.localeCompare(a[1].last)).slice(0,5);
  const el = document.getElementById('qa-recent');
  el.innerHTML = '';
  l.forEach(([,h]) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'qa-chip qa-chip-sm'; b.textContent = h.desc;
    b.onclick = () => { document.getElementById('qa-desc').value = h.desc; qa.dupOk = false; qaAutoCat(); qaRecent(); };
    el.appendChild(b);
  });
}
function qaHints() {
  const $ = id => document.getElementById(id);
  const raw = $('qa-amount').value, amt = qaParseAmount(raw), b = qaBudget(qa.mk).find(x => x.id === qa.cat);
  let h = '';
  if (raw && isNaN(amt)) h = 'Use só números, como 12.50 ou 10+5.50';
  else {
    const out = [];
    if (/[+,]/.test(raw) && amt > 0) out.push('= ' + qaMoney(amt));
    if (b) {
      const spent = (data[qa.mk]?.transactions||[]).filter(t => t.cat===b.id && t.id!==qa.id).reduce((s,t)=>s+(+t.amount||0),0);
      const left = (+b.budget||0) - spent - (amt||0);
      out.push(left >= 0 ? `Sobram ${fmt(left)} em ${b.name}` : `${b.name} passa ${fmt(-left)} do orçado`);
      // Conta que costuma ter o mesmo valor: oferece o ultimo
      if (!raw && b.type !== 'needs' && b.type !== 'wants' && b.type !== 'provision') {
        const last = Object.keys(data).map(Number).sort((x,y)=>y-x).flatMap(k => data[k].transactions.filter(t => t.cat===b.id && +t.amount>0 && t.id!==qa.id).sort((x,y)=>y.date.localeCompare(x.date)))[0];
        if (last) out.push(`<button type="button" class="qa-link" onclick="qaUseAmount(${+last.amount})">usar o último: ${qaMoney(last.amount)}</button>`);
      }
    }
    h = out.map(x => x.startsWith('<button') ? x : esc(x)).join(' · ');
  }
  $('qa-amount-hint').innerHTML = h;
  const dv = $('qa-date').value;
  const dmk = dv ? (+dv.slice(0,4)-BASE_YEAR)*12 + +dv.slice(5,7)-1 : null;
  $('qa-date-hint').innerHTML = dmk !== null && dmk !== qa.mk
    ? `A data é de ${esc(monthShort(dmk))}, mas o gasto entra em <strong>${esc(monthShort(qa.mk))}</strong>.` : '';
  $('qa-error').textContent = '';
  $('qa-save').textContent = 'Salvar';
}
function qaUseAmount(v) { document.getElementById('qa-amount').value = String(v); qa.dupOk = false; qaHints(); document.getElementById('qa-desc').focus(); }

function qaSave(another) {
  const $ = id => document.getElementById(id);
  const fail = (msg, id) => { $('qa-error').textContent = msg; if (id) $(id).focus(); };
  const amount = qaParseAmount($('qa-amount').value), desc = $('qa-desc').value.trim(), date = $('qa-date').value;
  if (!(amount > 0)) return fail('Digite um valor maior que zero.','qa-amount');
  if (!qa.cat) return fail('Escolha a categoria.');
  if (!date) return fail('Escolha a data.','qa-date');
  const mk = qa.mk, id = qa.id, cat = qa.cat, fromMk = qa.fromMk;
  const dup = (data[mk]?.transactions||[]).find(t => t.id!==id && t.date===date && t.cat===cat && +t.amount===amount);
  if (!id && dup && !qa.dupOk) {
    qa.dupOk = true; $('qa-save').textContent = 'Salvar mesmo assim';
    return fail(`Já existe um gasto igual neste dia${dup.desc?' ('+dup.desc+')':''}. É outro?`);
  }
  ensureMonth(mk);
  let undo;
  if (id) {
    const old = JSON.parse(JSON.stringify(data[fromMk].transactions.find(t => t.id===id) || null));
    if (!old) { closeQuickAdd(); showToast('Este gasto foi apagado em outro aparelho.'); return; }
    const novo = {...old, amount, desc, date, cat};
    txReplace(id, mk, novo);
    undo = () => txReplace(id, fromMk, old);
  } else {
    const tx = {id:newUid(), date, cat, desc, amount};
    data[mk].transactions.unshift(tx);
    undo = () => txReplace(tx.id, null, null);
  }
  txChanged();
  const b = data[mk].budget.find(x => x.id===cat);
  const spent = data[mk].transactions.filter(t=>t.cat===cat).reduce((s,t)=>s+(+t.amount||0),0);
  showToast(`${id?'Alterado':'Salvo'}: ${qaMoney(amount)} em ${b.name} · ${fmt(spent)} de ${fmt(b.budget)}${mk!==currentMonth?' · '+monthShort(mk):''}`, undo);
  if (another) {
    qa.hist = qaHistory(); qa.cat = null; qa.catAuto = true; qa.dupOk = false;   // data e mes continuam
    $('qa-amount').value = ''; $('qa-desc').value = '';
    qaCats(); qaRecent(); qaHints(); $('qa-amount').focus();
  } else closeQuickAdd();
}
function qaDelete() {
  const id = qa.id, mk = qa.fromMk, old = data[mk].transactions.find(t => t.id===id);
  closeQuickAdd(); if (!old) return;
  txReplace(id, null, null); txChanged();
  showToast(`Apagado: ${qaMoney(old.amount)}${old.desc?' · '+old.desc:''}`, () => txReplace(id, mk, old));
}

// Tira o gasto de onde estiver e, se houver destino, coloca a nova versao la
function txReplace(id, mk, tx) {
  for (const k in data) { const l = data[k].transactions; if (l.some(t => t.id===id)) data[k].transactions = l.filter(t => t.id!==id); }
  if (tx) { ensureMonth(mk); data[mk].transactions.unshift(tx); }
}
function txChanged() {
  render();
  if (document.getElementById('section-provisions').classList.contains('active')) renderProvisions();
  autoSave();
}

// ── Aviso com Desfazer ──
let toastTimer = null;
function showToast(msg, undo) {
  let el = document.getElementById('app-toast');
  if (!el) { el = document.createElement('div'); el.id = 'app-toast'; el.setAttribute('role','status'); }
  // Dentro da janela aberta, para nao ficar atras dela
  const d = document.getElementById('qa'); (d && d.open ? d : document.body).appendChild(el);
  el.innerHTML = '<span></span>'; el.firstChild.textContent = msg;
  if (undo) {
    const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Desfazer';
    b.onclick = () => { undo(); txChanged(); if (qa) { qa.hist = qaHistory(); qaHints(); } showToast('Desfeito.'); };
    el.appendChild(b);
  }
  el.classList.add('on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => el.classList.remove('on'), undo ? 7000 : 3000);
}
// Ao fechar a janela, o aviso volta para a tela
document.addEventListener('close', e => { const t = document.getElementById('app-toast'); if (e.target.id === 'qa' && t) document.body.appendChild(t); }, true);

// Atalho no computador: tecla N
document.addEventListener('keydown', e => {
  if (e.key.toLowerCase() !== 'n' || e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]')) return;
  if (/^(INPUT|SELECT|TEXTAREA)$/.test(document.activeElement?.tagName||'')) return;
  if (document.getElementById('section-settings').classList.contains('active')) return;
  e.preventDefault(); openQuickAdd();
});
