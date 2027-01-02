// Ecrãs da app. Os cálculos estão em calc.js e a gravação em store.js.
{
const $=id=>document.getElementById(id), esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const eur=c=>(Math.round(c)/100).toLocaleString('pt-PT',{style:'currency',currency:'EUR'}), num=n=>n.toLocaleString('pt-PT',{maximumFractionDigits:3});
const pad=n=>String(n).padStart(2,'0'), today=()=>{const d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
const TXT={compra:['Nova compra','Editar compra','Compra'],venda:['Nova venda','Editar venda','Venda'],encomenda:['Nova encomenda','Editar encomenda','Encomenda'],despesa:['Nova despesa','Editar despesa','Despesa']};
const MANY={compra:['compra','compras','Registar compra'],venda:['venda','vendas','Registar venda'],encomenda:['encomenda','encomendas','Registar encomenda'],despesa:['despesa','despesas','Registar despesa'],perda:['saída sem venda','saídas sem venda','Tirar do stock']};
const FIELDS=['product','qty','mode','value','date','sale','client','contact','due','memo'];
const host=window.claude?.use?window.claude:window.Loja;
let kind='compra',caixa=null,gPick=null,gOver=null;
let metas=new Map(),prod=null,shot=null,auto='',autoSale='';
let costs=new Map(),units1=new Map(),orders=[],otab='abertas',voided=null;const find=id=>regs.find(r=>r.id===id)||orders.find(r=>r.id===id);
let regs=[],ready=false,col=null,downloads=null,period=today().slice(0,7),edit=null,dateTouched=false,undo=null,tTimer,busy=false;

// Pergunta antes de sair ou apagar. Devolve true só se a pessoa confirmar.
let answer=null;
function ask(title,text,yes,no='Continuar aqui'){
  if(answer)return Promise.resolve(false);
  $('cT').textContent=title;$('cMsg').textContent=text;$('cYes').textContent=yes;$('cNo').textContent=no;$('cdlg').showModal();$('cNo').focus();
  return new Promise(r=>answer=r);
}
function reply(v){const r=answer;answer=null;if($('cdlg').open)$('cdlg').close();r?.(v)}
window.perguntar=ask;
async function leave(g){if(busy||!g.open)return;if(await ask('Queres mesmo sair?','O que escreveste e ainda não guardaste perde-se.','Sair sem guardar','Continuar a editar')&&!busy)g.close()}
const note=m=>{$('note').hidden=!m;$('note').textContent=m||''};
function label(){if(period.length===4)return period;const [y,m]=period.split('-');const s=new Date(+y,m-1,1).toLocaleDateString('pt-PT',{month:'long'});return s[0].toUpperCase()+s.slice(1)+' '+y}
// Verde para o que entra ou dá lucro, vermelho para o que sai ou dá prejuízo, sem cor no zero.
const tone=c=>Math.round(c)>0?'pos':Math.round(c)<0?'neg':'';
function money(id,c,t=''){$(id).textContent=eur(c);$(id).className=t}
const hue=k=>[...k].reduce((h,c)=>(h*31+c.charCodeAt(0))%6,7);
const face=p=>{const f=metas.get(p.key)?.photo;return `<i class="face f${hue(p.key)}"${f?` data-photo="${esc(f)}"`:''} aria-hidden="true">${esc([...p.name][0]?.toLocaleUpperCase('pt'))}</i>`};
const priceOf=k=>{const v=metas.get(k)?.price;return Number.isInteger(v)&&v>=0?v:null},dec=c=>(c/100).toFixed(2).replace('.',',');
function fill(){if(host?.photos)document.querySelectorAll($('v-produtos').hidden?'#picks [data-photo]':'[data-photo]').forEach(el=>{const p=el.dataset.photo;el.removeAttribute('data-photo');host.photos.get(p).then(u=>{const i=new Image();i.alt='';i.onload=()=>el.replaceChildren(i);i.src=u}).catch(()=>el.setAttribute('data-photo',p))})}
const ICON={perda:'<path d="M4 13v7h16v-7M12 4v11M7 10l5 5 5-5"/>',compra:'<path d="M4 8h16l-1.5 12h-13zM8.5 8a3.5 3.5 0 0 1 7 0"/>',venda:'<path d="M12 19V5M6 11l6-6 6 6"/>',encomenda:'<path d="M4 8l8-4 8 4v9l-8 4-8-4zM4 8l8 4 8-4M12 12v9"/>',despesa:'<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/>'};
for(const id of ['reg','kinds'])$(id).innerHTML=['venda','compra','encomenda','despesa'].map(t=>`<button type="button" class="kind" data-new="${t}" disabled><i class="ic ${t}" aria-hidden="true"><svg viewBox="0 0 24 24">${ICON[t]}</svg></i><span>${TXT[t][2]}</span></button>`).join('');
const day=d=>{const t=today();if(d===t)return'Hoje';const y=new Date();y.setDate(y.getDate()-1);if(d===y.getFullYear()+'-'+pad(y.getMonth()+1)+'-'+pad(y.getDate()))return'Ontem';const [a,m,g]=d.split('-');return new Date(+a,m-1,+g).toLocaleDateString('pt-PT',{weekday:'long',day:'numeric',month:'long'})};
// Lucro de uma venda (custo real) ou de uma encomenda (previsto). null quando não se sabe o custo.
const costOf=k=>Calc.unitCost(units1.get(k),metas.get(k)?.cost);
const gainOf=r=>{if(r.type==='venda')return costs.has(r.id)?r.total-costs.get(r.id):null;const c=costOf(Calc.key(r.product));return c===null?null:Math.round(r.total-c*r.qty)};
const gainTxt=r=>{const g=gainOf(r);return g===null?`<button type="button" class="nocost" data-prod="${esc(Calc.key(r.product))}" data-cost="1">Pôr custo</button>`:`<small class="${tone(g)}">${tone(g)==='neg'?'Prejuízo':'Lucro'} ${eur(Math.abs(g))}</small>`};
const whyOut=r=>r.reason||(r.ref?'Venda cancelada':r.note)||'Sem motivo';
const moves=l=>{let last='';return l.map(r=>{const h=r.date!==last?`<h3>${esc(day(r.date))}</h3>`:'';last=r.date;
  if(r.type==='perda')return h+`<button class="mv" data-out="${esc(r.id)}"><i class="ic despesa" aria-hidden="true"><svg viewBox="0 0 24 24">${ICON.perda}</svg></i><span><b>${esc(r.product)}</b><small>Saiu do stock, ${units(r.qty)}. ${esc(whyOut(r))}</small></span><strong class="neg">−${eur(costs.get(r.id)||0)}</strong></button>`;
  return h+`<button class="mv" data-edit="${esc(r.id)}"><i class="ic ${r.type}" aria-hidden="true"><svg viewBox="0 0 24 24">${ICON[r.type]}</svg></i><span><b>${esc(r.product)}</b><small>${TXT[r.type][2]}${r.type==='despesa'?'':`, ${num(r.qty)} × ${eur(r.total/r.qty)}`}${r.client?', '+esc(r.client):''}${r.type==='compra'&&r.note?'. '+esc(r.note):''}</small></span><strong class="${r.type==='venda'?'pos':'neg'}">${r.type==='venda'?'+':'−'}${eur(r.total)}${r.type==='venda'&&gainOf(r)!==null?gainTxt(r):''}</strong></button>`}).join('')};

function chart(){
  const y=+period.slice(0,4),list=[];
  if(period.length===4)for(let m=1;m<=12;m++)list.push(y+'-'+pad(m));
  else for(let i=5;i>=0;i--){const t=new Date(y,+period.slice(5)-1-i,1);list.push(t.getFullYear()+'-'+pad(t.getMonth()+1))}
  const v=list.map(p=>Calc.summary(regs,p).profit),hi=Math.max(0,...v),lo=Math.min(0,...v),span=hi-lo||1;
  $('bars').innerHTML=list.map((p,i)=>{const [a,m]=p.split('-'),n=new Date(+a,m-1,1).toLocaleDateString('pt-PT',{month:'short'}).replace('.',''),t=(hi-Math.max(v[i],0))/span*100,h=Math.abs(v[i])/span*100;
    return `<button data-p="${p}" class="${p===period?'on':''}" title="${esc(n)} ${a}: ${esc(eur(v[i]))}" aria-label="${esc(n)} ${a}, lucro ${esc(eur(v[i]))}"><span><u style="top:${hi/span*100}%"></u><i class="${v[i]<0?'dn':''}" style="top:${t}%;height:${h}%"></i></span><small>${esc(n)}</small></button>`}).join('');
}

function render(){
  $('label').textContent=label();$('mMes').setAttribute('aria-pressed',period.length===7);$('mAno').setAttribute('aria-pressed',period.length===4);
  document.querySelectorAll('[data-new]').forEach(b=>b.disabled=!ready);
  if(!ready)return;
  document.body.classList.add('ready');
  const every=Calc.summary(regs,'');costs=every.costs;units1=new Map(every.products.map(p=>[p.key,p]));
  const s=Calc.summary(regs,period);
  money('fSpent',s.spent,tone(-s.spent));money('fSold',s.sold,tone(s.sold));money('fProfit',s.profit,tone(s.profit));$('hero').classList.toggle('loss',tone(s.profit)==='neg');$('hName').textContent=tone(s.profit)==='neg'?'Prejuízo':'Lucro';
  $('sSpent').textContent=`Compras ${eur(s.purchases)}, despesas ${eur(s.expenses)}`;
  $('sSold').textContent=(s.sold?`Custou-te ${eur(s.cogs)}`:'Ainda sem vendas')+(s.lost?`, mais ${eur(s.lost)} de produtos que saíram sem venda`:'');
  $('sProfit').textContent=s.sold?`${num(Math.round(s.profit/s.sold*1000)/10)}% do que vendeste`:s.spent?'Ainda sem vendas neste período':'Sem movimentos neste período';
  $('fStock').textContent=eur(s.stockValue);
  cashCard();buyTab();graph();months();const op=Calc.open([...regs,...orders],today());tasks(op);orderList(op);
  const bad=Calc.missing(regs);
  if(bad.total)note(`Há vendas sem stock suficiente: ${[...new Set(bad.list.map(x=>x.product))].join(', ')}. O lucro está acima do real até registares a compra em falta.`);else if(!stale)note('');
  chart();
  const q=Calc.key($('q').value),qp=Calc.key($('qp').value);
  const ps=s.products.filter(p=>!qp||p.key.includes(qp));
  $('prods').innerHTML=ps.map(q=>{const pv=priceOf(q.key),fc=pv===null?null:Calc.forecast(q,pv),p=fc?{...q,unitCost:fc.cost,unitSale:pv,unitProfit:fc.profit}:q;const loss=p.unitProfit!==null&&p.unitProfit<0,w=loss?p.unitSale/p.unitCost*100:p.unitSale?p.unitCost/p.unitSale*100:100;
    return `<article><div class="top"><button class="who" data-prod="${esc(p.key)}" ${host?.change?'':'disabled'} aria-label="Editar ${esc(p.name)}">${face(p)}<span><b>${esc(p.name)}</b><small>${num(p.stock)} em stock${op.reserved.get(p.key)?`, ${num(op.reserved.get(p.key))} ${op.reserved.get(p.key)===1?'reservado':'reservados'}`:''}${p.soldQty?`, ${num(p.soldQty)} vendidos`:''}</small></span></button><button class="sell" data-sell="${esc(p.key)}" ${p.stock>0?'':'disabled'} aria-label="Vender ${esc(p.name)}">Vender</button></div>
    ${p.unitSale===null?'':`<div class="split" aria-hidden="true"><i style="width:${w}%"></i><i class="${loss?'dn':'up'}"></i></div>`}
    <dl><div><dt>Custo/un.</dt><dd>${p.unitCost===null?'–':eur(p.unitCost)}</dd></div><div><dt>${fc?'Preço de venda':'Venda/un.'}</dt><dd>${p.unitSale===null?'–':eur(p.unitSale)}</dd></div><div><dt>Lucro/un.</dt><dd class="${p.unitProfit===null?'':tone(p.unitProfit)}">${p.unitProfit===null?'–':eur(p.unitProfit)}</dd></div><div><dt>Lucro total</dt><dd class="${p.soldQty?tone(p.profit):''}">${p.soldQty?eur(p.profit):'–'}</dd></div></dl>${host?.change&&pv===null?`<button class="sell ask" data-prod="${esc(p.key)}" data-ask="1">Pôr preço de venda</button>`:''}${host?.change&&p.stock>0?`<button class="sell ask" data-take="${esc(p.key)}" aria-label="Tirar ${esc(p.name)} do stock">Tirar do stock</button>`:''}</article>`}).join('')
    ||`<p class="empty">${qp?'Nenhum produto com esse nome.':'Os produtos aparecem aqui quando registares a primeira compra.'}</p>`;
  fill();
  const all=Calc.order(regs).filter(r=>r.date.startsWith(period)).reverse(),own=all.filter(r=>r.type===kind),l=own.filter(r=>!q||Calc.key(r.product+' '+(r.client||'')+' '+(r.type==='perda'?whyOut(r):r.type==='compra'?r.note||'':'')).includes(q)),[one,many,add]=MANY[kind];
  document.querySelectorAll('[data-kind]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.kind===kind));
  $('kSum').innerHTML=`<div><small>${own.length} ${own.length===1?one:many}</small><strong class="${own.length?kind==='venda'?'pos':'neg':''}">${eur(own.reduce((s,r)=>s+(kind==='perda'?costs.get(r.id)||0:r.total),0))}</strong></div><button class="go" ${kind==='perda'?'data-goto="produtos"':`data-new="${kind}"`}>${add}</button>`;
  $('list').innerHTML=moves(l)||`<p class="empty">${q?'Nada encontrado.':kind==='perda'?'Nada saiu do stock sem venda neste período.':`Sem ${many} neste período.`}</p>`;
  $('recent').innerHTML=moves(all.slice(0,5))||(regs.length?'<p class="empty">Sem movimentos neste período.</p>':'<div class="empty"><p>Começa pela primeira compra: o produto, quantos compraste e quanto pagaste.</p><button class="go" data-new="compra">Registar compra</button></div>');
  $('names').innerHTML=[...new Map([...regs,...orders].filter(r=>r.type!=='despesa').map(r=>[Calc.key(r.product),r.product]).reverse())].map(([,n])=>`<option value="${esc(n)}">`).join('');
}
// Lista do que precisa de atenção: encomendas, devoluções de dinheiro e stock.
const short=d=>d.split('-').reverse().slice(0,2).join('/'),units=n=>num(n)+(n===1?' unidade':' unidades');
function tasks(op){
  const T=[],t=today(),month=new Date();month.setDate(month.getDate()-30);const since=month.getFullYear()+'-'+pad(month.getMonth()+1)+'-'+pad(month.getDate());
  const late=op.list.filter(r=>r.late),now=op.list.filter(r=>r.due===t),lack=op.list.filter(r=>r.lack),due=orders.filter(r=>r.refund==='falta');
  const who=l=>{const n=[...new Set(l.map(r=>r.client).filter(Boolean))];return n.slice(0,3).join(', ')+(n.length>3?'…':'')};
  if(late.length)T.push(['bad',late.length===1?'1 encomenda atrasada':late.length+' encomendas atrasadas',who(late),'data-otab="abertas"']);
  if(now.length)T.push(['',now.length===1?'1 encomenda para entregar hoje':now.length+' encomendas para entregar hoje',who(now),'data-otab="abertas"']);
  if(due.length)T.push(['bad',`Falta devolver ${eur(due.reduce((s,r)=>s+r.total,0))}`,who(due)||'Vendas canceladas','data-otab="canceladas"']);
  const need=new Map();lack.forEach(r=>{const k=Calc.key(r.product);need.set(k,{n:r.product,q:(need.get(k)?.q||0)+r.lack})});
  need.forEach(x=>T.push(['bad',`Falta stock de ${x.n}`,`Compra mais ${units(x.q)} para as encomendas`,'data-new="compra"']));
  for(const p of Calc.summary(regs,'').products){
    if(need.has(p.key))continue;const free=Math.round((p.stock-(op.reserved.get(p.key)||0))*1000)/1000,min=metas.get(p.key)?.min;
    if(Number.isFinite(min)?free<=min:free<=0&&regs.some(r=>r.type==='venda'&&r.date>=since&&Calc.key(r.product)===p.key))T.push(['',free>0?`${p.name}: só ${free===1?'resta 1':'restam '+num(free)}`:`${p.name}: sem stock livre`,'Está na altura de comprar mais',`data-prod="${esc(p.key)}"`]);
  }
  const ended=regs.filter(r=>Calc.isPending(r)&&r.ship==='recebida');
  if(ended.length)T.push(['',ended.length===1?'1 venda pronta a finalizar':ended.length+' vendas prontas a finalizar',`O cliente já recebeu: ${who(ended)}`,'data-otab="entregues"']);
  const ships=Calc.shipments([...regs,...orders],t);
  for(const r of ships.slice(0,3)){const w=r.client||r.product,d=r.days===0?'hoje':r.days===1?'ontem':`há ${r.days} dias`;
    T.push(r.ship==='problema'?['bad','Problema no envio',`${w}, visto ${d}`,`data-ship="${esc(r.id)}"`]:r.ship==='levantar'?['','Pronta a levantar',`${w}, visto ${d}`,`data-ship="${esc(r.id)}"`]:['','Ver novidades do envio',`${w}, sem ver ${d}`,`data-ship="${esc(r.id)}"`])}
  if(ships.length>3)T.push(['',`Mais ${ships.length-3} ${ships.length===4?'envio':'envios'} para ver`,'Abrir o próximo',`data-ship="${esc(ships[3].id)}"`]);
  $('todo').hidden=!T.length;$('todoL').innerHTML=T.map(([c,a,b,d])=>`<button type="button" ${d}><i class="dot ${c}" aria-hidden="true"></i><span><b>${esc(a)}</b><small>${esc(b)}</small></span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg></button>`).join('');
  $('badge').hidden=!op.count;$('badge').textContent=op.count;
}
// Encomendas: por entregar (todas), entregues e canceladas (do período à vista).
function orderList(op){
  const gone=orders.filter(r=>r.state==='cancelada'&&String(r.cancelled).startsWith(period)),done=regs.filter(r=>r.type==='venda'&&r.date.startsWith(period)),sum=l=>l.reduce((s,r)=>s+r.total,0),rate=gone.length+done.length?Math.round(gone.length/(gone.length+done.length)*100):0;
  const gsum=l=>{const g=l.map(gainOf);if(!l.length||g.includes(null))return'';const n=g.reduce((a,b)=>a+b,0);return `<small class="${tone(n)}">${tone(n)==='neg'?'Prejuízo':'Lucro'} ${eur(Math.abs(n))}</small>`};
  $('oSum').innerHTML=`<div class="card"><small>Por entregar</small><strong>${op.count}</strong><small>${eur(op.value)}</small>${gsum(op.list)}</div><div class="card"><small>Entregues</small><strong>${done.length}</strong><small>${eur(sum(done))}</small>${gsum(done)}</div><div class="card"><small>Canceladas</small><strong class="${gone.length?'neg':''}">${gone.length}</strong><small>${gone.length?`${eur(sum(gone))}, ${rate}% do total`:'Nenhuma neste período'}</small></div>`;
  // Tabela do Início: compras, encomendas e vendas entregues, com o lucro de cada linha.
  const buys=regs.filter(r=>r.type==='compra'&&r.date.startsWith(period)),gain=l=>{const g=l.map(gainOf);return g.includes(null)?null:g.reduce((a,b)=>a+b,0)};
  const line=(n,l,g,all=false)=>`<tr${all?' class="tot"':''}><th scope="row">${n}</th><td>${l.length}</td><td>${eur(sum(l))}</td><td class="${g===null?'':tone(g)}">${g===null?'–':eur(g)}</td></tr>`;
  $('sumT').hidden=!regs.length&&!orders.length;$('sumWhen').textContent=label();
  // O que foi comprado, produto a produto, do valor maior para o menor.
  const what=new Map();for(const r of buys){const k=Calc.key(r.product),x=what.get(k)||{n:r.product,q:0,t:0};x.q+=r.qty;x.t+=r.total;what.set(k,x)}
  const bought=[...what.values()].sort((a,b)=>b.t-a.t).map(x=>`<tr class="sub"><th scope="row" colspan="2">${esc(x.n)}<small>${units(Math.round(x.q*1000)/1000)} a ${eur(x.t/x.q)}</small></th><td>${eur(x.t)}</td><td></td></tr>`).join('');
  $('sumBody').innerHTML=line('Compras',buys,null)+bought+line('Por entregar',op.list,gain(op.list))+line('Entregues',done,gain(done))+line('Total de vendas',[...op.list,...done],gain([...op.list,...done]),true);
  document.querySelectorAll('#oTabs button').forEach(b=>b.setAttribute('aria-pressed',b.dataset.otab===otab));
  const shown=orders.filter(r=>gone.includes(r)||r.refund==='falta');
  for(const [k,n] of [['abertas',op.count],['entregues',done.length],['canceladas',shown.length]]){const e=$('n-'+k);e.hidden=!n;e.textContent=n>99?'99+':n}
  const q=Calc.key($('oq').value),hit=r=>!q||Calc.key(`${r.client||''} ${r.product} ${r.reason||''}`).includes(q),can=!!host?.change;
  const l=(otab==='abertas'?op.list:otab==='entregues'?Calc.order(done).reverse():shown.sort((a,b)=>b.cancelled.localeCompare(a.cancelled)||b.created-a.created)).filter(hit);
  const why=new Map();gone.forEach(r=>why.set(r.reason,(why.get(r.reason)||0)+1));const top=[...why].sort((a,b)=>b[1]-a[1])[0];
  $('oWhy').hidden=otab!=='canceladas'||gone.length<2;if(top)$('oWhy').textContent=`Motivo mais comum: ${top[0].toLowerCase()} (${top[1]} de ${gone.length}).`;
  const tag=(c,x)=>`<em class="tag ${c}">${esc(x)}</em>`,act=(d,id,x,c='')=>`<button type="button" class="sell ${c}" data-act="${d}" data-id="${esc(id)}">${x}</button>`;
  const row=r=>{
    const tags=otab==='abertas'?[r.due?tag(r.late?'bad':r.due===today()?'warn':'',r.late?'Atrasada, era '+short(r.due):r.due===today()?'Entregar hoje':'Entregar até '+short(r.due)):'',r.paid?tag('ok','Já pagou'):r.paid===false?tag('','Por pagar'):'',r.lack?tag('bad',`Faltam ${num(r.lack)} em stock`):'']
      :otab==='entregues'?[tag('plain','Vendida a '+short(r.date))]:[tag('bad',r.reason),tag('',(r.was==='venda'?'Venda cancelada a ':'Cancelada a ')+short(r.cancelled)),r.refund==='falta'?tag('warn','Falta devolver o dinheiro'):r.refund==='feito'?tag('ok','Dinheiro devolvido'):'',regs.some(x=>x.type==='perda'&&x.ref===r.id)?tag('bad','Produto perdido'):''];
    const inner=`<b>${esc(r.client||r.product)}</b><small>${r.client?esc(r.product)+', ':''}${num(r.qty)} × ${eur(r.total/r.qty)}</small>${r.contact?`<small>${esc(r.contact)}</small>`:''}${r.note||r.why?`<small>${esc([r.note,r.why].filter(Boolean).join('. '))}</small>`:''}`;
    return `<div class="ord">${otab==='canceladas'?`<div class="om">${inner}</div>`:`<button type="button" class="om" data-edit="${esc(r.id)}" aria-label="Editar: ${esc(r.client||r.product)}">${inner}</button>`}<div class="amt"><strong${otab==='canceladas'?' class="off"':''}>${eur(r.total)}</strong>${otab==='canceladas'?'':gainTxt(r)}</div><div class="tags">${tags.join('')}${otab==='canceladas'?'':shipTags(r)}</div>${can||r.track?`<div class="oa">${otab!=='canceladas'?(can&&otab==='abertas'?act('done',r.id,'Entregue','main'):'')+shipBtn(r,can)+(can&&otab==='entregues'&&Calc.isPending(r)?act('finish',r.id,'Finalizar','main'):'')+(can?`<button type="button" class="sell dots" data-more="${esc(r.id)}" aria-label="Mais opções: ${esc(r.client||r.product)}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h.01M12 12h.01M19 12h.01"/></svg></button>`:''):!can?'':act('wipe',r.id,'Apagar','red')+act('reopen',r.id,'Repor')+(r.refund==='falta'?act('refund',r.id,'Já devolvi','main'):'')}</div>`:''}</div>`};
  // Vendas de outros meses ainda por finalizar, com ou sem link, da mais antiga para a mais recente.
  const far=otab==='entregues'?regs.filter(r=>r.type==='venda'&&!r.date.startsWith(period)&&Calc.isPending(r)).filter(hit).sort((a,b)=>Calc.sentOn(a).localeCompare(Calc.sentOn(b))):[];
  $('oList').innerHTML=l.map(row).join('')+(far.length?`<h3 class="far">Por finalizar, de outros meses (${far.length})</h3>`+far.map(row).join(''):'')
    ||`<div class="empty"><p>${q?'Nada encontrado.':otab==='abertas'?'Não tens encomendas por entregar.':otab==='entregues'?'Sem vendas neste período.':'Sem cancelamentos neste período.'}</p>${!q&&otab==='abertas'?'<button class="go" data-new="encomenda">Registar encomenda</button>':''}</div>`;
}
// Faz uma alteração a vários registos de uma vez, com verificação de stock e possibilidade de anular.
async function run(edit,message){
  let before,after;
  await host.change(m=>{before=new Map(m);edit(m);
    const a=Calc.missing([...before.values()]).total,b=Calc.missing([...m.values()]);
    if(b.total>a){const s=b.list.at(-1);throw Object.assign(new Error(),{texto:`Não há stock suficiente de “${s.product}” (faltam ${num(s.qty)}). Regista primeiro a compra.`})}
    after=new Map(m)},message);
  return()=>host.change(m=>{const ids=[...new Set([...before.keys(),...after.keys()])].filter(i=>before.get(i)!==after.get(i));
    if(ids.some(i=>JSON.stringify(m.get(i))!==JSON.stringify(after.get(i))))throw Object.assign(new Error(),{texto:'Já não dá para anular: o registo mudou entretanto.'});
    ids.forEach(i=>before.has(i)?m.set(i,before.get(i)):m.delete(i))},'Anular alteração');
}
async function act(what,id){
  const r=find(id);if(!r||busy||!host?.change)return;const name=`${r.client?r.client+', ':''}${num(r.qty)} × ${r.product}, ${eur(r.total)}.`;
  if(what==='void')return openVoid(r);
  const [title,text,yes,edit,msg,done]={
    done:['Marcar como entregue?',name+' Fica registada como venda com a data de hoje. O dinheiro fica em “Por receber” até a finalizares.','Sim, foi entregue',m=>Calc.deliver(m,id,today(),Date.now()),'Entregar encomenda','Encomenda entregue'],
    undo:['Ainda não foi entregue?',name+' Volta para “Por entregar” e só conta nas vendas quando a marcares como entregue.','Passar para Por entregar',m=>Calc.undeliver(m,id),'Passar para por entregar','Voltou para Por entregar'],
    finish:['Finalizar esta venda?',`${name} Confirma só se o cliente já recebeu e o dinheiro já é teu: ${eur(r.total)} passam de “Por receber” para disponível.`,'Sim, finalizar',m=>Calc.finish(m,id,today()),'Finalizar venda',`Finalizada. Mais ${eur(r.total)} disponíveis`],
    unfinish:['Voltar a pôr por finalizar?',`${name} ${eur(r.total)} voltam para “Por receber”.`,'Pôr por finalizar',m=>Calc.unfinish(m,id),'Pôr venda por finalizar','Voltou a ficar por finalizar'],
    reopen:[r.was==='venda'?'Repor esta venda?':'Repor esta encomenda?',name+(r.was==='venda'?' Volta a contar nas vendas e sai do stock.':' Volta às encomendas por entregar.')+' Os custos registados com o cancelamento são apagados.','Repor',m=>Calc.reopen(m,id),'Repor registo cancelado',r.was==='venda'?'Venda reposta':'Encomenda reposta'],
    refund:['Já devolveste o dinheiro?',name,'Sim, já devolvi',m=>{const x=m.get(id);if(x)m.set(id,{...x,refund:'feito'})},'Dinheiro devolvido','Devolução registada'],
    wipe:['Apagar este cancelamento?',name+' Desaparece do histórico, com os custos e as perdas ligados a ele.','Apagar',m=>Calc.wipe(m,id),'Apagar cancelamento','Cancelamento apagado']}[what];
  if(!await ask(title,text,yes,'Agora não')||busy)return;
  busy=true;try{toast(done,await run(edit,msg))}catch(e){toast(saveErr(e))}finally{busy=false}
}
function openVoid(r){
  voided=r;const sale=r.type==='venda';$('xT').textContent=sale?'Cancelar venda':'Cancelar encomenda';$('xWhat').textContent=`${r.client?r.client+', ':''}${num(r.qty)} × ${r.product}, ${eur(r.total)}`;
  $('xForm').reset();$('xQtyRow').hidden=r.qty<=1;$('xQty').value=String(r.qty).replace('.',',');$('xBackRow').hidden=!sale;$('xErr').hidden=true;$('xSave').textContent=sale?'Cancelar venda':'Cancelar encomenda';voidSum();
  if($('dlg').open)$('dlg').close();$('xdlg').showModal();$('xT').focus();
}
const unpaid=()=>['Não pagou','Erro no registo'].includes($('xReason').value);
function voidSum(){
  const r=voided;$('xRefRow').hidden=unpaid()||(r.type!=='venda'&&!r.paid);
  const q=$('xQtyRow').hidden?r.qty:Calc.parseNum($('xQty').value),ok=q>0&&q<=r.qty;$('xSum').hidden=!ok;if(!ok)return;
  const v=eur(Math.round(r.total*q/r.qty)),back=$('xBack').value==='sim';
  $('xSum').textContent=r.type==='venda'?`Saem ${v} das vendas. ${back?units(q)+(q===1?' volta':' voltam')+' ao stock.':'O custo do produto conta como prejuízo.'}`:`Sai uma encomenda de ${v}. ${units(q)} ${q===1?'deixa de estar reservada.':'deixam de estar reservadas.'}`;
}
async function saveVoid(ev){
  ev.preventDefault();if(busy)return;const r=voided,bad=(m,f)=>{$('xErr').textContent=m;$('xErr').hidden=false;$(f)?.focus()},c=$('xCost').value.trim();
  const qty=$('xQtyRow').hidden?null:Math.round(Calc.parseNum($('xQty').value)*1000)/1000,cost=c?Math.round(Calc.parseNum(c)*100):0;
  if(qty!==null&&!(qty>0&&qty<=r.qty))return bad(`Escreve uma quantidade entre 1 e ${num(r.qty)}.`,'xQty');
  if(!(cost>=0))return bad('Escreve um valor válido, por exemplo 3,50.','xCost');
  const o={qty,cost,reason:$('xReason').value,why:$('xWhy').value.trim(),date:today(),now:Date.now(),back:$('xBack').value==='sim',refund:$('xRefRow').hidden?null:$('xRef').checked?'feito':'falta',ids:[0,1,2].map(()=>crypto.randomUUID())};
  busy=true;$('xSave').disabled=true;
  try{const back=await run(m=>Calc.cancel(m,r.id,o),r.type==='venda'?'Cancelar venda':'Cancelar encomenda');$('xdlg').close();toast(r.type==='venda'?'Venda cancelada':'Encomenda cancelada',back)}
  catch(e){bad(saveErr(e))}finally{busy=false;$('xSave').disabled=false}
}
// Tirar unidades do stock sem ser por venda, e repor.
let taking=null;
function openTake(k){
  const p=Calc.summary(regs,'').products.find(p=>p.key===k);if(!p||!(p.stock>0)||busy||!host?.change)return;
  taking=p;$('wForm').reset();$('wWhat').textContent=`${p.name}, ${num(p.stock)} em stock`;$('wQty').value='1';$('wErr').hidden=true;takeSum();$('wdlg').showModal();$('wT').focus();
}
const takeQty=()=>Math.round(Calc.parseNum($('wQty').value)*1000)/1000;
function takeSum(){
  const p=taking,q=takeQty(),ok=q>0&&q<=p.stock;$('wSum').hidden=!ok;if(!ok)return;
  const left=Math.round((p.stock-q)*1000)/1000,held=Calc.open([...regs,...orders],today()).reserved.get(p.key)||0;
  $('wSum').textContent=`Ficam ${num(left)} em stock. Conta como ${eur(q===p.stock?p.stockValue:p.stockValue*q/p.stock)} de prejuízo.${held>left?` Atenção: tens ${num(held)} ${held===1?'reservado':'reservados'} para encomendas.`:''}`;
}
async function saveTake(ev){
  ev.preventDefault();if(busy)return;const p=taking,qty=takeQty(),bad=m=>{$('wErr').textContent=m;$('wErr').hidden=false};
  if(!(qty>0&&qty<=p.stock)){bad(`Escreve uma quantidade até ${num(p.stock)}.`);return $('wQty').focus()}
  const o={id:crypto.randomUUID(),qty,reason:$('wReason').value,note:$('wNote').value.trim(),date:today(),now:Date.now()};
  busy=true;$('wSave').disabled=true;
  try{const back=await run(m=>Calc.takeOut(m,p.name,o),'Tirar do stock');$('wdlg').close();toast(units(qty)+(qty===1?' tirada do stock':' tiradas do stock'),back)}
  catch(e){bad(saveErr(e))}finally{busy=false;$('wSave').disabled=false}
}
async function putBack(id){
  const r=find(id);if(!r||busy||!host?.change)return;
  if(r.ref){otab='canceladas';location.hash='encomendas';render();return toast('Esta saída vem de uma venda cancelada. Repõe a venda aqui para a anular.')}
  if(!await ask('Repor no stock?',`${num(r.qty)} × ${r.product}, ${whyOut(r)}${r.reason&&r.note?` (${r.note})`:''}. ${r.qty===1?'Volta':'Voltam'} ao stock e ${eur(costs.get(id)||0)} deixam de contar como prejuízo.`,'Repor no stock','Deixar como está')||busy)return;
  busy=true;try{toast('Reposto no stock',await run(m=>Calc.putBack(m,id),'Repor no stock'))}catch(e){toast(saveErr(e))}finally{busy=false}
}
// Envio: link de seguimento e último estado visto.
const SHIP={enviada:['Enviada',''],caminho:['A caminho',''],levantar:['Pronta a levantar','warn'],recebida:['Recebida pelo cliente','ok'],problema:['Problema no envio','bad']};
const dayTag=r=>{const d=Calc.transit(r,today());return d===null?'':`<em class="tag days">${d===0?'Enviada hoje':['levantar','problema'].includes(r.ship)?`Enviada há ${d} ${d===1?'dia':'dias'}`:`${d} ${d===1?'dia':'dias'} em trânsito`}</em>`};
const shipTags=r=>{if(r.done)return `<em class="tag ok">Finalizada a ${short(r.done)}</em>`;if(!Calc.linkOf(r.track))return r.type==='venda'?'<em class="tag">Sem link de envio</em>':'';const [n,c]=SHIP[r.ship]||SHIP.enviada;return `<em class="tag ${c}">${n}</em>${dayTag(r)}`};
const shipBtn=(r,can)=>{const u=Calc.linkOf(r.track);return u?`<a class="sell" href="${esc(u)}" target="_blank" rel="noopener noreferrer">Ver envio</a>`:can&&!r.done?`<button type="button" class="sell" data-ship="${esc(r.id)}">Juntar envio</button>`:''};
// Ações menos usadas de uma encomenda ou venda, numa janela à parte.
function openMore(id){
  const r=find(id);if(!r)return;const sale=r.type==='venda',b=(d,x,c='')=>`<button type="button" class="sell ${c}" ${d}>${x}</button>`,i=esc(id);
  $('aT').textContent=r.client||r.product;$('aWhat').textContent=`${num(r.qty)} × ${r.product}, ${eur(r.total)}`;
  $('aList').innerHTML=b(`data-edit="${i}"`,sale?'Editar venda':'Editar encomenda')+(r.track&&!r.done?b(`data-ship="${i}"`,'Mudar estado do envio'):'')+(sale&&r.done?b(`data-act="unfinish" data-id="${i}"`,'Voltar a pôr por finalizar'):'')+(sale?b(`data-act="undo" data-id="${i}"`,'Ainda não foi entregue'):'')+b(`data-act="void" data-id="${i}"`,sale?'Cancelar venda':'Cancelar encomenda','red');
  $('adlg').showModal();
}
let sending=null;
function openShip(id){
  const r=find(id);if(!r||busy||!host?.change)return;sending=r;
  $('sWhat').textContent=`${r.client?r.client+', ':''}${num(r.qty)} × ${r.product}`;$('sLink').value=r.track||'';$('sState').value=SHIP[r.ship]?r.ship:'enviada';$('sSent').value=r.track&&Calc.sentOn(r)||today();$('sSent').max=today();$('sErr').hidden=true;$('sPaste').hidden=!navigator.clipboard?.readText;
  shipLink();$('sdlg').showModal();$('sdlg').scrollTop=0;$('sT').focus();
}
function shipLink(){const u=Calc.linkOf($('sLink').value);$('sOpen').hidden=!u;if(u){$('sOpen').href=u;$('sOpen').textContent='Abrir '+new URL(u).hostname.replace(/^www\./,'')}else $('sOpen').removeAttribute('href')}
async function saveShip(ev){
  ev.preventDefault();if(busy)return;const r=sending,t=$('sLink').value.trim(),u=Calc.linkOf(t),bad=m=>{$('sErr').textContent=m;$('sErr').hidden=false;$('sLink').focus()};
  if(!u&&(t||!r.track))return bad('Cola o link completo, a começar por https://');
  const d=$('sSent').value;if(u&&(!/^\d{4}-\d\d-\d\d$/.test(d)||d>today())){$('sErr').textContent='Escolhe o dia do envio, até hoje.';$('sErr').hidden=false;return $('sSent').focus()}
  busy=true;$('sSave').disabled=true;
  try{const back=await run(m=>Calc.ship(m,r.id,u,$('sState').value,today(),d),u?'Guardar envio':'Tirar envio');$('sdlg').close();toast(u?'Envio guardado':'Envio retirado',back)}
  catch(e){bad(saveErr(e))}finally{busy=false;$('sSave').disabled=false}
}
// Gráfico de vendas, gastos e lucro. Tocar numa coluna mostra os valores dessa semana ou mês na legenda.
const SER=[['sold','Vendas'],['spent','Gastos'],['profit','Lucro']];
function graph(){
  const g=Calc.series(regs,period),y=period.length===4,mon=n=>new Date(2026,n-1,1).toLocaleDateString('pt-PT',{month:'short'}).replace('.','');
  $('graph').hidden=!regs.length;if(!regs.length)return;
  const names=g.map(w=>y?mon(w.from):w.from+'–'+w.to),full=g.map((w,i)=>y?`${names[i]} ${period}`:`${w.from} a ${w.to} de ${label().split(' ')[0].toLowerCase()}`);
  if(gPick&&gPick.p!==period)gPick=null;
  const all=g.flatMap(w=>SER.map(([k])=>w[k])),top=Math.max(0,...all),low=Math.min(0,...all),raw=((top-low)||100)/4,mag=10**Math.floor(Math.log10(raw)),step=Math.max(1,[1,2,2.5,5,10].find(m=>m*mag>=raw)*mag);
  const hi=Math.ceil(top/step)*step||step,lo=Math.floor(low/step)*step,span=hi-lo,pos=v=>(hi-v)/span*100,ticks=[];for(let v=lo;v<=hi+step/2;v+=step)ticks.push(Math.round(v));
  const tick=c=>{const e=c/100;return (Math.abs(e)>=10000?(e/1000).toLocaleString('pt-PT',{maximumFractionDigits:1})+' mil':e.toLocaleString('pt-PT',{maximumFractionDigits:2}))+' €'};
  $('gPlot').innerHTML=`<div class="gy" aria-hidden="true">${ticks.map(v=>`<span style="top:${pos(v)}%">${tick(v)}</span>`).join('')}</div><div class="gx"><div class="grid">${ticks.map(v=>`<u class="${v?'':'zero'}" style="top:${pos(v)}%"></u>`).join('')}</div>${g.map((w,i)=>`<button type="button" data-g="${i}" aria-pressed="false" aria-label="${esc(full[i])}: ${SER.map(([k,n])=>n.toLowerCase()+' '+eur(w[k])).map(esc).join(', ')}"><span>${SER.map(([k])=>`<i class="s-${k}${w[k]<0?' dn':''}" style="top:${pos(Math.max(w[k],0))}%;height:${Math.abs(w[k])/span*100}%"></i>`).join('')}</span><small>${y?esc(names[i][0])+'<em>'+esc(names[i].slice(1))+'</em>':esc(names[i])}</small></button>`).join('')}</div>`;
  $('gTable').innerHTML=`<tr><th scope="col">${y?'Mês':'Dias'}</th>${SER.map(([,n])=>`<th scope="col">${n}</th>`).join('')}</tr>`+g.map((w,i)=>`<tr><th scope="row">${esc(names[i])}</th>${SER.map(([k])=>`<td>${eur(w[k])}</td>`).join('')}</tr>`).join('');
  const total=Calc.summary(regs,period);
  graph.show=()=>{const i=gOver??gPick?.i??null,v=i===null?total:g[i];$('gWhen').textContent=i===null?label():full[i];
    $('gLeg').innerHTML=SER.map(([k,n])=>`<div><small><i class="s-${k}" aria-hidden="true"></i>${n}</small><b>${eur(v[k])}</b></div>`).join('');
    document.querySelectorAll('[data-g]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.g===i))};
  gOver=null;graph.show();
}
// Lucro de cada mês do ano à vista, do mais recente para o mais antigo. Só meses com registos.
function months(){
  const y=period.slice(0,4),used=new Set(regs.map(r=>r.date.slice(0,7)).filter(d=>d.startsWith(y))),g=Calc.series(regs,y);
  $('months').hidden=!regs.length;if(!regs.length)return;
  const sign=c=>(tone(c)==='pos'?'+':tone(c)==='neg'?'−':'')+eur(Math.abs(c)),total=Calc.summary(regs,y).profit;
  $('mTitle').textContent='Lucro por mês em '+y;
  $('mList').innerHTML=g.map((w,i)=>({...w,p:y+'-'+pad(i+1),n:new Date(+y,i,1).toLocaleDateString('pt-PT',{month:'long'})})).filter(w=>used.has(w.p)).reverse()
    .map(w=>`<button type="button" data-p="${w.p}" data-top="1"${w.p===period?' aria-current="true"':''}><span><b>${esc(w.n[0].toUpperCase()+w.n.slice(1))}</b><small>Vendas ${eur(w.sold)}, gastos ${eur(w.spent)}</small></span><strong class="${tone(w.profit)}">${sign(w.profit)}</strong></button>`).join('')||'<p class="empty">Sem registos neste ano.</p>';
  $('mTotal').hidden=!used.size;$('mTotal').innerHTML=`<b>Total do ano</b><strong class="${tone(total)}">${sign(total)}</strong>`;
}
// Diz se a loja está com lucro ou prejuízo desde o início e quanto dinheiro há para investir.
function cashCard(){
  $('cash').hidden=!regs.length;if(!regs.length)return;
  const h=Calc.health(regs,caixa,today()),t=tone(h.profit),can=h.cash>0;
  $('hTone').textContent=t==='pos'?'Estás com lucro':t==='neg'?'Estás com prejuízo':'Sem lucro nem prejuízo';$('hTone').className=t;
  $('hProfit').textContent=eur(Math.abs(h.profit));$('hProfit').className=t;
  $('hInv').textContent=eur(Math.max(0,h.cash));$('hInv').className=can?'pos':'neg';
  $('hWait').hidden=!h.waiting;$('hWaitV').textContent=eur(h.waiting);$('hWaitN').textContent=h.pending===1?'1 venda por finalizar':h.pending+' vendas por finalizar';
  $('hWhy').textContent=can?h.waiting?'Já sem o que está por receber.':'É o dinheiro que sobra depois de pagares as compras e as despesas.':h.waiting&&h.cash+h.waiting>0?'Neste momento o dinheiro está todo por receber.':h.cash+h.waiting===0?'As vendas pagaram o que gastaste, mas ainda não sobra dinheiro.':`Ainda te faltam ${eur(-h.cash-h.waiting)} em vendas para recuperares o que gastaste.`;
  $('hSum').innerHTML=(caixa===null?'':`<span>Dinheiro no início <b>${eur(caixa)}</b></span>`)+`<span>Vendas <b>${h.sold?'+':''}${eur(h.sold)}</b></span><span>Compras e despesas <b>${h.spent?'−':''}${eur(h.spent)}</b></span>`+(h.waiting?`<span>Por receber <b>−${eur(h.waiting)}</b></span>`:'')+(h.stock?`<span>Parado em stock <b>${eur(h.stock)}</b></span>`:'');
  $('hEdit').hidden=!host?.change;$('hEdit').textContent=caixa===null?'Pôr o dinheiro com que comecei':'Mudar o dinheiro do início';
}
function openCash(){$('mVal').value=caixa===null?'':dec(caixa);$('mErr').hidden=true;$('mdlg').showModal();if(!matchMedia('(pointer:coarse)').matches)$('mVal').focus()}
async function saveCash(ev){
  ev.preventDefault();if(busy)return;const t=$('mVal').value.trim(),v=t?Math.round(Calc.parseNum(t)*100):null,bad=m=>{$('mErr').textContent=m;$('mErr').hidden=false};
  if(Number.isNaN(v))return bad('Escreve um valor válido, por exemplo 200,00.');
  busy=true;$('mSave').disabled=true;
  try{await host.change(m=>{if(v===null)m.delete('caixa');else m.set('caixa',{id:'caixa',type:'caixa',start:v})},'Alterar dinheiro do início');$('mdlg').close();toast('Dinheiro do início guardado')}
  catch(e){bad(saveErr(e))}finally{busy=false;$('mSave').disabled=false}
}
// Aba Comprar: o que repor, com o dinheiro que há, e ideias de produtos com procura.
function buyTab(){
  const cash=Math.max(0,Calc.health(regs,caixa,today()).cash),L=Calc.advice(regs,orders,today(),cash),add=n=>host?.change?`<button type="button" class="sell" data-buy="${esc(n)}">Registar compra</button>`:'';
  const S={repor:['bad','Repor'],novo:['','Ainda sem vendas'],parado:['warn','Parado'],ok:['ok','Tens que chegue'],fim:['','Acabou']};
  const say=x=>x.state==='repor'?`Vendeste ${num(x.sold)} em 14 dias${x.sale&&x.unit?`, a ${eur(x.sale)} cada em média, com ${eur(x.sale-x.unit)} de lucro`:''}. ${x.free>0?x.free===1?'Só tens 1 livre.':`Só tens ${num(x.free)} livres.`:'Já não tens nenhuma unidade livre.'}`
    :x.state==='ok'?`Tens ${units(x.free)} livres e vendeste ${num(x.sold)} em 14 dias.`:x.state==='novo'?`Tens ${units(x.free)}. Vê se já está anunciado, com boas fotos.`:x.state==='parado'?`Tens ${units(x.free)} sem vendas há 14 dias. Baixa o preço ou vende em conjunto antes de comprar mais.`:'Sem stock e sem vendas recentes.';
  $('bCash').textContent=eur(cash);
  $('bStock').innerHTML=L.map(x=>{const [c,n]=S[x.state];return `<div class="idea"><div class="ih"><b>${esc(x.name)}</b><em class="tag ${c}">${n}</em></div><p>${say(x)}</p>${x.qty?`<dl><div><dt>Comprar</dt><dd>${num(x.qty)} un.</dd></div><div><dt>Custa cerca de</dt><dd>${x.unit?eur(x.cost):'–'}</dd></div><div><dt>Já dá para</dt><dd>${num(x.can)} un.</dd></div></dl>${add(x.name)}`:''}</div>`}).join('')||'<p class="empty">Regista a primeira compra para veres o que repor.</p>';
  $('bWhen').textContent='Pesquisa de '+IDEIAS.when.split('-').reverse().join('/')+'. As modas mudam depressa.';
  $('bIdeas').innerHTML=IDEIAS.list.map(x=>`<div class="idea"><div class="ih"><b>${esc(x.name)}</b><em class="tag ${x.tone}">${esc(x.level)}</em></div><p>${esc(x.why)}</p><dl><div><dt>Nas lojas</dt><dd>${esc(x.shop)}</dd></div><div><dt>Compra até</dt><dd>${eur(x.buy)}</dd></div><div><dt>Vende a</dt><dd>${eur(x.sell)}</dd></div></dl><p class="care">${esc(x.care)}</p><p class="src">${x.links.map(([n,u])=>`<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(n)}</a>`).join('')}</p>${add(x.name)}</div>`).join('');
  $('bAvoid').innerHTML=IDEIAS.avoid.map(([n,w])=>`<div><b>${esc(n)}</b><small>${esc(w)}</small></div>`).join('');
}
const VIEWS=['inicio','encomendas','produtos','comprar','movimentos'];
function show(){const v=VIEWS.includes(location.hash.slice(1))?location.hash.slice(1):'inicio';VIEWS.forEach(x=>{$('v-'+x).hidden=x!==v;$('t-'+x)[x===v?'setAttribute':'removeAttribute']('aria-current','page')});document.body.classList.toggle('noper',v==='comprar');scrollTo(0,0);fill()}
function shift(d){if(period.length===4)period=String(+period+d);else{const [y,m]=period.split('-');const t=new Date(+y,m-1+d,1);period=t.getFullYear()+'-'+pad(t.getMonth()+1)}render()}

function openForm(type,r,fields){
  edit={type,id:r?.id||null};dateTouched=!!r;$('del').hidden=!r;$('void').hidden=!r||!host?.change||!['venda','encomenda'].includes(type);$('void').textContent=type==='venda'?'Cancelar venda':'Cancelar encomenda';
  const o=type==='encomenda';$('clientRow').hidden=!o&&type!=='venda';$('clientL').textContent=o?'Cliente':'Cliente, opcional';for(const i of ['orderRow','noteRow','paidRow'])$(i).hidden=!o;if(type==='compra')$('noteRow').hidden=false;$('memo').placeholder=type==='compra'?'Ex.: onde compraste, cores, modelo':'';$('paid').checked=!!(fields?fields.paid:r?.paid);$('sentRow').hidden=!(type==='venda'&&!r&&host?.change);$('sent').checked=false;
  if(!r&&!fields)$('paid').checked=!!recent(x=>typeof x.paid==='boolean')[0]?.paid;$('dT').textContent=TXT[type][r?1:0];const d=type==='despesa';
  $('qtyRow').hidden=$('modeRow').hidden=d;$('valRow').classList.toggle('one',d);$('lProd').textContent=d?'Descrição':'Produto';$('product').placeholder=d?'Ex.: renda, portes, sacos':'';
  if(d)$('product').removeAttribute('list');else $('product').setAttribute('list','names');
  const even=r&&!d&&Number.isInteger(r.total/r.qty), t=n=>String(n).replace('.',',');
  const v=fields||{product:r?.product||'',qty:r&&!d?t(r.qty):['venda','encomenda'].includes(type)?'1':'',mode:r?even?'un':'total':type==='compra'?'total':'un',value:r?t(((even?r.total/r.qty:r.total)/100).toFixed(2)):'',date:r?.date||today(),client:r?.client,contact:r?.contact,due:r?.due,memo:r?.note};
  FIELDS.forEach(f=>$(f).value=v[f]??'');auto=autoSale='';other=false;$('more').open=!!r;if(!r&&!v.product&&(o||type==='venda'))$('product').value=choices()[0]?.name||'';picks();suggest();$('err').hidden=true;live();
  if(!$('dlg').open)$('dlg').showModal();$('dlg').scrollTop=0;if(!matchMedia('(pointer:coarse)').matches)$($('prodRow').hidden?'qty':'product').focus();keep();
}
function read(){
  const d=edit.type==='despesa',qty=d?0:Math.round(Calc.parseNum($('qty').value)*1000)/1000,val=Calc.parseNum($('value').value);
  return{qty,val,total:Math.round(val*100*(d||$('mode').value==='total'?1:qty))};
}
// Numa venda nova, põe o preço de venda do produto, sem mexer num valor escrito à mão.
function suggest(){
  if(edit.type==='compra'&&(!$('sale').value||$('sale').value===autoSale)){const p=priceOf(Calc.key($('product').value));$('sale').value=autoSale=p===null?'':dec(p)}
  if(!['venda','encomenda'].includes(edit.type)||edit.id||$('mode').value==='total'||($('value').value&&$('value').value!==auto))return;
  const p=priceOf(Calc.key($('product').value));if(!auto&&p===null)return;auto=p===null?'':dec(p);$('value').value=auto;if(auto)$('mode').value='un';
}
const saleOf=()=>{const t=$('sale').value.trim();return edit.type==='compra'&&t?Math.round(Calc.parseNum(t)*100):null};
// Dados do produto (preço, foto) dentro de uma alteração já aberta.
function setMeta(m,name,patch){const k=Calc.key(name),n=[...m.values()].find(r=>r.type==='produto'&&Calc.key(r.product)===k)||{id:'p-'+crypto.randomUUID(),type:'produto',product:name};m.set(n.id,{...n,...patch})}
const notSent=()=>!$('sentRow').hidden&&!$('sent').checked;
// Produtos para escolher com um toque, os usados há menos tempo primeiro. "Outro" abre a escrita à mão.
let other=false;
const recent=f=>[...regs,...orders].filter(f).sort((a,b)=>(b.created||0)-(a.created||0));
function choices(){
  const m=new Map();for(const r of [...recent(r=>r.type==='venda'||r.type==='encomenda'),...recent(r=>r.type==='compra')]){const k=Calc.key(r.product);if(!m.has(k))m.set(k,{key:k,name:r.product})}
  for(const [k,x] of metas)if(!m.has(k))m.set(k,{key:k,name:x.product});
  return [...m.values()].slice(0,7);
}
function picks(){
  const d=edit.type==='despesa',l=d?[]:choices(),k=Calc.key($('product').value),hit=l.some(p=>p.key===k),write=!l.length||other||(!!k&&!hit),held=Calc.open([...regs,...orders],today()).reserved;
  $('pickRow').hidden=!l.length;$('prodRow').hidden=!write;$('lProd').textContent=d?'Descrição':l.length?'Nome do produto':'Produto';
  $('picks').innerHTML=l.map(p=>{const n=Math.round(((units1.get(p.key)?.stock||0)-(held.get(p.key)||0))*1000)/1000;return `<button type="button" data-pick="${esc(p.name)}" aria-pressed="${p.key===k&&!other}">${face(p)}<span><b>${esc(p.name)}</b><small>${n>0?num(n)+(n===1?' livre':' livres'):'Sem stock livre'}</small></span></button>`}).join('')+`<button type="button" data-pick="" aria-pressed="${write}"><i class="face" aria-hidden="true">+</i><span><b>Outro</b><small>Escrever</small></span></button>`;
  fill();
}
function choose(name){
  other=!name;$('product').value=name;if($('value').value===auto)$('value').value='';if($('sale').value===autoSale)$('sale').value='';
  suggest();picks();live();keep();$('err').hidden=true;if(other)$('product').focus();else $('picks').querySelector('[aria-pressed=true]')?.focus();
}
function step(n){const q=Calc.parseNum($('qty').value)||0;$('qty').value=String(Math.max(1,Math.round((q+n)*1000)/1000)).replace('.',',');$('err').hidden=true;live();keep()}
function setMode(m){if($('mode').value===m)return;$('mode').value=m;if(auto&&$('value').value===auto){$('value').value='';auto='';if(m==='total')$('value').focus()}if(m==='un')suggest();live();keep()}
function live(){
  {const t=edit.type,un=$('mode').value!=='total',dt=$('date').value;$('lVal').textContent=t==='despesa'?'Valor (€)':un?'Por unidade (€)':t==='compra'?'Total pago (€)':'Total (€)';
  document.querySelectorAll('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',(b.dataset.mode==='un')===un));
  $('saleRow').hidden=t!=='compra'||!host?.change||priceOf(Calc.key($('product').value))!==null;
  $('moreT').textContent=(dt?'Data: '+day(dt).toLowerCase():'Escolher data')+(t==='encomenda'?', prazo, contacto e nota':t==='compra'?', juntar nota':', mudar')}
  if(edit.type==='venda')$('paidRow').hidden=!notSent();
  const {qty,total}=read(),d=edit.type==='despesa',ok=!d&&qty>0&&total>=0;$('sum').hidden=!ok;if(!ok)return;
  let gain=0,m=`Total: ${eur(total)} (${eur(total/qty)} por unidade)`;
  if(edit.type==='compra'){const s=saleOf();if(s!==null&&Number.isFinite(s)){const l=s-total/qty;gain=l;m+=`. A vender a ${eur(s)}, ${l<0?'perdes':'ganhas'} ${eur(Math.abs(l))} por unidade${s>0?` (margem ${num(Math.round(l/s*1000)/10)}%)`:''}`}}
  if(edit.type==='venda'){const p=Calc.summary(regs.filter(r=>r.id!==edit.id),$('date').value||today()).products.find(p=>p.key===Calc.key($('product').value));
    if(p&&p.stock>0){const c=p.stockValue/p.stock;gain=total-c*qty;m+=`. Custo ${eur(c)}, ${tone(gain)==='neg'?'prejuízo':'lucro'} ${eur(Math.abs(gain))}. Em stock: ${num(p.stock)}, ficam ${num(Math.max(0,Math.round((p.stock-qty)*1000)/1000))}`}
    if(host?.change&&!edit.id&&p&&priceOf(p.key)===null)m+='. Este preço fica guardado no produto'}
  if(edit.type==='encomenda'){const c=costOf(Calc.key($('product').value));if(c!==null){gain=total-c*qty;m+=`. ${tone(gain)==='neg'?'Prejuízo':'Lucro'} previsto: ${eur(Math.abs(gain))}`}}
  if(edit.type!=='compra'){const k=Calc.key($('product').value),others=Calc.open([...regs,...orders].filter(r=>r.id!==edit.id),today()),held=others.reserved.get(k)||0,p=Calc.summary(regs.filter(r=>r.id!==edit.id),'').products.find(p=>p.key===k),free=Math.round(((p?.stock||0)-held)*1000)/1000;
    if(edit.type==='encomenda')m+=free>=qty?`. Stock livre: ${num(free)}, chega para esta encomenda`:`. Stock livre: ${num(Math.max(0,free))}. Tens de comprar mais ${num(Math.round((qty-Math.max(0,free))*1000)/1000)}`;
    else if(held&&free<qty)m+=`. Atenção: ${num(held)} ${held===1?'está reservado':'estão reservados'} para encomendas`}
  $('sum').className=tone(gain);$('sum').textContent=m;
}
function fail(m,f){if(f==='date')$('more').open=true;$('err').textContent=m;$('err').hidden=false;if(f)$(f).focus()}
function shortBy(next){const a=Calc.missing(regs).total,b=Calc.missing(next);return b.total>a?b.list.at(-1):null}
const saveErr=e=>e?.texto?e.texto:e?.code==='quota_exceeded'?'O espaço de dados está cheio. Exporta o CSV e apaga registos antigos.':e?.code==='invalid_argument'?'Esta conta não pode alterar os registos.':'Não foi possível guardar. Verifica a ligação e tenta outra vez.';

async function submit(ev){
  ev.preventDefault();if(busy)return;
  const {type,id}=edit,d=type==='despesa',{qty,val,total}=read(),product=$('product').value.trim().replace(/\s+/g,' ');
  if(!product)return fail(d?'Escreve a descrição da despesa.':'Escreve o nome do produto.','product');
  if(!d&&!(qty>0))return fail('A quantidade tem de ser um número maior que zero.','qty');
  if(!(val>=0)||(d&&!total))return fail('Escreve um valor válido, por exemplo 12,50.','value');
  const sale=saleOf();if(Number.isNaN(sale))return fail('Escreve um preço de venda válido, por exemplo 12,50.','sale');
  if(!dateTouched)$('date').value=today();
  const date=$('date').value;if(!/^\d{4}-\d\d-\d\d$/.test(date))return fail('Escolhe a data.','date');
  const order=type==='encomenda'||notSent(),client=$('client').value.trim().replace(/\s+/g,' '),due=$('due').value;if(type==='encomenda'&&!id&&!client)return fail('Escreve o nome do cliente.','client');
  const old=find(id),ref=id?col.doc(id):col.doc();
  const {id:_,...was}=old||{},body={...was,type,product,qty,total,date,created:old?.created||Date.now()};
  if(order)delete body.done;if(order)Object.assign(body,{type:'encomenda',state:'aberta',client,contact:$('contact').value.trim(),due,note:$('memo').value.trim(),paid:$('paid').checked});else if(type==='compra'){const n=$('memo').value.trim();if(n)body.note=n;else delete body.note}else if(type==='venda'){if(client)body.client=client;else delete body.client}
  const s=order?null:shortBy([...regs.filter(r=>r.id!==ref.id),{...body,id:ref.id}]);
  if(s)return fail(`Stock insuficiente de “${s.product}” (em falta: ${num(s.qty)}) em ${s.date.split('-').reverse().join('/')}. Regista primeiro a compra ou corrige a quantidade.`);
  busy=true;$('save').disabled=true;
  const pk=Calc.key(product),price=type==='compra'?sale:(type==='venda'||order)&&!id&&priceOf(pk)===null?Math.round(total/qty):null;
  try{if(host?.change&&price!==null&&price!==priceOf(pk))await host.change(m=>{m.set(ref.id,{...body,id:ref.id});setMeta(m,product,{price})},'Guardar registo');else await ref.set(body);$('dlg').close();if(order){otab='abertas';if(location.hash!=='#encomendas')location.hash='encomendas'}else{kind=type;period=date.slice(0,period.length)}render();const k=Calc.key(product);if(type==='compra'&&!id&&host?.change&&(!metas.get(k)?.photo||priceOf(k)===null))toast('Compra guardada',()=>openProduct(k),priceOf(k)===null?'Pôr preço':'Pôr foto');else toast(order&&!id?'Guardada em Por entregar':TXT[type][2]+' guardada',id?null:()=>openForm(type),'Registar outra')}
  catch(e){fail(saveErr(e))}finally{busy=false;$('save').disabled=false}
}
async function del(id){
  const r=find(id);if(!r||busy)return;
  const s=r.type==='encomenda'?null:shortBy(regs.filter(x=>x.id!==id));
  if(s)return fail(`Não dá para apagar: já saiu “${s.product}” desta compra. Apaga primeiro a venda ou repõe o que tiraste do stock.`);
  if(!await ask(`Apagar esta ${MANY[r.type][0]}?`,`${r.product}, ${eur(r.total)}.${r.type==='venda'||r.type==='encomenda'?' Desaparece do histórico. Se o cliente desistiu, usa antes “Cancelar”.':''}`,'Apagar','Não apagar')||busy)return;
  busy=true;
  try{await col.doc(id).delete();$('dlg').close();const {id:_,...b}=r;toast(TXT[r.type][2]+' apagada',()=>col.doc(id).set(b))}
  catch(e){fail(saveErr(e))}finally{busy=false}
}
function toast(m,back,name='Anular'){undo=back||null;$('tMsg').textContent=m;$('tBtn').textContent=back?name:'Fechar';$('toast').hidden=false;clearTimeout(tTimer);tTimer=setTimeout(()=>$('toast').hidden=true,back?10000:6000)}

// Ficha do produto: nome e foto. shot: undefined = igual, null = sem foto, Blob = foto nova.
function preview(u){const b=$('pPic');b.replaceChildren();if(u){const i=new Image();i.alt='Foto do produto';i.src=u;b.append(i)}else b.textContent='Sem foto';$('pDel').hidden=!u}
function pErr(m){$('pErr').textContent=m||'';$('pErr').hidden=!m}
function openProduct(k){
  const p=Calc.summary(regs,'9999').products.find(p=>p.key===k)||[...regs,...orders].filter(r=>r.type!=='despesa'&&Calc.key(r.product)===k).map(r=>({name:r.product}))[0];if(!p)return;
  prod=k;shot=undefined;$('pName').value=p.name;$('pPrice').value=priceOf(k)===null?'':dec(priceOf(k));const cs=metas.get(k)?.cost;$('pCost').value=Number.isFinite(cs)?dec(cs):'';const mn=metas.get(k)?.min;$('pMin').value=Number.isFinite(mn)?String(mn).replace('.',','):'';pCalc();pErr();preview(null);
  const f=metas.get(k)?.photo;if(f){$('pPic').textContent='A abrir a foto…';$('pDel').hidden=false;host.photos.get(f).then(u=>{if(prod===k&&shot===undefined)preview(u)},()=>{if(prod===k&&shot===undefined)$('pPic').textContent='Não foi possível abrir a foto'})}
  if(!$('pdlg').open)$('pdlg').showModal();$('pTitle').focus();
}
function pPrice(){const t=$('pPrice').value.trim();return t?Math.round(Calc.parseNum(t)*100):null}
function pCalc(){
  const ct=$('pCost').value.trim(),cv=ct?Math.round(Calc.parseNum(ct)*100):undefined,p0=Calc.summary(regs,'').products.find(p=>p.key===prod),u=Calc.unitCost(p0,cv),p=u===null?null:{stock:0,stockValue:0,...p0,unitCost:u},v=pPrice(),f=p&&v!==null?Calc.forecast(p,v):null,b=$('pCalc');
  if(!f){const c=p&&Calc.forecast(p,0);b.className='';b.textContent=c?`Custo: ${eur(c.cost)} por unidade. Escreve o preço de venda para veres o lucro.`:'';b.hidden=!c;return}
  b.hidden=false;b.className=f.profit<0?'bad':'';
  b.innerHTML=`<span>Custo <b>${eur(f.cost)}</b></span><span>${f.profit<0?'Prejuízo':'Lucro'} por unidade <b class="${tone(f.profit)}">${eur(Math.abs(f.profit))}</b></span>${f.margin===null?'':`<span>Margem <b>${num(Math.round(f.margin*10)/10)}%</b></span>`}${p.stock>0?`<span>Se venderes os ${num(p.stock)} em stock <b class="${tone(f.all)}">${eur(f.all)}</b></span>`:''}`;
}
// Reduz a foto para poupar espaço e dados. Isto também retira a localização gravada pela câmara.
async function shrink(file){
  const u=URL.createObjectURL(file);
  try{const i=new Image();i.src=u;await i.decode();const k=Math.min(1,1000/Math.max(i.naturalWidth,i.naturalHeight)),c=document.createElement('canvas');
    c.width=Math.max(1,Math.round(i.naturalWidth*k));c.height=Math.max(1,Math.round(i.naturalHeight*k));const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(i,0,0,c.width,c.height);
    const b=await new Promise(r=>c.toBlob(r,'image/jpeg',.82));if(!b)throw 0;return b}finally{URL.revokeObjectURL(u)}
}
async function pick(e){
  const f=e.target.files[0];e.target.value='';if(!f)return;pErr();const k=prod;
  try{const b=await shrink(f);if(prod===k){shot=b;preview(URL.createObjectURL(b))}}catch{pErr('Não consegui abrir essa imagem. Experimenta outra foto.')}
}
async function saveProduct(ev){
  ev.preventDefault();if(busy)return;
  const name=$('pName').value.trim().replace(/\s+/g,' '),k=Calc.key(name),from=prod,old=metas.get(from)?.photo;
  if(!name)return pErr('Escreve o nome do produto.');
  const price=pPrice(),newPrice=price!==priceOf(from),mt=$('pMin').value.trim(),min=mt?Calc.parseNum(mt):null,cx=$('pCost').value.trim(),cost=cx?Math.round(Calc.parseNum(cx)*100):null,newCost=cost!==(metas.get(from)?.cost??null),newMin=min!==(metas.get(from)?.min??null);if(Number.isNaN(cost))return pErr('Escreve um custo válido, por exemplo 2,25.');if(Number.isNaN(min))return pErr('Escreve uma quantidade válida para o aviso de stock.');if(Number.isNaN(price))return pErr('Escreve um preço válido, por exemplo 12,50.');
  busy=true;$('pSave').disabled=true;$('pSave').textContent='A guardar…';pErr();let added=null;
  try{
    if(shot)added=await host.photos.add(shot);
    await host.change(m=>{
      const all=[...m.values()].filter(r=>r.type!=='despesa');
      if(k!==from&&all.some(r=>r.type!=='produto'&&Calc.key(r.product)===k))throw Object.assign(new Error(),{texto:`Já existe um produto chamado “${name}”.`});
      if(k!==from)for(const r of all)if(r.type==='produto'&&Calc.key(r.product)===k)m.delete(r.id);
      for(const r of all)if(Calc.key(r.product)===from)m.set(r.id,{...r,product:name});
      if(shot!==undefined||newPrice||newMin||newCost)setMeta(m,name,{...(shot!==undefined&&{photo:added}),...(newPrice&&{price}),...(newMin&&{min}),...(newCost&&{cost})})
    },'Alterar produto');
    if(shot!==undefined&&old)host.photos.remove(old);
    $('pdlg').close();toast('Produto guardado');
  }catch(e){if(added)host.photos.remove(added);pErr(saveErr(e))}
  finally{busy=false;$('pSave').disabled=false;$('pSave').textContent='Guardar'}
}

// Se a página for atualizada a meio do preenchimento, o formulário volta como estava.
const hot=window.claude?.hot;
function keep(){hot?.snapshot?.(()=>({period,edit:$('dlg').open?edit:null,dateTouched,fields:{...Object.fromEntries(FIELDS.map(f=>[f,$(f).value])),paid:$('paid').checked}}))}
let pending=null;
function restore(d){if(d?.period)period=d.period;pending=d?.edit?d:null;tryRestore();render()}
function tryRestore(){if(!pending||!ready)return;const p=pending,r=find(p.edit.id);pending=null;if(p.edit.id&&!r)return;openForm(p.edit.type,r,p.fields);dateTouched=p.dateTouched}

document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||b.disabled)return;const d=b.dataset;if($('aList').contains(b))$('adlg').close();
  if(b.id==='plus')$('kdlg').showModal();
  else if(d.buy)openForm('compra',null,{product:d.buy,qty:'',mode:'total',value:'',date:today()});
  else if(d.new){$('kdlg').close();openForm(d.new)}
  else if(d.g){const i=+d.g;gOver=null;gPick=gPick?.i===i?null:{p:period,i};graph.show()}
  else if(d.kind){kind=d.kind;$('q').value='';render()}
  else if(d.pick!==undefined)choose(d.pick);
  else if(d.step)step(+d.step);
  else if(d.mode)setMode(d.mode);
  else if(d.more)openMore(d.more);
  else if(d.ship)openShip(d.ship);
  else if(d.take)openTake(d.take);
  else if(d.out)putBack(d.out);
  else if(d.goto)location.hash=d.goto;
  else if(d.act)act(d.act,d.id);
  else if(d.otab){otab=d.otab;$('oq').value='';if(location.hash!=='#encomendas')location.hash='encomendas';render()}
  else if(d.edit){const r=find(d.edit);if(r)openForm(r.type,r)}
  else if(d.sell){const p=Calc.summary(regs,'9999').products.find(p=>p.key===d.sell);if(p)openForm('venda',null,{product:p.name,qty:'1',mode:'un',value:'',date:today()})}
  else if(d.prod){openProduct(d.prod);if(d.ask)$('pPrice').focus();if(d.cost)$('pCost').focus()}
  else if(d.p){period=d.p;render();if(d.top)scrollTo({top:0,behavior:'smooth'})}});
addEventListener('hashchange',show);show();
document.querySelector('nav').addEventListener('click',e=>{const l=e.target.closest('a');if(l){e.preventDefault();const h=l.getAttribute('href');if(location.hash===h)scrollTo(0,0);else location.hash=h}});
$('del').onclick=()=>del(edit.id);$('void').onclick=()=>{const r=find(edit.id);if(r&&!busy)openVoid(r)};$('xForm').onsubmit=saveVoid;$('xForm').oninput=()=>{$('xErr').hidden=true;voidSum()};$('xCancel').onclick=()=>leave($('xdlg'));$('oq').oninput=render;$('qp').oninput=render;
$('wForm').onsubmit=saveTake;$('wForm').oninput=()=>{$('wErr').hidden=true;takeSum()};$('wCancel').onclick=()=>leave($('wdlg'));
$('sForm').onsubmit=saveShip;$('sLink').oninput=()=>{$('sErr').hidden=true;shipLink()};$('sCancel').onclick=()=>leave($('sdlg'));
$('sPaste').onclick=async()=>{try{const t=await navigator.clipboard.readText();$('sLink').value=Calc.linkOf(t)||t.trim();$('sErr').hidden=true;shipLink()}catch{$('sLink').focus()}};
$('aCancel').onclick=()=>$('adlg').close();
$('kCancel').onclick=()=>$('kdlg').close();
$('cYes').onclick=()=>reply(true);$('cNo').onclick=()=>reply(false);$('cdlg').onclose=()=>{if(!$('cdlg').open)reply(false)};
// O browser pode fechar uma janela com Escape sem avisar; aqui passa sempre pela pergunta.
addEventListener('keydown',e=>{if(e.key!=='Escape'||e.isComposing)return;const g=$('cdlg').open?null:[$('dlg'),$('pdlg'),$('mdlg'),$('xdlg'),$('wdlg'),$('sdlg')].find(x=>x.open);if($('cdlg').open){e.preventDefault();reply(false)}else if(g){e.preventDefault();leave(g)}},true);
addEventListener('beforeunload',e=>{if(($('dlg').open||$('pdlg').open||$('mdlg').open||$('xdlg').open||$('wdlg').open||$('sdlg').open)&&!document.body.dataset.leave)e.preventDefault()});
for(const g of [$('adlg'),$('dlg'),$('pdlg'),$('kdlg'),$('cdlg'),$('mdlg'),$('xdlg'),$('wdlg'),$('sdlg')])g.onclick=e=>{if(e.target===g&&!busy){const r=g.getBoundingClientRect();if(e.clientY<r.top||e.clientY>r.bottom||e.clientX<r.left||e.clientX>r.right){if(![$('kdlg'),$('cdlg'),$('adlg')].includes(g))leave(g);else g.close()}}};
$('gPlot').onpointerover=e=>{if(e.pointerType!=='mouse')return;const b=e.target.closest('[data-g]');gOver=b?+b.dataset.g:null;graph.show?.()};$('gPlot').onpointerleave=()=>{gOver=null;graph.show?.()};
$('hEdit').onclick=openCash;$('mForm').onsubmit=saveCash;$('mCancel').onclick=()=>leave($('mdlg'));$('mVal').oninput=()=>$('mErr').hidden=true;
for(const id of ['dlg','pdlg','mdlg','xdlg','wdlg','sdlg'])$(id).oncancel=e=>{if(e.target!==$(id))return;e.preventDefault();leave($(id))};$('pCancel').onclick=()=>leave($('pdlg'));$('pForm').onsubmit=saveProduct;
$('pCost').oninput=$('pPrice').oninput=()=>{pErr();pCalc()};$('pCam').onchange=$('pFile').onchange=pick;$('pDel').onclick=()=>{shot=null;preview(null)};
$('prev').onclick=()=>shift(-1);$('next').onclick=()=>shift(1);
$('mMes').onclick=()=>{if(period.length===4){const t=today();period=t.startsWith(period)?t.slice(0,7):period+'-12';render()}};
$('mAno').onclick=()=>{period=period.slice(0,4);render()};
for(const id of ['qty','value'])$(id).onfocus=e=>setTimeout(()=>e.target.select(),0);
$('q').oninput=render;$('form').onsubmit=submit;$('cancel').onclick=()=>leave($('dlg'));
$('form').oninput=e=>{if(e.target.id==='date')dateTouched=true;if(e.target.id==='product')suggest();$('err').hidden=true;live();keep()};
$('tBtn').onclick=async()=>{$('toast').hidden=true;const u=undo;undo=null;if(u)try{await u()}catch(e){toast(saveErr(e))}};
$('csv').onclick=async()=>{if(!regs.length&&!orders.length)return toast('Ainda não há registos para exportar.');try{await downloads.save({filename:`contas-da-loja-${today()}.csv`,data:Calc.toCSV([...regs,...orders])})}catch(e){if(e?.code!=='declined')toast('Não foi possível exportar o ficheiro.')}};

function icon(){const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d');x.fillStyle='#1b3557';x.fillRect(0,0,256,256);
  x.fillStyle='#fff';x.fillRect(62,138,34,56);x.fillRect(111,104,34,90);x.fillRect(160,62,34,132);return c.toDataURL('image/png')}
let stale=false,got=false;
async function start(){
  await host?.ready?.();
  const timer=setTimeout(()=>{stale=true;note(got?'Sem resposta do servidor: os dados podem estar desatualizados.':'Os dados estão a demorar a chegar. Verifica a ligação.');if(got){ready=true;render()}},10000);
  const use=host?.use;
  const db=use?await use('db').catch(()=>null):null;
  if(!db){clearTimeout(timer);stale=true;document.body.classList.add('ready');return note('Não foi possível abrir os teus dados. Abre esta página no Claude com a sessão iniciada.')}
  col=db.collection('registos');
  col.onSnapshot(s=>{
    metas=new Map(s.docs.map(d=>d.data()).filter(d=>d.type==='produto').map(d=>[Calc.key(d.product),d]));
    const c=s.docs.map(d=>d.data()).find(d=>d.type==='caixa')?.start;caixa=Number.isInteger(c)&&c>=0?c:null;
    const every=s.docs.map(d=>({...d.data(),id:d.id})).filter(r=>(TXT[r.type]||r.type==='perda')&&typeof r.date==='string'&&(r.type==='despesa'||r.qty>0));regs=every.filter(r=>r.type!=='encomenda');orders=every.filter(r=>r.type==='encomenda');got=true;
    if(!s.metadata.fromCache){clearTimeout(timer);stale=false;ready=true;note('')}
    render();tryRestore();
  },e=>{clearTimeout(timer);stale=true;ready=false;render();note('A ligação aos dados foi interrompida. Fecha e volta a abrir a app.')});
  downloads=await use('downloads').catch(()=>null);$('csv').hidden=!downloads;
  const desk=await use('desktop').catch(()=>null);
  if(desk?.app?.dock)desk.app.dock.setIcon(icon()).catch(()=>{});
  const offer=st=>{if(st==='cancelled'||st==='opened')return;$('inst').hidden=st!=='available'};
  if(desk?.install&&!desk.window){offer(await desk.install.state().catch(()=>''));$('inst').onclick=()=>desk.install.request().then(offer,()=>toast('Não foi possível instalar.'))}
}
if(hot?.ready)hot.ready(restore);else restore(hot?.data);
keep();start();
}
