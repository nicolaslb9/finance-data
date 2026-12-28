// ===== N&J Budget — Budget & Income Module =====

function totalIncome() { return md().income.reduce((s,i)=>s+(+i.amount||0),0); }
function getIncome(id) { return md().income.find(x=>x.id===id); }
function removeIncome(id) { if(!confirm('Remover esta linha de renda?')) return; md().income = md().income.filter(x=>x.id!==id); render(); autoSave(); }
function addIncome() { md().income.push({id:newUid(),label:'Nova renda',amount:0}); render(); autoSave(); }

function syncBudgetMonthSelect() {
  const sel = document.getElementById('budget-month-sel');
  if (!sel) return;
  sel.innerHTML = monthOptionsHtml();
}

function getBudget(id) { return md().budget.find(x=>x.id===id); }
function removeBudget(id) { const b=getBudget(id);
  const n = md().transactions.filter(t=>t.cat===id).length;
  if (n) { alert(`"${b?b.name:''}" tem ${n} gasto(s) neste mês (${fmt(spentForCat(id))}). Mude a categoria deles ou apague-os antes, senão eles somem dos totais.`); return; }
  if(!confirm(`Remover a categoria "${b?b.name:''}"?`)) return; md().budget = md().budget.filter(x=>x.id!==id); render(); renderBudgetOverview(); autoSave(); }
function addBudgetItem() {
  // Ask for the name first — no manual rename step needed
  const name = prompt('Nome da nova categoria (pode usar emoji):', '');
  if (name === null) return;            // cancelled — don't create anything
  const finalName = name.trim() || 'Nova categoria';

  md().budget.push({id:newUid(), name:finalName, type:'needs', budget:0});
  render(); renderBudgetOverview(); autoSave();
}

function renameBudget(id) {
  const b = getBudget(id);
  if (!b) return;
  const v = prompt('Renomear categoria (pode usar emoji):', b.name);
  if (v !== null && v.trim()) { b.name = v.trim(); render(); autoSave(); }
}

