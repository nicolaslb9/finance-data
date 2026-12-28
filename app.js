
const MONTHS = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
// Chave de mês = contador contínuo desde Jan/2026: 0=Jan 2026 ... 11=Dez 2026, 12=Jan 2027 ... 23=Dez 2027, etc.
const BASE_YEAR = 2026;
function monthKeyOf(d) { return (d.getFullYear()-BASE_YEAR)*12 + d.getMonth(); }
function monthYear(mk) { return BASE_YEAR + Math.floor(mk/12); }
function monthLong(mk) { return MONTHS[mk%12] + ' ' + monthYear(mk); }
function monthShort(mk) { return MONTHS[mk%12].slice(0,3) + ' ' + monthYear(mk); }
// Itens encerrados: id -> primeiro mês em que NÃO aparecem mais (continuam visíveis nos meses anteriores)
const RETIRED_FROM = {20:12, 51:12};
function isRetired(id, mk) { return RETIRED_FROM[id] != null && mk >= RETIRED_FROM[id]; }
let currentMonth = monthKeyOf(new Date());  // abre no mês atual real
let txCatFilter = '';  // '' = todas as categorias (filtro da aba Gastos)
// ID unico (baseado no relogio): nunca colide com IDs existentes nem com outro aparelho
let _lastUid = 0;
function newUid() { _lastUid = Math.max(Date.now(), _lastUid + 1); return _lastUid; }
let charts = {};

// Sem nenhum mes anterior (ex: aparelho ainda nao conectado): mes vazio. Nenhum dado pessoal fica no codigo.
function defaultMonthData() { return { income: [], budget: [], transactions: [] }; }

// Mês novo = cópia de renda e orçamento do mês anterior mais recente, sem gastos
function newMonthData(mk) {
  const prev = Object.keys(data).map(Number).filter(k => k < mk && (data[k].budget||[]).length).sort((a,b)=>b-a)[0];
  if (prev === undefined) return defaultMonthData();
  const src = JSON.parse(JSON.stringify(data[prev]));
  return { income: src.income||[], budget: src.budget.filter(b => !isRetired(b.id, mk)), transactions: [] };
}

// Meses criados so por serem abertos: enquanto ninguem edita, nao sao salvos e se refazem a partir do anterior
let autoMonths = {};
function ensureMonth(mk) {
  if (data[mk]) return;
  data[mk] = newMonthData(mk);
  autoMonths[mk] = JSON.stringify(data[mk]);
}
function isAutoMonth(mk) { return autoMonths[mk] !== undefined && autoMonths[mk] === JSON.stringify(data[mk]); }
function dataToSave() {
  const out = {};
  for (const mk in data) if (!isAutoMonth(mk)) out[mk] = data[mk];
  return out;
}

let data = {};
let savings = { wallets: [], goals: [] };
// Os dados ficam num repositorio PRIVADO; a chave fica so em cada aparelho (localStorage)
const DATA_REPO = 'finance-data-private';
let cfg = {user:location.hostname.endsWith('.github.io') ? location.hostname.split('.')[0] : '',repo:DATA_REPO,token:''};

const APP_VERSION = '2026-12-v93'; // bump to force localStorage refresh

function init() {
  // Block all cloud saves until the initial GitHub load finishes (anti data-loss guard)
  window._loadComplete = false;
  // If app version changed, wipe localStorage so GitHub data takes over
  const storedVersion = localStorage.getItem('app_version');
  if (storedVersion !== APP_VERSION) {
    // Nunca descartar edicoes que ainda nao subiram para a nuvem
    if (localStorage.getItem('finance_dirty') !== '1') {
      localStorage.removeItem('finance_data');
      localStorage.removeItem('finance_savings');
      localStorage.removeItem('finance_base');
    }
    localStorage.setItem('app_version', APP_VERSION);
  }

  const s = localStorage.getItem('finance_data');
  if (s) { try { data = JSON.parse(s); } catch(e){} }
  const sv = localStorage.getItem('finance_savings');
  if (sv) { try { savings = JSON.parse(sv); } catch(e){} }
  const sc = localStorage.getItem('finance_cfg');
  if (sc) { try {
    const old = JSON.parse(sc);
    if (old.repo === DATA_REPO) cfg = old;            // configuracao nova
    else localStorage.removeItem('finance_cfg');      // descarta a chave antiga, que era publica
  } catch(e){} }
  loadCfgUI();
  ensureMonth(currentMonth);
  if (!savings.sinkingPool) savings.sinkingPool = { monthlyContribution: 150, carryover: 0, expenses: {} };

  // Populate + sync all month selectors on boot
  syncMonthSelectors();

  render();
  loadWeeklyReport();
}

function md() { return data[currentMonth]; }
function changeMonth(srcEl) {
  const sel = srcEl || document.getElementById('month-sel');
  if (!sel) return;
  for (const mk in autoMonths) if (isAutoMonth(mk)) { delete data[mk]; delete autoMonths[mk]; }
  currentMonth = parseInt(sel.value);
  ensureMonth(currentMonth);
  if (txCatFilter && !md().budget.some(b => String(b.id) === String(txCatFilter))) txCatFilter = '';
  syncMonthSelectors();
  render();
  if (document.getElementById('section-provisions').classList.contains('active')) renderProvisions();
}

// Filtro de categoria da aba Gastos — '' = mostra todas (comportamento padrão)
function setTxCatFilter(val) {
  txCatFilter = val;
  renderTxList();
}

// Opções agrupadas por ano. O ano seguinte aparece sozinho em dezembro.
function monthOptionsHtml() {
  const now = new Date();
  const lastYear = Math.max(2027, now.getFullYear() + (now.getMonth()===11?1:0), monthYear(currentMonth), ...Object.keys(data).map(k=>monthYear(+k)));
  let h = '';
  for (let y = lastYear; y >= BASE_YEAR; y--) {
    h += `<optgroup label="${y}">`;
    for (let i = 0; i < 12; i++) {
      const mk = (y-BASE_YEAR)*12 + i;
      h += `<option value="${mk}"${mk===currentMonth?' selected':''}>${monthShort(mk)}</option>`;
    }
    h += '</optgroup>';
  }
  return h;
}

// Populate every .month-selector with options and keep them all in sync
function syncMonthSelectors() {
  const opts = monthOptionsHtml();
  document.querySelectorAll('.month-selector').forEach(sel => {
    sel.innerHTML = opts;
    sel.value = currentMonth;
  });
  const lbl = document.getElementById('month-label');
  if (lbl) lbl.textContent = monthShort(currentMonth);
}

// COMPUTED
function spentForCat(id) { return md().transactions.filter(t=>t.cat===id).reduce((s,t)=>s+(+t.amount||0),0); }
function totalByType(type) { return md().budget.filter(b=>b.type===type).reduce((s,b)=>s+(+b.budget||0),0); }
function spentByType(type) { return md().budget.filter(b=>b.type===type).reduce((s,b)=>s+spentForCat(b.id),0); }
function fmt(n) { return '$'+Math.abs(Math.round(n)).toLocaleString('en-CA'); }
function fmtSigned(n) { return (n<0?'-':'')+fmt(n); }
function clamp(v,a,b) { return Math.max(a,Math.min(b,v)); }
function typeLabel(t) { return {fixed:'Fixo',debt:'Dívida',needs:'Necessidade',wants:'Desejo',savings:'Savings',provision:'Provisões'}[t]||t; }
function typeColor(t) { return {fixed:'#94a3b8',debt:'#ef4444',needs:'#22c55e',wants:'#3b82f6',savings:'#8b5cf6',provision:'#f59e0b'}[t]||'#94a3b8'; }
function typeLightColor(t) { return {fixed:'#f8fafc',debt:'#fef2f2',needs:'#f0fdf4',wants:'#eff6ff',savings:'#f5f3ff',provision:'#fffbeb'}[t]||'#f8fafc'; }

function getTx(id) { return md().transactions.find(x=>x.id===id); }
function removeTx(id) {
  if(!confirm('Remover esta transacao?')) return; md().transactions = md().transactions.filter(x=>x.id!==id); render(); autoSave(); }
function localToday() {
  const n = new Date();
  return n.getFullYear() + '-' + String(n.getMonth()+1).padStart(2,'0') + '-' + String(n.getDate()).padStart(2,'0');
}
function addTx() {
  if (!md().budget.length) { alert('Crie uma categoria no Orçamento primeiro.'); return; }
  txCatFilter = '';  // senao o gasto novo fica escondido pelo filtro
  md().transactions.unshift({id:newUid(),date:localToday(),cat:md().budget[0].id,desc:'',amount:0});
  render(); autoSave(); showTab('transactions');
}

function showTab(name) {
  document.querySelectorAll('.section').forEach(s=>s.classList.remove('active'));
  document.querySelectorAll('.nav-item').forEach(n=>n.classList.remove('active'));
  const tabs = ['overview','budget','transactions','savings','provisions','settings'];
  document.getElementById('section-'+name).classList.add('active');
  document.querySelectorAll('.nav-item')[tabs.indexOf(name)].classList.add('active');
  if (name==='budget') { renderBudgetOverview(); }
  if (name==='provisions') { renderProvisions(); }
  if (name==='savings') { renderRecommendations(); renderRetirementProjection(); }
  if (name==='settings') { loadCfgUI(); }
}

async function manualSave() {
  if (!cfg.user || !cfg.token) {
    alert('Configure o GitHub primeiro (aba Configurações) para salvar na nuvem.');
    showTab('settings');
    return;
  }
  clearTimeout(saveTimer);
  updateSaveButton('saving');
  await saveToGithub();
}

async function testConnection() {
  saveCfg();
  const st = document.getElementById('cfg-status');
  if (!cfg.token) { st.textContent = '✗ Cole a chave primeiro'; return; }
  st.textContent = 'Conectando…';
  window._loadComplete = false;
  await loadFromGithub();
  if (window._loadComplete) showTab('overview');
}
function disconnectDevice() {
  if (window._unsavedChanges && !confirm('Há edições que ainda não subiram para a nuvem. Desconectar mesmo assim e perdê-las?')) return;
  ['finance_cfg','finance_data','finance_savings','finance_base','finance_dirty','finance_weekly_report'].forEach(k => localStorage.removeItem(k));
  window._unsavedChanges = false;
  window.location.reload();
}

function exportData() {
  const blob = new Blob([JSON.stringify({data:dataToSave(),savings},null,2)],{type:'application/json'});
  const a = document.createElement('a'); a.href=URL.createObjectURL(blob); a.download='finance-backup-'+localToday()+'.json'; a.click();
}
function importData(e) {
  const file = e.target.files[0]; if (!file) return;
  const r = new FileReader();
  r.onload = ev => {
    let j; try { j = JSON.parse(ev.target.result); } catch(err) { alert('Arquivo inválido'); return; }
    const ok = j && j.data && j.savings && Array.isArray(j.savings.wallets) && Array.isArray(j.savings.goals)
      && Object.keys(j.data).length && Object.values(j.data).every(m => Array.isArray(m.income) && Array.isArray(m.budget) && Array.isArray(m.transactions));
    if (!ok) { alert('Este arquivo não é um backup do N&J Budget. Nada foi alterado.'); return; }
    if (!confirm('Substituir TODOS os dados atuais pelos deste arquivo?')) return;
    data = j.data; savings = j.savings; autoMonths = {};
    ensureMonth(currentMonth); syncMonthSelectors(); render(); autoSave();
  };
  r.readAsText(file);
  e.target.value = '';
}
// Limpa so este aparelho e baixa tudo de novo da nuvem
function resetData() {
  ['finance_data','finance_savings','finance_base','finance_dirty'].forEach(k => localStorage.removeItem(k));
  window._unsavedChanges = false;
  window.location.reload();
}
function getWeekLabel() {
  const now = new Date();
  const monday = new Date(now);
  monday.setDate(now.getDate() - ((now.getDay() + 6) % 7));
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  const fmt = d => d.toLocaleDateString('pt-BR', {day:'2-digit',month:'2-digit'});
  return `Semana ${fmt(monday)} – ${fmt(sunday)}`;
}

// Relatorio calculado no proprio aparelho, com os numeros do mes aberto
function buildWeeklyReport() {
  const m = md(), inc = totalIncome();
  const cats = m.budget.map(b => ({name:b.name, type:b.type, bud:+b.budget||0, sp:spentForCat(b.id)}));
  const spent = cats.reduce((s,c)=>s+c.sp,0), bud = cats.reduce((s,c)=>s+c.bud,0);
  const over = cats.filter(c => c.sp > c.bud + 1).sort((x,y)=>(y.sp-y.bud)-(x.sp-x.bud));
  const sv = spentByType('savings'), svBud = totalByType('savings');
  const from = new Date(); from.setDate(from.getDate()-6);
  const iso = from.getFullYear()+'-'+String(from.getMonth()+1).padStart(2,'0')+'-'+String(from.getDate()).padStart(2,'0');
  const week = Object.keys(data).reduce((s,k)=>s+data[k].transactions.filter(t=>t.date>=iso && t.date<=localToday()).reduce((x,t)=>x+(+t.amount||0),0),0);
  const pos = [], att = [], todo = [];
  if (spent <= inc) pos.push(`Gastos de ${fmt(spent)} dentro da renda de ${fmt(inc)}.`);
  else att.push(`Gastos de ${fmt(spent)} passaram da renda em ${fmt(spent-inc)}.`);
  if (sv > 0) pos.push(`${fmt(sv)} já guardados em savings (planejado: ${fmt(svBud)}).`);
  if (svBud > sv) todo.push(`Faltam ${fmt(svBud-sv)} para cumprir o savings do mês.`);
  const calm = cats.filter(c=>['needs','wants'].includes(c.type)&&c.sp>0&&c.sp<c.bud).sort((x,y)=>(y.bud-y.sp)-(x.bud-x.sp))[0];
  if (calm) pos.push(`${esc(calm.name)} com ${fmt(calm.bud-calm.sp)} de folga.`);
  over.slice(0,3).forEach(c => att.push(`${esc(c.name)} passou ${fmt(c.sp-c.bud)} do orçado (${fmt(c.sp)} de ${fmt(c.bud)}).`));
  if (over.some(c=>c.type==='wants')) todo.push('Segurar os desejos que já estouraram até virar o mês.');
  if (inc-bud >= 1) todo.push(`Dar um destino aos ${fmt(inc-bud)} ainda não alocados.`);
  if (bud > inc) todo.push(`Cortar ${fmt(bud-inc)} do orçamento, que está acima da renda.`);
  const box = (title, items, bg, c) => `<div style="background:${bg};border-radius:10px;padding:14px 16px;border-left:3px solid ${c}">
    <div style="font-size:12px;font-weight:700;color:${c};margin-bottom:6px">${title}</div>
    <ul style="font-size:13px;color:#374151;line-height:1.8;padding-left:16px;margin:0">${items.map(i=>`<li>${i}</li>`).join('')}</ul></div>`;
  return `<div style="display:flex;flex-direction:column;gap:12px">
    ${pos.length?box('✅ Pontos positivos',pos,'#f0fdf4','#15803d'):''}
    ${box('⚠️ Atenção',att.length?att:['Nenhuma categoria estourada.'],'#fef2f2','#dc2626')}
    ${todo.length?box('💡 Próximos passos',todo,'#eff6ff','#1e40af'):''}
    <div style="padding:12px 16px;border:1px solid #e5e7eb;border-radius:10px;font-size:13px">📊 Gasto nos últimos 7 dias: <strong style="font-family:'Geist Mono',monospace">${fmt(week)}</strong> <span style="color:#6b7280">(inclui savings e contas fixas)</span></div>
  </div>`;
}

function scheduleWeeklyNotification() {
  if (!('Notification' in window)) return;

  Notification.requestPermission().then(perm => {
    if (perm !== 'granted') return;

    // Calculate next Monday 9am
    const now = new Date();
    const nextMonday = new Date(now);
    nextMonday.setDate(now.getDate() + ((8 - now.getDay()) % 7 || 7));
    nextMonday.setHours(9, 0, 0, 0);
    const delay = nextMonday.getTime() - now.getTime();

    // Save scheduled time to localStorage so SW can pick it up
    localStorage.setItem('report_notify_at', nextMonday.toISOString());
    console.log('Notification scheduled for', nextMonday.toLocaleString('pt-BR'));

    // Schedule via setTimeout (works when app is open)
    setTimeout(() => {
      new Notification('N&J Budget 📊', {
        body: 'Seu relatório semanal está pronto. Toque para abrir.',
        icon: '/finance-data/icon-192.png',
        badge: '/finance-data/icon-192.png',
        tag: 'weekly-report'
      });
      generateWeeklyReport();
    }, delay);
  });
}

function requestNotificationPermission() {
  if (!('Notification' in window)) {
    alert('Notificações não suportadas neste browser.');
    return;
  }
  Notification.requestPermission().then(perm => {
    if (perm === 'granted') {
      scheduleWeeklyNotification();
      alert('✅ Notificações ativadas! Você será avisado na segunda às 9h, se o app estiver aberto.');
    } else {
      alert('Permissão negada. Ative nas configurações do seu dispositivo.');
    }
  });
}

function showAutoConnectToast() {
  // Only show toast if the page just loaded (not on manual saves)
  if (window._toastShown) return;
  window._toastShown = true;
  const toast = document.createElement('div');
  const isMobile = window.innerWidth <= 720;
  toast.className = isMobile ? 'mobile-toast' : '';
  toast.style.cssText = [
    'position:fixed',isMobile?'bottom:calc(72px + env(safe-area-inset-bottom))':'bottom:24px','right:24px','z-index:9999',
    'background:#1a1a18','color:#f0f0f2','border-radius:10px',
    'padding:12px 18px','font-size:13px','font-family:Geist,sans-serif',
    'display:flex','align-items:center','gap:10px',
    'box-shadow:0 4px 20px rgba(0,0,0,0.15)',
    'animation:slideUp .25s ease','opacity:1','transition:opacity .3s'
  ].join(';');
  toast.innerHTML = '<span style="color:#34d399;font-size:16px">✓</span> Conectado ao GitHub automaticamente';
  document.body.appendChild(toast);
  setTimeout(() => { toast.style.opacity='0'; setTimeout(()=>toast.remove(), 300); }, 3000);
}

// ── Emoji map per category ID (kept in JS, not in data, avoids encoding bugs) ──
const CAT_EMOJI = {
  // Debt
  20: '🚗', 21: '📱',
  // Fixed
  10: '🏠', 11: '⚡', 12: '📡', 13: '🛡️', 14: '🛡️', 15: '📲', 1000: '🧠', 3066: '🎓',
  // Needs
  30: '🛒', 31: '⛽', 32: '❤️', 33: '🏡',
  // Savings
  50: '🎯', 51: '🗾', 52: '📈', 1002: '👶', 1006: '🇧🇷', 1010: '💆',
  // Provision
  60: '🐷',
  // Wants
  40: '🍽️', 41: '✨', 42: '🔁', 43: '🎁', 44: '🎁', 45: '👗',
};

// Wallet/goal emoji by ID
const WALLET_EMOJI = {
  50: '🎯', 51: '🗾', 52: '📈', 1002: '👶', 1006: '🇧🇷', 1010: '💆', 900: '🏦',
  1011: '🐷', 3066: '🎓', 1000: '🚗',
};

// Returns "emoji Name" — emoji hardcoded in JS, name from data
function catLabel(id, name) {
  const em = CAT_EMOJI[id] || '';
  return em ? `<span class="emo">${em}</span> ${esc(name)}` : esc(name);
}
function walletLabel(id, name) {
  const em = WALLET_EMOJI[id] || '';
  return em ? `<span class="emo">${em}</span> ${esc(name)}` : esc(name);
}

// ── Generic rename helper for titles (avoids emoji-in-input bug) ─────────────
function withEmoji(str) {
  const s = esc(str);
  // Match emoji (incl. flags, ZWJ sequences, variation selectors)
  return s.replace(
    /(\p{Extended_Pictographic}(\u200D\p{Extended_Pictographic})*[\uFE0F]?|[\u{1F1E6}-\u{1F1FF}]{2})/gu,
    '<span class="emo">$1</span>'
  );
}

function esc(s){return String(s||'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');}

function updateFab(tabName) {
  const fab = document.getElementById('mobile-fab');
  if (!fab) return;
  const isMobile = window.innerWidth <= 720;
  fab.style.display = (isMobile && tabName === 'transactions') ? 'flex' : 'none';
}
const _origShowTabFab = showTab;
showTab = function(name) { _origShowTabFab(name); updateFab(name); };
window.addEventListener('resize', () => {
  const active = document.querySelector('.nav-item.active');
  if (active) updateFab(active.getAttribute('onclick')?.match(/'(\w+)'/)?.[1] || '');
});


// ===== Service Worker registration =====

if ('serviceWorker' in navigator) {
  window.addEventListener('load', async () => {
    try {
      const reg = await navigator.serviceWorker.register('/finance-data/service-worker.js');

      // Check for updates every time the app opens
      reg.update();

      // When a new SW is waiting, activate it immediately
      reg.addEventListener('updatefound', () => {
        const newSW = reg.installing;
        newSW.addEventListener('statechange', () => {
          if (newSW.state === 'installed' && navigator.serviceWorker.controller) {
            // New version ready — reload to get fresh app
            newSW.postMessage({ type: 'SKIP_WAITING' });
            window.location.reload();
          }
        });
      });

      // If SW controller changes (new SW took over), reload
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        window.location.reload();
      });

    } catch(err) {
      console.log('SW error:', err);
    }
  });
}
