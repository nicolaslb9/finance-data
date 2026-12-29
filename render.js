// ===== N&J Budget — Render Module (all renderX functions) =====

// ── Pecas comuns do visual ──
const TYPES = ['fixed','debt','needs','wants','provision','savings'];
function heroHtml(label, value, sub, bad) { return `<div class="ov-lbl">${label}</div><div class="ov-big${bad?' neg':''}">${value}</div><div class="ov-sub">${sub}</div>`; }
// Barra unica dividida, com legenda (sem legenda quando a lista logo abaixo ja tem as cores)
function splitBar(items, total, noLegend) {
  const l = items.filter(i => i.value > 0);
  return `<div class="split" aria-hidden="true">${l.map(i => `<div style="flex:${i.value};background:${i.color}"></div>`).join('')}</div>` +
    (noLegend ? '' : `<div class="legend">${l.map(i => `<div><span class="dot" style="background:${i.color}"></span><span>${esc(i.name)}</span><strong>${fmt(i.value)}</strong><small>${total > 0 ? Math.round(i.value/total*100) : 0}%</small></div>`).join('')}</div>`);
}
// Mesma cor do pote; sem pote, a cor do tipo
function catColor(b) { return JAR_BY_CAT[b.id] !== undefined ? JAR_COLORS[JAR_BY_CAT[b.id]] : typeColor(b.type); }

function render() {
  savings.wallets.forEach(w => { w.amount = walletBalance(w); });  // saldos atualizados antes de qualquer tela
  try { renderBrlTracker(); } catch(e){}
  try { renderRegisteredRoom(); } catch(e){}
  try { renderMonthComparison(); } catch(e){}
  renderOverview();
  renderDonutChart();
  renderBars();
  renderCatChart();
  renderHistory();
  renderIncomeList();
  renderBudgetList();
  renderBudgetOverview();
  renderTxTimeline();
  renderTopCats();
  renderTxList();
  renderSavingsMetrics();
  renderWalletBar();
  renderWallets();
  renderGoals();
  renderRecommendations();
  renderRetirementProjection();
}

function renderIncomeList() {
  document.getElementById('income-list').innerHTML = md().income.map(i => `<div class="line">
      <input class="inl grow" type="text" value="${esc(i.label)}" aria-label="Nome da renda" onchange="getIncome(${i.id}).label=this.value;autoSave()">
      <span class="money">$<input class="inl" type="number" value="${i.amount}" min="0" aria-label="Valor de ${esc(i.label)}" onchange="getIncome(${i.id}).amount=+this.value;render();autoSave()"></span>
      <button class="del-btn" onclick="removeIncome(${i.id})" aria-label="Remover ${esc(i.label)}">×</button>
    </div>`).join('');
  document.getElementById('income-total-label').textContent = fmt(totalIncome());
}










// Topo do Orcamento: o que falta orcar e uma barra unica com o destino da renda
function renderBudgetOverview() {
  const inc = totalIncome(), bud = md().budget.reduce((s,b)=>s+(+b.budget||0),0), free = Math.round(inc - bud);
  document.getElementById('budget-hero').innerHTML = heroHtml(
    free < 0 ? 'Orçado acima da renda' : free === 0 ? 'Toda a renda tem destino' : 'Renda sem destino', fmt(free),
    `${fmt(bud)} orçados de ${fmt(inc)}`, free < 0);
  const types = TYPES.map(t => ({ name:typeLabel(t), color:typeColor(t), value:totalByType(t) }));
  if (free > 0) types.push({ name:'Sem destino', color:'var(--bg4)', value:free });
  document.getElementById('budget-alloc').innerHTML = splitBar(types, Math.max(inc, bud));
}

// Categorias por tipo. O valor orcado edita direto; nome, tipo e remover ficam no ⋯
function renderBudgetList() {
  document.getElementById('budget-list').innerHTML = TYPES.map(t => {
    const list = md().budget.filter(b => b.type === t);
    if (!list.length) return '';
    return `<div class="cat-group"><div class="ov-head"><h3>${typeLabel(t)}</h3><span>${fmt(spentByType(t))} de ${fmt(totalByType(t))}</span></div>${list.map(budgetRow).join('')}</div>`;
  }).join('') || '<div class="empty">Nenhuma categoria neste mês. Toque em "+ Categoria".</div>';
}
function budgetRow(b) {
  const sp = spentForCat(b.id), bud = +b.budget||0, left = Math.round(bud - sp), over = b.type !== 'savings' && sp - bud > Math.max(5, bud*0.02);
  const pct = bud > 0 ? clamp(sp/bud*100,0,100) : sp > 0 ? 100 : 0, open = window._catOpen === b.id;
  const note = !sp ? 'nada lançado' : b.type === 'savings' ? `${fmt(sp)} guardados` : over ? `passou ${fmt(left)}` : left <= 0 ? 'usado por completo' : `sobram ${fmt(left)}`;
  return `<div class="cat"><div class="line">
      <span class="tx-main"><span class="tx-name">${esc(b.name)}</span><span class="tx-cat${over?' bad':''}">${note}</span></span>
      <span class="money">$<input class="inl" type="number" value="${b.budget}" min="0" aria-label="Orçado em ${esc(b.name)}" onchange="getBudget(${b.id}).budget=+this.value;render();autoSave()"></span>
      <button type="button" class="more" aria-expanded="${open}" aria-label="Editar ${esc(b.name)}" onclick="toggleRow('_catOpen',${b.id},renderBudgetList)">⋯</button></div>
    <div class="thin"><div style="width:${pct.toFixed(0)}%;background:${over?'#e08f7d':typeColor(b.type)}"></div></div>
    ${open ? `<div class="edit"><button class="btn btn-sm" onclick="renameBudget(${b.id})">Renomear</button>
      <select aria-label="Tipo de ${esc(b.name)}" onchange="getBudget(${b.id}).type=this.value;render();autoSave()">${TYPES.map(t=>`<option value="${t}"${b.type===t?' selected':''}>${typeLabel(t)}</option>`).join('')}</select>
      <button class="btn btn-sm" onclick="openCatTx(${b.id})">Ver gastos</button><button class="btn btn-sm danger" onclick="removeBudget(${b.id})">Remover</button></div>` : ''}</div>`;
}
// Abre ou fecha a edicao de uma linha (uma por vez)
function toggleRow(key, id, draw) { window[key] = window[key] === id ? null : id; draw(); }

function renderTxTimeline() {
  destroyChart('tx-timeline');
  const txs = md().transactions;
  if (txs.length === 0) return;
  const byDay = {};
  txs.forEach(tx => { byDay[tx.date] = (byDay[tx.date]||0) + (+tx.amount||0); });
  const days = Object.keys(byDay).sort();
  let cumulative = 0;
  const cumData = days.map(d => { cumulative += byDay[d]; return cumulative; });
  const ctx = document.getElementById('chart-tx-timeline').getContext('2d');
  charts['tx-timeline'] = new Chart(ctx, {
    type: 'line',
    data: {
      labels: days.map(d => d.slice(5)),
      datasets: [{
        label: 'Gasto acumulado', data: cumData,
        borderColor: '#4a628f', backgroundColor: 'rgba(74,98,143,0.08)',
        borderWidth: 2, fill: true, tension: 0.3, pointRadius: 3, pointBackgroundColor: '#4a628f'
      }]
    },
    options: {
      responsive: true, maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => ` Acumulado: ${fmt(ctx.parsed.y)}` } } },
      scales: {
        x: { grid: { display: false }, ticks: { font: { family: 'Figtree', size: 10 }, color: '#737a90' } },
        y: { grid: { color: '#e6e9f0' }, ticks: { font: { family: 'Figtree', size: 10 }, color: '#737a90', callback: v => '$'+v } }
      }
    }
  });
}

function renderTopCats() {
  const cats = md().budget.map(b => ({b, spent:spentForCat(b.id)})).filter(x=>x.spent>0).sort((x,y)=>y.spent-x.spent).slice(0,8);
  document.getElementById('top-cats').innerHTML = cats.map(({b,spent}) => `<div class="top-cat"><span>${esc(b.name)}</span><span>${fmt(spent)}</span>
    <div class="thin"><div style="width:${Math.round(spent/cats[0].spent*100)}%;background:${catColor(b)}"></div></div></div>`).join('') || '<div class="empty">Sem gastos ainda</div>';
  const n = md().transactions.length;
  document.getElementById('tx-hero').innerHTML = heroHtml('Lançado no mês', fmt(sumAmounts(md().transactions)), n === 1 ? '1 gasto, contando contas e savings' : `${n} gastos, contando contas e savings`);
}

function renderTxList() {
  // Popula o select de filtro de categoria (opções do mês atual)
  const filterEl = document.getElementById('tx-cat-filter');
  if (filterEl) {
    const opts = `<option value="">Todas as categorias</option>` +
      md().budget.map(b=>`<option value="${b.id}"${String(b.id)===String(txCatFilter)?' selected':''}>${esc(b.name)}</option>`).join('');
    if (filterEl.innerHTML !== opts) filterEl.innerHTML = opts;
    filterEl.value = txCatFilter;
  }

  const all = [...md().transactions].sort((a,b)=>b.date.localeCompare(a.date) || (+b.id - +a.id));
  const sorted = txCatFilter ? all.filter(tx=>String(tx.cat)===String(txCatFilter)) : all;
  let h = '';
  if (sorted.length === 0) {
    h = txCatFilter
      ? '<div class="empty">Nenhum gasto nessa categoria neste mês</div>'
      : '<div class="empty">Nenhum gasto ainda. Clique em "+ Adicionar gasto"</div>';
  }
  // Lista por dia; tocar em um gasto abre a edicao
  let day = '';
  sorted.forEach(tx => {
    const cat = md().budget.find(b=>b.id===tx.cat)||{id:0,name:'Sem categoria',type:'needs'};
    if (tx.date !== day) {
      day = tx.date;
      const total = sorted.filter(t=>t.date===day).reduce((s,t)=>s+(+t.amount||0),0);
      const label = new Date(day+'T12:00:00').toLocaleDateString('pt-BR',{weekday:'short',day:'numeric',month:'short'});
      h += `<div class="tx-day"><span>${esc(label)}</span><span>${qaMoney(total)}</span></div>`;
    }
    h += `<button type="button" class="tx-item" onclick="openQuickAdd({id:${tx.id}})" aria-label="Editar ${esc(tx.desc||cat.name)}, ${qaMoney(tx.amount)}">
      <span class="dot" style="background:${catColor(cat)}"></span>
      <span class="tx-main"><span class="tx-name">${esc(tx.desc||cat.name)}</span>${tx.desc?`<span class="tx-cat">${esc(cat.name)}</span>`:''}</span>
      <span class="tx-amt${+tx.amount?'':' zero'}">${+tx.amount?qaMoney(tx.amount):'sem valor'}</span>
    </button>`;
  });
  const countEl = document.getElementById('tx-count');
  if (countEl) countEl.textContent = txCatFilter ? `${sorted.length} de ${all.length}, ${qaMoney(sumAmounts(sorted))}` : `${all.length} no mês`;

  document.getElementById('tx-list').innerHTML = h;
}

function renderSavingsMetrics() {
  const sum = ws => ws.reduce((s,w)=>s+(+w.amount||0),0);
  const retire = sum(savings.wallets.filter(w=>['TFSA','Canada Life','Aposentadoria','RRP'].some(k=>w.name.includes(k))));
  const total = sum(savings.wallets);
  document.getElementById('savings-hero').innerHTML = heroHtml('Total guardado', fmt(total), `${fmt(retire)} para aposentadoria e ${fmt(total-retire)} para as outras metas`);
}

const WALLET_COLORS = ['#a9c1e4','#c3b5e0','#a9ccb1','#e3cb92','#e3a99b','#9fcaca','#dbb9cc','#c5cb9b'];
function walletList() { return savings.wallets.filter(w => +w.amount || !isRetired(w.id,currentMonth)); }
function renderWalletBar() {
  const ws = walletList().map((w,i) => ({ name:w.name, color:WALLET_COLORS[i % WALLET_COLORS.length], value:+w.amount||0 }));
  document.getElementById('wallet-bar').innerHTML = splitBar(ws, ws.reduce((s,w)=>s+w.value,0), true);
}

function renderWallets() {
  savings.wallets.forEach(w => { w.amount = walletBalance(w); });
  const total = savings.wallets.reduce((s,w)=>s+(+w.amount||0),0);
  document.getElementById('wallet-list').innerHTML = walletList().map((w,i) => {
    const open = window._walletOpen === w.id, pct = total > 0 ? Math.round((+w.amount||0)/total*100) : 0;
    return `<div class="cat"><div class="line"><span class="dot" style="background:${WALLET_COLORS[i % WALLET_COLORS.length]}"></span>
      <span class="tx-main"><span class="tx-name">${esc(w.name)}</span><span class="tx-cat">${pct}% do total${w.linkId?', soma sozinha':', valor manual'}</span></span>
      <span class="money">$<input class="inl" type="number" value="${w.amount}" min="0" aria-label="Saldo de ${esc(w.name)}" onchange="setWalletManual(${w.id}, +this.value)"></span>
      <button type="button" class="more" aria-expanded="${open}" aria-label="Editar ${esc(w.name)}" onclick="toggleRow('_walletOpen',${w.id},renderWallets)">⋯</button></div>
      ${open ? `<div class="edit"><button class="btn btn-sm" onclick="renameWallet(${w.id})">Renomear</button><button class="btn btn-sm danger" onclick="removeWallet(${w.id})">Remover</button></div>` : ''}</div>`;
  }).join('');
  document.getElementById('wallet-total').textContent = fmt(total);
}
function renderRecommendations() {
  const el = document.getElementById('recommendations');
  if (!el) return;

  const m = md();
  const income = (m.income||[]).reduce((s,i)=>s+(+i.amount||0),0);

  // Budget totals by type
  const byType = {};
  (m.budget||[]).forEach(b => { byType[b.type] = (byType[b.type]||0) + (+b.budget||0); });
  const savingsBudget = byType['savings'] || 0;
  const essentials = (byType['fixed']||0) + (byType['debt']||0) + (byType['needs']||0);
  const wants = byType['wants'] || 0;
  const savingsPct = income>0 ? Math.round(savingsBudget/income*100) : 0;
  const essentialsPct = income>0 ? Math.round(essentials/income*100) : 0;

  const recs = [];

  // 1. Savings rate vs 20% benchmark
  if (savingsPct >= 20) {
    recs.push({icon:'✅', color:'#15803d', text:`Sua taxa de poupança é <strong>${savingsPct}%</strong> da renda — acima da meta de 20%. Muito bom.`});
  } else if (savingsPct >= 15) {
    recs.push({icon:'📈', color:'#a16207', text:`Você poupa <strong>${savingsPct}%</strong> da renda. Está perto da meta de 20% — se conseguir apertar um pouco os desejos, chega lá.`});
  } else {
    recs.push({icon:'⚠️', color:'#b91c1c', text:`Sua taxa de poupança é <strong>${savingsPct}%</strong>, abaixo da meta de 20%. Veja se dá pra remanejar algo dos desejos.`});
  }

  // 2. Pay yourself first
  recs.push({icon:'🎯', color:'#1e40af', text:`Mova os <strong>${fmt(savingsBudget)}</strong> de savings para as contas <strong>no começo do mês</strong>, assim que o salário cair — antes que vire gasto.`});

  // 3. Emergency fund progress
  const emGoal = savings.goals.find(g=>g.id===50);
  if (emGoal && +emGoal.target > 0) {
    const target = +emGoal.target || 0;
    const saved = goalSaved(emGoal);
    const pct = Math.round(saved/target*100);
    if (pct < 100) {
      recs.push({icon:'🛡️', color:'#7c3aed', text:`Fundo de emergência em <strong>${pct}%</strong> (${fmt(saved)} de ${fmt(target)}). Priorize completá-lo — é sua rede de segurança.`});
    } else {
      recs.push({icon:'🛡️', color:'#15803d', text:`Fundo de emergência completo (${fmt(saved)})! Pode redirecionar esse fluxo para TFSA/aposentadoria.`});
    }
  }

  // 4. Essentials weight
  if (essentialsPct > 60) {
    recs.push({icon:'🏠', color:'#a16207', text:`Seus essenciais são <strong>${essentialsPct}%</strong> da renda (aluguel de Vancouver pesa). É estrutural, não descontrole — a folga vem de otimizar aos poucos.`});
  }

  // 5. Slack / unallocated
  const totalBudget = essentials + wants + savingsBudget + (byType['provision']||0);
  const slack = income - totalBudget;
  if (slack < 50) {
    recs.push({icon:'💨', color:'#b45309', text:`Seu orçamento está quase 100% alocado (folga de ${fmt(slack)}). Deixe $100-150 livres para imprevistos.`});
  } else {
    recs.push({icon:'💨', color:'#15803d', text:`Você tem ${fmt(slack)} de folga não alocada — ótimo colchão para imprevistos.`});
  }

  // Mostra só as 3 recomendações mais relevantes (compacto)
  let h = '<div style="display:flex;flex-direction:column;gap:8px">';
  recs.slice(0,3).forEach(r => {
    h += `<div style="display:flex;gap:8px;align-items:flex-start;font-size:13px;line-height:1.5;color:var(--text)">
            <span>${r.text}</span>
    </div>`;
  });
  h += '</div>';
  el.innerHTML = h;
}

function renderRetirementProjection() {
  const retEl = document.getElementById('retirement-projection');
  if(!retEl) return;

  function fvAnnuity(pmt, rAnnual, years) {
    const r = rAnnual/12, n = years*12;
    return pmt * ((1+r)**n - 1) / r;
  }
  function fvLumpSum(pv, rAnnual, years) {
    return pv * (1 + rAnnual/12)**(years*12);
  }

  const r = 0.06;
  // Premissas pessoais ficam nos dados (savings.retirement), nao no codigo
  const plan = savings.retirement || {};
  const rrpMonthly = +plan.rrpMonthly || 0, tfsaMonthly = +plan.tfsaMonthly || 0, extra1 = +plan.extraPhase2 || 0, extra2 = +plan.extraPhase3 || 0;
  const tfsa = savings.wallets.find(w=>w.name.includes('TFSA'));
  const cl = savings.wallets.find(w=>w.name.includes('Canada Life'));
  const extra = savings.wallets.find(w=>w.name.includes('Aposentadoria')||w.name.includes('Extra'));

  const tfsaNow = tfsa?+tfsa.amount:0;
  const clNow = cl?+cl.amount:0;
  const extraNow = extra?+extra.amount:0;

  const rrpFv = fvAnnuity(rrpMonthly, r, 28);
  const tfsaFv = fvLumpSum(tfsaNow, r, 28) + fvAnnuity(tfsaMonthly, r, 28);
  const clFv = fvLumpSum(clNow, r, 28);
  const extraFv = fvAnnuity(extra1, r, 4) + fvAnnuity(extra2, r, 24); // phase3 projection
  const totalProjected = rrpFv + tfsaFv + clFv + extraFv;
  const target = +plan.target || 0;
  const gap = Math.max(0, target - totalProjected);
  const pct = Math.min(100, target > 0 ? Math.round(totalProjected/target*100) : 0);

  const items = [
    {label:'Canada Life RRP', value: rrpFv, note:`${fmt(rrpMonthly)}/mês × 28 anos @ 6%`, color:'#c3b5e0'},
    {label:'TFSA VGRO (ambos)', value: tfsaFv, note:`${fmt(tfsaNow)} atual + ${fmt(tfsaMonthly)}/mês @ 6%`, color:'#a9c1e4'},
    {label:'Canada Life atual crescendo', value: clFv, note:`${fmt(clNow)} atual @ 6%`, color:'#a9ccb1'},
    {label:'Investimentos extras', value: extraFv, note:`${fmt(extra1)}/mês fase 2 + ${fmt(extra2)}/mês fase 3`, color:'#e3cb92'},
  ];

  let h = `
  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,240px),1fr));gap:20px;margin-bottom:16px">
    <div>
      <div style="font-size:13px;color:var(--text2);margin-bottom:6px">Projeção em 28 anos</div>
      <div style="font-size:34px;font-weight:600;color:var(--text);font-family:'Figtree',monospace;letter-spacing:-1px">${fmt(totalProjected)}</div>
      <div style="font-size:13px;color:var(--text2);margin-top:4px">de ${fmt(target)} necessários</div>
      <div style="margin-top:10px;height:8px;background:var(--bg4);border-radius:4px;overflow:hidden">
        <div style="height:100%;width:${pct}%;background:#7288b3;border-radius:4px;transition:width .5s"></div>
      </div>
      <div style="font-size:13px;color:var(--text2);margin-top:4px;font-weight:600">${pct}% do caminho</div>
    </div>
    <div>
      <div style="font-size:13px;color:var(--text2);margin-bottom:8px">Composição do portfólio</div>
      ${items.map(x=>`<div style="display:flex;justify-content:space-between;align-items:center;padding:5px 0;border-bottom:1px solid var(--border)">
        <div><span style="display:inline-block;width:8px;height:8px;background:${x.color};border-radius:50%;margin-right:6px"></span><span style="font-size:13px;color:var(--text2)">${x.label}</span><br><span style="font-size:13px;color:var(--text2);margin-left:14px">${x.note}</span></div>
        <span style="font-size:13px;font-weight:600;white-space:nowrap">${fmt(x.value)}</span>
      </div>`).join('')}
    </div>
  </div>
  <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(90px,1fr));gap:10px;padding:12px 0;margin-top:4px">
    <div style="text-align:center"><div style="font-size:13px;color:var(--text2);font-weight:600">Gap restante</div><div style="font-size:16px;font-weight:600;color:${gap>0?'var(--red)':'var(--green)'};font-family:'Figtree',monospace">${gap>0?fmt(gap):'✓ OK'}</div></div>
    <div style="text-align:center"><div style="font-size:13px;color:var(--text2);font-weight:600">Renda mensal aposentadoria</div><div style="font-size:16px;font-weight:600;color:var(--text);font-family:'Figtree',monospace">${fmt(+plan.incomeMonthly||0)}</div></div>
    <div style="text-align:center"><div style="font-size:13px;color:var(--text2);font-weight:600">Anos até aposentadoria</div><div style="font-size:16px;font-weight:600;color:var(--text);font-family:'Figtree',monospace">28 anos</div></div>
  </div>
  <div style="margin-top:12px;padding:18px 0 0;border-top:1px solid var(--border)">
    <div style="font-size:13px;font-weight:600;color:var(--text);margin-bottom:8px">Recomendações</div>
    <div style="display:flex;flex-direction:column;gap:7px;font-size:14px;color:var(--text2);line-height:1.5">
      <div><strong>VGRO</strong> (80/20) é bom para 28 anos. Após os 40, considere migrar parte para <strong>XBAL</strong> (60/40).</div>
      <div><strong>CPP + OAS</strong> do governo somam ~<strong>$3.300-3.900/mês</strong> para o casal a partir dos 65 (extra além dos seus investimentos).</div>
      <div>Acordo Brasil-Canadá (2014): o CPP acumulado pode ser recebido no Brasil se voltarem. Nada se perde.</div>
    </div>
    <div style="margin-top:8px;font-size:13px;color:var(--text2);font-style:italic">Estimativas. Veja seu CPP real no My Service Canada Account.</div>
  </div>

  <!-- PLANO POR FAIXA ETÁRIA -->
  <div style="margin-top:14px;padding:18px 0 0;border-top:1px solid var(--border)">
    <div style="font-size:13px;font-weight:600;color:var(--text);margin-bottom:10px">O que fazer em cada fase</div>
    <div style="display:flex;flex-direction:column;gap:10px;font-size:13px;color:var(--text2);line-height:1.55">

      <div style="padding-bottom:9px;border-bottom:1px solid var(--border)">
        <strong style="color:var(--text)">Agora → 35 anos · Acumular no automático</strong><br>
        • Maximizar o <strong>TFSA</strong> primeiro (limite 2027: $7.500 cada, confirme seu espaço no My CRA). Prioridade sobre RRSP enquanto a renda for média — retirada tax-free e sem afetar OAS no futuro.<br>
        • Manter <strong>VGRO</strong> (80/20) — horizonte longo, deixa render.<br>
        • Continuar o <strong>Canada Life RRP</strong> (pega o match do empregador = dinheiro grátis).<br>
        • Construir o fundo de emergência até a meta.
      </div>

      <div style="padding-bottom:9px;border-bottom:1px solid var(--border)">
        <strong style="color:var(--text)">35 → 45 anos · Otimizar impostos</strong><br>
        • Quando a renda subir, começar a usar o <strong>RRSP</strong> nos anos de renda mais alta (reduz imposto hoje).<br>
        • Se pensarem em casa própria: <strong>FHSA</strong> (First Home Savings Account) combina vantagens de RRSP + TFSA.<br>
        • Revisar alocação: após os 40, considerar migrar 20-30% do VGRO para <strong>XBAL</strong> (60/40) — menos risco.
      </div>

      <div style="padding-bottom:9px;border-bottom:1px solid var(--border)">
        <strong style="color:var(--text)">45 → 55 anos · Reta final da acumulação</strong><br>
        • Maximizar aportes — são os anos de maior renda e maior poder de composição.<br>
        • Reduzir risco gradualmente (mais renda fixa conforme se aproxima dos 55).<br>
        • Confirmar tempo de residência no Canadá: <strong>20 anos</strong> garantem OAS cheia mesmo morando fora depois.
      </div>

      <div>
        <strong style="color:var(--text)">55+ · Aposentadoria e retiradas</strong><br>
        • Aposentando aos 55: viver do TFSA/investimentos até os benefícios do governo começarem.<br>
        • CPP pode começar dos 60 aos 70 (quanto mais tarde, maior o valor). OAS aos 65.<br>
        • Converter <strong>RRSP → RRIF até os 71 anos</strong> (obrigatório). Fazer retiradas pequenas cedo evita imposto alto depois.<br>
        • Após os 65, <strong>dividir renda de pensão</strong> com o cônjuge reduz imposto do casal.
      </div>
    </div>
  </div>

  <!-- DOCUMENTAÇÃO A JUNTAR AGORA -->
  <div style="margin-top:12px;padding:18px 0 0;border-top:1px solid var(--border)">
    <div style="font-size:13px;font-weight:600;color:var(--text);margin-bottom:10px">Documentação para juntar desde já</div>
    <div style="font-size:13px;color:var(--text2);line-height:1.7">
      Guardar isso agora evita dor de cabeça daqui a décadas (especialmente pela saída fiscal do Brasil):<br><br>
      • <strong>Registros de contribuição CPP</strong> — criar conta no <strong>My Service Canada Account</strong> e salvar o extrato anual. Comprova quanto vocês acumularam.<br>
      • <strong>Notice of Assessment (NOA)</strong> da CRA de cada ano — guardar todos. Provam renda e espaço de contribuição de RRSP/TFSA.<br>
      • <strong>Comprovantes de residência no Canadá</strong> (contas, contratos de aluguel, registros de entrada/saída) — contam para os 20 anos que garantem OAS cheia no exterior.<br>
      • <strong>Extratos anuais de TFSA, RRSP e Canada Life</strong> — histórico de aportes e crescimento.<br>
      • <strong>Documentos da saída fiscal do Brasil</strong> — a Declaração de Saída Definitiva e o comprovante. Importantes se um dia acionarem o acordo Brasil-Canadá.<br>
      • <strong>Tempo de contribuição no INSS (Brasil)</strong>, se houver — o acordo permite somar os períodos dos dois países.
    </div>
    <div style="margin-top:8px;font-size:13px;color:var(--text2);font-style:italic">Dica: crie uma pasta digital "Aposentadoria" e salve um PDF por ano de cada item.</div>
  </div>`;
  retEl.innerHTML = h;
}

function renderGoals() {
  const list = savings.goals.filter(g=>!isRetired(g.id,currentMonth)).sort((a,b)=>(a.priority??99)-(b.priority??99));
  document.getElementById('goals-list').innerHTML = list.map(g => {
    const now = goalSaved(g), has = +g.target > 0, pct = has ? clamp(now/g.target*100,0,100) : 0, open = window._goalOpen === g.id;
    return `<div class="cat"><div class="line"><span class="tx-main"><span class="tx-name">${esc(g.name)}</span><span class="tx-cat">${has ? `${fmt(now)} de ${fmt(g.target)}` : `${fmt(now)}, sem alvo fixo`}</span></span>
      <span class="tx-amt">${has ? (pct > 0 && pct < 1 ? '<1' : Math.round(pct)) + '%' : ''}</span>
      <button type="button" class="more" aria-expanded="${open}" aria-label="Editar ${esc(g.name)}" onclick="toggleRow('_goalOpen',${g.id},renderGoals)">⋯</button></div>
      ${has ? `<div class="thin"><div style="width:${pct.toFixed(1)}%;background:#7288b3"></div></div>` : ''}
      ${open ? `<div class="edit">${g.note?`<p>${esc(g.note)}</p>`:''}
        <label>Objetivo <input type="number" value="${+g.target||0}" min="0" onchange="savings.goals.find(x=>x.id===${g.id}).target=+this.value;renderGoals();renderSavingsMetrics();renderRecommendations();renderRetirementProjection();autoSave()"></label>
        <label>Tenho hoje <input type="number" value="${now}" min="0" onchange="setGoalSaved(${g.id},+this.value)"></label>
        <button class="btn btn-sm" onclick="renameGoal(${g.id})">Renomear</button></div>` : ''}</div>`;
  }).join('');
}
function renderProvisions() {
  const el = document.getElementById('sf-pool');
  if (!el) return;
  const c = caixinhaUntil(currentMonth), p = provItemOf(currentMonth);
  const list = p ? md().transactions.filter(t => t.cat === p.id).sort((a,b)=>(b.date||'').localeCompare(a.date||'') || b.id-a.id) : [];
  document.getElementById('sf-hero').innerHTML = heroHtml('Disponível na caixinha', fmt(c.saldo),
    c.saiu > c.entrou + c.anterior ? `passou ${fmt(c.saiu - c.entrou - c.anterior)}, que saiu da renda do mês` : 'o que sobra passa para o mês seguinte');
  el.innerHTML = `<div class="sec">
    <div class="line"><span class="tx-main tx-name">Veio do mês anterior</span><span class="tx-amt">${fmt(c.anterior)}</span></div>
    <div class="line"><label class="tx-main tx-name" for="sf-monthly">Entra neste mês</label><span class="money">$<input class="inl" id="sf-monthly" type="number" value="${c.entrou}" min="0" onchange="sfSetMonthly(+this.value)"></span></div>
    <div class="line"><span class="tx-main tx-name">Saiu neste mês</span><span class="tx-amt">${fmt(c.saiu)}</span></div></div>
    <div class="sec"><div class="ov-head"><h3>Gastos da caixinha</h3><span>${list.length} no mês</span></div>
    ${list.map(t => `<button type="button" class="tx-item" onclick="openQuickAdd({id:${t.id}})" aria-label="Editar ${esc(t.desc||'gasto')}, ${qaMoney(t.amount)}">
      <span class="tx-main"><span class="tx-name">${esc(t.desc||p.name)}</span><span class="tx-cat">${t.date ? new Date(t.date+'T12:00:00').toLocaleDateString('pt-BR',{day:'numeric',month:'short'}) : ''}</span></span>
      <span class="tx-amt${+t.amount?'':' zero'}">${+t.amount?qaMoney(t.amount):'sem valor'}</span></button>`).join('') || '<div class="empty">Nenhum gasto da caixinha neste mês.</div>'}
    <p class="hint">São os mesmos gastos de "${esc(p?p.name:'Sinking Funds')}" na aba Gastos. Lance em um lugar só.</p></div>`;
}

// ═══════════════════════════════════════════════════════════
// WEEKLY REPORT
// ═══════════════════════════════════════════════════════════

function renderWeeklyReport(reportObj) {
  const contentEl = document.getElementById('weekly-report-content');
  const loadingEl = document.getElementById('report-loading');
  const dateLbl = document.getElementById('report-date-label');
  if (!contentEl) return;

  if (loadingEl) loadingEl.style.display = 'none';
  contentEl.style.display = 'block';
  contentEl.innerHTML = reportObj.html;
  if (dateLbl) dateLbl.textContent = reportObj.week || '';
}


function renderHistory() {
  const el = document.getElementById('history-trend');
  if (!el) return;

  const monthKeys = Object.keys(data).map(Number).filter(k => k === currentMonth || (data[k].transactions||[]).length).sort((a,b)=>a-b);
  const usedMonths = monthKeys.filter(k => (data[k].transactions||[]).length);
  if (monthKeys.length < 2) {
    el.innerHTML = '<div class="empty">Histórico aparecerá conforme você usar o app em meses diferentes.</div>';
    return;
  }

  // ── Selected months (default last 6) ──
  if (!window._historyMonths) window._historyMonths = usedMonths.slice(-6);
  window._historyMonths = window._historyMonths.filter(m => monthKeys.includes(m));
  if (window._historyMonths.length === 0) window._historyMonths = usedMonths.slice(-6);
  const selMonths = window._historyMonths.slice().sort((a,b)=>a-b);

  // ── All comparable categories (reference = current month budget) ──
  const allCats = md().budget.filter(b => ['needs','wants','savings'].includes(b.type));
  const allCatIds = allCats.map(c => c.id);

  // ── Selected categories (default = all) ──
  if (!window._historyCats) window._historyCats = allCatIds.slice();
  window._historyCats = window._historyCats.filter(id => allCatIds.includes(id));
  if (window._historyCats.length === 0 && !window._historyCatsCleared) window._historyCats = allCatIds.slice();
  const selCats = allCats.filter(c => window._historyCats.includes(c.id));

  // ── Month selector chips ──
  let h = '<div style="display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px;align-items:center">';
  h += '<span style="font-size:13px;color:var(--text3);margin-right:2px">Meses:</span>';
  monthKeys.forEach(mk => {
    const on = selMonths.includes(mk);
    h += `<button onclick="toggleHistoryMonth(${mk})" style="
      font-size:13px;padding:4px 10px;border-radius:14px;cursor:pointer;white-space:nowrap;
      border:1px solid ${on?'var(--accent)':'var(--border2)'};
      background:${on?'var(--accent)':'transparent'};
      color:${on?'#fff':'var(--text2)'};font-weight:${on?'600':'400'};transition:all .12s">
      ${monthShort(mk)}</button>`;
  });
  h += '</div>';

  // ── Category selector — compact dropdown ──
  const totalCats = allCats.length;
  const selCount = window._historyCats.length;
  const open = !!window._historyCatsOpen;
  h += '<div style="margin-bottom:12px;position:relative">';
  h += `<button onclick="toggleHistoryCatPanel()" style="
    font-size:13px;padding:6px 12px;border-radius:8px;cursor:pointer;
    border:1px solid var(--border2);background:var(--bg3);color:var(--text2);
    display:inline-flex;align-items:center;gap:8px">
    <span>Categorias <strong style="color:var(--accent)">${selCount}/${totalCats}</strong></span>
    <span style="font-size:13px;transform:rotate(${open?'180':'0'}deg);transition:transform .15s">▾</span>
  </button>`;

  if (open) {
    h += `<div style="margin-top:8px;padding:10px;border:1px solid var(--border2);border-radius:10px;background:var(--bg);box-shadow:0 4px 12px rgba(0,0,0,0.06)">`;
    // Quick actions
    h += `<div style="display:flex;gap:8px;margin-bottom:8px;padding-bottom:8px;border-bottom:1px solid var(--border)">
      <button onclick="historyCatsAll()" style="font-size:13px;padding:3px 10px;border-radius:6px;cursor:pointer;border:1px solid var(--border2);background:transparent;color:var(--accent);font-weight:500">Selecionar todas</button>
      <button onclick="historyCatsClear()" style="font-size:13px;padding:3px 10px;border-radius:6px;cursor:pointer;border:1px solid var(--border2);background:transparent;color:var(--text3)">Limpar</button>
    </div>`;
    // Checkbox rows in a responsive grid
    h += '<div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:4px">';
    allCats.forEach(cat => {
      const on = window._historyCats.includes(cat.id);
        h += `<label style="display:flex;align-items:center;gap:7px;padding:5px 6px;border-radius:6px;cursor:pointer;font-size:13px;color:var(--text2)" onmouseover="this.style.background='var(--bg3)'" onmouseout="this.style.background='transparent'">
        <input type="checkbox" ${on?'checked':''} onchange="toggleHistoryCat(${cat.id})" style="cursor:pointer;accent-color:var(--accent)">
        <span style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(cat.name)}</span>
      </label>`;
    });
    h += '</div></div>';
  }
  h += '</div>';

  if (selMonths.length < 1) { el.innerHTML = h + '<div class="empty">Selecione ao menos um mês.</div>'; return; }
  if (selCats.length < 1)   { el.innerHTML = h + '<div class="empty">Selecione ao menos uma categoria.</div>'; return; }

  // ── Table ──
  h += '<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:13px">';
  h += '<thead><tr><th style="text-align:left;padding:6px 8px;color:var(--text3);font-weight:600;position:sticky;left:0;background:var(--bg)">Categoria</th>';
  selMonths.forEach(mk => {
    h += `<th style="text-align:right;padding:6px 8px;color:var(--text3);font-weight:600;white-space:nowrap">${monthShort(mk)}</th>`;
  });
  h += '</tr></thead><tbody>';

  selCats.forEach(cat => {
    h += `<tr style="border-top:1px solid var(--border)"><td style="text-align:left;padding:6px 8px;white-space:nowrap;position:sticky;left:0;background:var(--bg)">${esc(cat.name)}</td>`;
    let prev = null;
    selMonths.forEach(mk => {
      const month = data[mk];
      const spent = (month && month.transactions)
        ? month.transactions.filter(t => t.cat === cat.id).reduce((s,t)=>s+(+t.amount||0),0)
        : 0;
      let color = 'var(--text2)';
      if (prev !== null && spent > 0 && prev > 0) {
        if (spent > prev * 1.1) color = 'var(--red)';
        else if (spent < prev * 0.9) color = 'var(--green)';
      }
      h += `<td style="text-align:right;padding:6px 8px;font-family:'Figtree',monospace;color:${color};white-space:nowrap">${spent>0?fmt(spent):'—'}</td>`;
      prev = spent;
    });
    h += '</tr>';
  });

  // Total row (only selected categories)
  h += `<tr style="border-top:2px solid var(--border2);font-weight:600"><td style="text-align:left;padding:6px 8px;position:sticky;left:0;background:var(--bg)">Total (selecionadas)</td>`;
  selMonths.forEach(mk => {
    const month = data[mk];
    const total = (month && month.transactions)
      ? month.transactions.filter(t => window._historyCats.includes(t.cat)).reduce((s,t)=>s+(+t.amount||0),0)
      : 0;
    h += `<td style="text-align:right;padding:6px 8px;font-family:'Figtree',monospace;white-space:nowrap">${total>0?fmt(total):'—'}</td>`;
  });
  h += '</tr></tbody></table></div>';
  h += '<div style="font-size:13px;color:var(--text3);margin-top:8px;font-style:italic">Vermelho: subiu &gt;10% vs mês anterior selecionado &nbsp; Verde: caiu &gt;10%</div>';

  el.innerHTML = h;
}

function toggleHistoryMonth(mk) {
  if (!window._historyMonths) window._historyMonths = [];
  const i = window._historyMonths.indexOf(mk);
  if (i >= 0) window._historyMonths.splice(i, 1);
  else window._historyMonths.push(mk);
  renderHistory();
}

function toggleHistoryCat(id) {
  if (!window._historyCats) window._historyCats = [];
  const i = window._historyCats.indexOf(id);
  if (i >= 0) window._historyCats.splice(i, 1);
  else window._historyCats.push(id);
  window._historyCatsCleared = (window._historyCats.length === 0);
  renderHistory();
}

function toggleHistoryCatPanel() {
  window._historyCatsOpen = !window._historyCatsOpen;
  renderHistory();
}

function historyCatsAll() {
  const allCatIds = md().budget.filter(b => ['needs','wants','savings'].includes(b.type)).map(c=>c.id);
  window._historyCats = allCatIds.slice();
  window._historyCatsCleared = false;
  window._historyCatsOpen = true;
  renderHistory();
}

function historyCatsClear() {
  window._historyCats = [];
  window._historyCatsCleared = true;
  window._historyCatsOpen = true;
  renderHistory();
}



// ═══════════ #3 ESPAÇO REGISTRADO TFSA/RRSP ═══════════
function renderRegisteredRoom() {
  const el = document.getElementById('registered-room-card');
  if (!el) return;
  if (!savings.registeredRoom) savings.registeredRoom = {tfsaUsed:0,tfsaLimit:0,rrspUsed:0,rrspLimit:0};
  const r = savings.registeredRoom;

  function bar(label, used, limit, color) {
    const pct = limit>0 ? Math.min(100, Math.round(used/limit*100)) : 0;
    const left = Math.max(0, limit-used);
    return `<div style="margin-bottom:12px">
      <div style="display:flex;justify-content:space-between;font-size:13px;margin-bottom:4px">
        <span style="font-weight:600;color:var(--text2)">${label}</span>
        <span style="color:var(--text3)">${limit>0?pct+'%':'—'}</span>
      </div>
      <div style="height:7px;background:var(--bg4);border-radius:4px;overflow:hidden;margin-bottom:5px">
        <div style="height:100%;width:${pct}%;background:${color};border-radius:4px"></div>
      </div>
      <div style="display:flex;gap:10px;font-size:13px;color:var(--text3);flex-wrap:wrap">
        <span>Usado: $<input type="number" value="${used}" min="0" style="width:64px;border:none;border-bottom:1px dashed var(--border2);background:transparent;font-size:13px;color:var(--text2)" onchange="savings.registeredRoom.${label==='TFSA'?'tfsaUsed':'rrspUsed'}=+this.value;renderRegisteredRoom();autoSave()"></span>
        <span>Limite: $<input type="number" value="${limit}" min="0" style="width:70px;border:none;border-bottom:1px dashed var(--border2);background:transparent;font-size:13px;color:var(--text2)" onchange="savings.registeredRoom.${label==='TFSA'?'tfsaLimit':'rrspLimit'}=+this.value;renderRegisteredRoom();autoSave()"></span>
        ${limit>0?`<span style="color:var(--green);font-weight:600">Disponível: ${fmt(left)}</span>`:''}
      </div>
    </div>`;
  }

  el.innerHTML = `<div class="card" style="margin-bottom:16px">
    <div class="card-header"><h3>Espaço registrado (TFSA / RRSP)</h3><span class="sub">preencha com os valores da CRA</span></div>
    ${bar('TFSA', +r.tfsaUsed||0, +r.tfsaLimit||0, '#a9c1e4')}
    ${bar('RRSP', +r.rrspUsed||0, +r.rrspLimit||0, '#c3b5e0')}
    <div style="font-size:13px;color:var(--text3);font-style:italic;margin-top:4px">Veja seu espaço exato no My CRA Account. Passar do limite gera multa de 1%/mês.</div>
  </div>`;
}

// ═══════════ #5 COMPARAÇÃO MÊS A MÊS ═══════════
function renderMonthComparison() {
  const el = document.getElementById('month-comparison-card');
  if (!el) return;

  // Compare current month vs previous month with data
  const monthsWithData = Object.keys(data).map(Number).filter(mk => (data[mk].transactions||[]).length>0).sort((a,b)=>a-b);
  if (!md().transactions.length) { el.innerHTML = ''; return; }  // mes sem gastos: nada a comparar
  const curIdx = monthsWithData.indexOf(currentMonth);
  const prevMonth = curIdx > 0 ? monthsWithData[curIdx-1] : (monthsWithData.filter(m=>m<currentMonth).pop());

  if (prevMonth === undefined || prevMonth === null) {
    el.innerHTML = '';
    return;
  }

  function spentByType(mk) {
    const m = data[mk];
    const budgetMap = {};
    (m.budget||[]).forEach(b => budgetMap[b.id]=b.type);
    const totals = {};
    (m.transactions||[]).forEach(t => {
      const type = budgetMap[t.cat] || 'outros';
      totals[type] = (totals[type]||0) + (+t.amount||0);
    });
    return totals;
  }

  const cur = spentByType(currentMonth);
  const prev = spentByType(prevMonth);
  const curTotal = Object.values(cur).reduce((s,v)=>s+v,0);
  const prevTotal = Object.values(prev).reduce((s,v)=>s+v,0);
  const diff = curTotal - prevTotal;
  const diffPct = prevTotal>0 ? Math.round(diff/prevTotal*100) : 0;

  const typeLabels = {debt:'Dívidas',fixed:'Fixos',needs:'Necessidades',wants:'Desejos',savings:'Poupança',provision:'Provisões',outros:'Outros'};
  const allTypes = [...new Set([...Object.keys(cur), ...Object.keys(prev)])];

  let rows = '';
  allTypes.forEach(t => {
    const c = cur[t]||0, p = prev[t]||0, d = c-p;
    if (c===0 && p===0) return;
    const color = d>0 ? 'var(--red)' : d<0 ? 'var(--green)' : 'var(--text3)';
    const arrow = d>0 ? '↑' : d<0 ? '↓' : '=';
    rows += `<div style="display:flex;justify-content:space-between;align-items:center;padding:6px 0;border-top:1px solid var(--border);font-size:13px">
      <span style="color:var(--text2)">${typeLabels[t]||t}</span>
      <div style="display:flex;gap:12px;align-items:center">
        <span style="color:var(--text3);font-family:'Figtree',monospace">${fmt(p)}</span>
        <span style="color:var(--text3)">→</span>
        <span style="font-family:'Figtree',monospace;font-weight:600">${fmt(c)}</span>
        <span style="color:${color};font-size:13px;font-weight:600;min-width:52px;text-align:right">${arrow} ${fmt(Math.abs(d))}</span>
      </div>
    </div>`;
  });

  el.innerHTML = `<div class="card" style="margin-bottom:16px">
    <div class="card-header"><h3>${monthShort(prevMonth)} → ${monthShort(currentMonth)}</h3><span class="sub">comparação de gastos</span></div>
    <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;padding:8px 10px;background:var(--bg3);border-radius:8px">
      <span style="font-size:13px;color:var(--text2);font-weight:600">Total gasto</span>
      <div style="display:flex;gap:10px;align-items:center">
        <span style="font-family:'Figtree',monospace;font-weight:600;font-size:14px">${fmt(curTotal)}</span>
        <span style="font-size:13px;font-weight:600;color:${diff>0?'var(--red)':'var(--green)'}">${diff>0?'↑':'↓'} ${fmt(Math.abs(diff))} (${diff>0?'+':''}${diffPct}%)</span>
      </div>
    </div>
    ${rows}
  </div>`;
}


// ═══════════ CONTROLE R$ (dinheiro em reais vindo do Brasil) ═══════════
function renderBrlTracker() {
  const el = document.getElementById('brl-tracker');
  if (!el) return;
  if (!savings.brlTracker) savings.brlTracker = {metaBrl:0, trazidoBrl:0, cadRecebido:0, note:''};
  const t = savings.brlTracker;
  const meta = +t.metaBrl || 0;
  const trazido = +t.trazidoBrl || 0;
  const cad = +t.cadRecebido || 0;
  const faltaBrl = Math.max(0, meta - trazido);
  const pct = meta>0 ? Math.round(trazido/meta*100) : 0;

  el.innerHTML = `<div class="card" style="margin-bottom:16px;background:linear-gradient(135deg, rgba(34,197,94,0.06), rgba(250,204,21,0.05));border:1px solid rgba(34,197,94,0.2)">
    <div class="card-header"><h3>Dinheiro do Brasil</h3><span class="sub">controle do que já trouxe</span></div>
    <div style="display:flex;gap:18px;flex-wrap:wrap;align-items:flex-end;margin-bottom:12px">
      <div>
        <div style="font-size:13px;color:var(--text3);margin-bottom:3px">Meta (R$)</div>
        <div style="font-size:20px;font-weight:600;color:var(--text2);font-family:'Figtree',monospace">R$ ${meta.toLocaleString('pt-BR')}</div>
      </div>
      <div>
        <div style="font-size:13px;color:var(--text3);margin-bottom:3px">Já trouxe (R$)</div>
        <div style="display:flex;align-items:center;gap:3px;background:var(--bg3);border:1px solid var(--border2);border-radius:8px;padding:4px 10px">
          <span style="font-size:13px;color:var(--text3)">R$</span>
          <input type="number" value="${trazido}" min="0" style="width:100px;border:none;background:transparent;font-size:16px;font-weight:600;color:var(--green)" onchange="savings.brlTracker.trazidoBrl=+this.value;renderBrlTracker();autoSave()">
        </div>
      </div>
      <div>
        <div style="font-size:13px;color:var(--text3);margin-bottom:3px">Tenho em dólares (C$)</div>
        <div style="display:flex;align-items:center;gap:3px;background:var(--bg3);border:1px solid var(--border2);border-radius:8px;padding:4px 10px">
          <span style="font-size:13px;color:var(--text3)">C$</span>
          <input type="number" value="${cad}" min="0" style="width:90px;border:none;background:transparent;font-size:16px;font-weight:600;color:var(--text)" onchange="savings.brlTracker.cadRecebido=+this.value;renderBrlTracker();autoSave()">
        </div>
      </div>
    </div>
    <div style="height:8px;background:var(--bg4);border-radius:5px;overflow:hidden;margin-bottom:6px">
      <div style="height:100%;width:${pct}%;background:#7288b3;border-radius:5px"></div>
    </div>
    <div style="display:flex;justify-content:space-between;font-size:13px;color:var(--text3)">
      <span>${pct}% trazido</span>
      <span>Falta trazer: R$ ${faltaBrl.toLocaleString('pt-BR')}</span>
    </div>
    <div style="margin-top:10px">
      <input type="text" value="${esc(t.note||'')}" placeholder="Nota (ex: presente da mãe, aguardando próxima remessa...)" style="width:100%;font-size:13px;padding:6px 8px;border-radius:6px;border:1px solid var(--border2);background:var(--bg3)" onchange="savings.brlTracker.note=this.value;autoSave()">
    </div>
  </div>`;
}
