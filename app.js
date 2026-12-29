// Ecrãs da app. Os cálculos estão em calc.js e a gravação em store.js.
{
const $=id=>document.getElementById(id), esc=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';');
const eur=c=>(Math.round(c)/100).toLocaleString('pt-PT',{style:'currency',currency:'EUR'}), num=n=>n.toLocaleString('pt-PT',{maximumFractionDigits:3});
const pad=n=>String(n).padStart(2,'0'), today=()=>{const d=new Date();return d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())};
const TXT={compra:['Nova compra','Editar compra','Compra'],venda:['Nova venda','Editar venda','Venda'],despesa:['Nova despesa','Editar despesa','Despesa']};
const MANY={compra:['compra','compras','Registar compra'],venda:['venda','vendas','Registar venda'],despesa:['despesa','despesas','Registar despesa']};
const FIELDS=['product','qty','mode','value','date','sale'];
const host=window.claude?.use?window.claude:window.Loja;
let kind='compra',caixa=null,gPick=null,gOver=null;
let metas=new Map(),prod=null,shot=null,auto='',autoSale='';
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
function fill(){if(host?.photos&&!$('v-produtos').hidden)document.querySelectorAll('[data-photo]').forEach(el=>{const p=el.dataset.photo;el.removeAttribute('data-photo');host.photos.get(p).then(u=>{const i=new Image();i.alt='';i.onload=()=>el.replaceChildren(i);i.src=u}).catch(()=>el.setAttribute('data-photo',p))})}
const ICON={compra:'<path d="M4 8h16l-1.5 12h-13zM8.5 8a3.5 3.5 0 0 1 7 0"/>',venda:'<path d="M12 19V5M6 11l6-6 6 6"/>',despesa:'<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/>'};
for(const id of ['reg','kinds'])$(id).innerHTML=Object.keys(TXT).map(t=>`<button type="button" class="kind" data-new="${t}" disabled><i class="ic ${t}" aria-hidden="true"><svg viewBox="0 0 24 24">${ICON[t]}</svg></i><span>${TXT[t][2]}</span></button>`).join('');
const day=d=>{const t=today();if(d===t)return'Hoje';const y=new Date();y.setDate(y.getDate()-1);if(d===y.getFullYear()+'-'+pad(y.getMonth()+1)+'-'+pad(y.getDate()))return'Ontem';const [a,m,g]=d.split('-');return new Date(+a,m-1,+g).toLocaleDateString('pt-PT',{weekday:'long',day:'numeric',month:'long'})};
const moves=l=>{let last='';return l.map(r=>{const h=r.date!==last?`<h3>${esc(day(r.date))}</h3>`:'';last=r.date;
  return h+`<button class="mv" data-edit="${esc(r.id)}"><i class="ic ${r.type}" aria-hidden="true"><svg viewBox="0 0 24 24">${ICON[r.type]}</svg></i><span><b>${esc(r.product)}</b><small>${TXT[r.type][2]}${r.type==='despesa'?'':`, ${num(r.qty)} × ${eur(r.total/r.qty)}`}</small></span><strong class="${r.type==='venda'?'pos':'neg'}">${r.type==='venda'?'+':'−'}${eur(r.total)}</strong></button>`}).join('')};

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
  const s=Calc.summary(regs,period);
  money('fSpent',s.spent,tone(-s.spent));money('fSold',s.sold,tone(s.sold));money('fProfit',s.profit);$('hero').classList.toggle('loss',tone(s.profit)==='neg');$('hName').textContent=tone(s.profit)==='neg'?'Prejuízo':'Lucro';
  $('sSpent').textContent=`Compras ${eur(s.purchases)}, despesas ${eur(s.expenses)}`;
  $('sSold').textContent=s.sold?`Custou-te ${eur(s.cogs)}`:'Ainda sem vendas';
  $('sProfit').textContent=s.sold?`${num(Math.round(s.profit/s.sold*1000)/10)}% do que vendeste`:s.spent?'Ainda sem vendas neste período':'Sem movimentos neste período';
  $('fStock').textContent=eur(s.stockValue);
  cashCard();graph();months();
  const bad=Calc.missing(regs);
  if(bad.total)note(`Há vendas sem stock suficiente: ${[...new Set(bad.list.map(x=>x.product))].join(', ')}. O lucro está acima do real até registares a compra em falta.`);else if(!stale)note('');
  chart();
  const q=Calc.key($('q').value),qp=Calc.key($('qp').value);
  const ps=s.products.filter(p=>!qp||p.key.includes(qp));
  $('prods').innerHTML=ps.map(q=>{const pv=priceOf(q.key),fc=pv===null?null:Calc.forecast(q,pv),p=fc?{...q,unitCost:fc.cost,unitSale:pv,unitProfit:fc.profit}:q;const loss=p.unitProfit!==null&&p.unitProfit<0,w=loss?p.unitSale/p.unitCost*100:p.unitSale?p.unitCost/p.unitSale*100:100;
    return `<article><div class="top"><button class="who" data-prod="${esc(p.key)}" ${host?.change?'':'disabled'} aria-label="Editar ${esc(p.name)}">${face(p)}<span><b>${esc(p.name)}</b><small>${num(p.stock)} em stock${p.soldQty?`, ${num(p.soldQty)} vendidos`:''}</small></span></button><button class="sell" data-sell="${esc(p.key)}" ${p.stock>0?'':'disabled'} aria-label="Vender ${esc(p.name)}">Vender</button></div>
    ${p.unitSale===null?'':`<div class="split" aria-hidden="true"><i style="width:${w}%"></i><i class="${loss?'dn':'up'}"></i></div>`}
    <dl><div><dt>Custo/un.</dt><dd>${p.unitCost===null?'–':eur(p.unitCost)}</dd></div><div><dt>${fc?'Preço de venda':'Venda/un.'}</dt><dd>${p.unitSale===null?'–':eur(p.unitSale)}</dd></div><div><dt>Lucro/un.</dt><dd class="${p.unitProfit===null?'':tone(p.unitProfit)}">${p.unitProfit===null?'–':eur(p.unitProfit)}</dd></div><div><dt>Lucro total</dt><dd class="${p.soldQty?tone(p.profit):''}">${p.soldQty?eur(p.profit):'–'}</dd></div></dl>${host?.change&&pv===null?`<button class="sell ask" data-prod="${esc(p.key)}" data-ask="1">Pôr preço de venda</button>`:''}</article>`}).join('')
    ||`<p class="empty">${qp?'Nenhum produto com esse nome.':'Os produtos aparecem aqui quando registares a primeira compra.'}</p>`;
  fill();
  const all=Calc.order(regs).filter(r=>r.date.startsWith(period)).reverse(),own=all.filter(r=>r.type===kind),l=own.filter(r=>!q||Calc.key(r.product).includes(q)),[one,many,add]=MANY[kind];
  document.querySelectorAll('[data-kind]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.kind===kind));
  $('kSum').innerHTML=`<div><small>${own.length} ${own.length===1?one:many}</small><strong class="${own.length?kind==='venda'?'pos':'neg':''}">${eur(own.reduce((s,r)=>s+r.total,0))}</strong></div><button class="go" data-new="${kind}">${add}</button>`;
  $('list').innerHTML=moves(l)||`<p class="empty">${q?'Nada encontrado.':`Sem ${many} neste período.`}</p>`;
  $('recent').innerHTML=moves(all.slice(0,5))||(regs.length?'<p class="empty">Sem movimentos neste período.</p>':'<div class="empty"><p>Começa pela primeira compra: o produto, quantos compraste e quanto pagaste.</p><button class="go" data-new="compra">Registar compra</button></div>');
  $('names').innerHTML=[...new Map(regs.filter(r=>r.type!=='despesa').map(r=>[Calc.key(r.product),r.product]).reverse())].map(([,n])=>`<option value="${esc(n)}">`).join('');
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
  const short=c=>{const e=c/100;return (Math.abs(e)>=10000?(e/1000).toLocaleString('pt-PT',{maximumFractionDigits:1})+' mil':e.toLocaleString('pt-PT',{maximumFractionDigits:2}))+' €'};
  $('gPlot').innerHTML=`<div class="gy" aria-hidden="true">${ticks.map(v=>`<span style="top:${pos(v)}%">${short(v)}</span>`).join('')}</div><div class="gx"><div class="grid">${ticks.map(v=>`<u class="${v?'':'zero'}" style="top:${pos(v)}%"></u>`).join('')}</div>${g.map((w,i)=>`<button type="button" data-g="${i}" aria-pressed="false" aria-label="${esc(full[i])}: ${SER.map(([k,n])=>n.toLowerCase()+' '+eur(w[k])).map(esc).join(', ')}"><span>${SER.map(([k])=>`<i class="s-${k}${w[k]<0?' dn':''}" style="top:${pos(Math.max(w[k],0))}%;height:${Math.abs(w[k])/span*100}%"></i>`).join('')}</span><small>${y?esc(names[i][0])+'<em>'+esc(names[i].slice(1))+'</em>':esc(names[i])}</small></button>`).join('')}</div>`;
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
  $('hWhy').textContent=can?'É o dinheiro que sobra depois de pagares as compras e as despesas.':h.cash===0?'As vendas pagaram o que gastaste, mas ainda não sobra dinheiro.':`Ainda te faltam ${eur(-h.cash)} em vendas para recuperares o que gastaste.`;
  $('hSum').innerHTML=(caixa===null?'':`<span>Dinheiro no início <b>${eur(caixa)}</b></span>`)+`<span>Vendas <b>${h.sold?'+':''}${eur(h.sold)}</b></span><span>Compras e despesas <b>${h.spent?'−':''}${eur(h.spent)}</b></span>`+(h.stock?`<span>Parado em stock <b>${eur(h.stock)}</b></span>`:'');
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
const VIEWS=['inicio','produtos','movimentos'];
function show(){const v=VIEWS.includes(location.hash.slice(1))?location.hash.slice(1):'inicio';VIEWS.forEach(x=>{$('v-'+x).hidden=x!==v;$('t-'+x)[x===v?'setAttribute':'removeAttribute']('aria-current','page')});scrollTo(0,0);fill()}
function shift(d){if(period.length===4)period=String(+period+d);else{const [y,m]=period.split('-');const t=new Date(+y,m-1+d,1);period=t.getFullYear()+'-'+pad(t.getMonth()+1)}render()}

function openForm(type,r,fields){
  edit={type,id:r?.id||null};dateTouched=!!r;$('del').hidden=!r;
  $('dT').textContent=TXT[type][r?1:0];const d=type==='despesa';
  $('qtyRow').hidden=d;$('saleRow').hidden=type!=='compra'||!host?.change;$('lProd').textContent=d?'Descrição':'Produto';$('product').placeholder=d?'Ex.: renda, portes, sacos':'';
  if(d)$('product').removeAttribute('list');else $('product').setAttribute('list','names');
  const even=r&&!d&&Number.isInteger(r.total/r.qty), t=n=>String(n).replace('.',',');
  const v=fields||{product:r?.product||'',qty:r&&!d?t(r.qty):'',mode:r&&!even?'total':'un',value:r?t(((even?r.total/r.qty:r.total)/100).toFixed(2)):'',date:r?.date||today()};
  FIELDS.forEach(f=>$(f).value=v[f]??'');auto=autoSale='';suggest();$('err').hidden=true;live();
  if(!$('dlg').open)$('dlg').showModal();if(!matchMedia('(pointer:coarse)').matches)$(v.product&&!r?'qty':'product').focus();keep();
}
function read(){
  const d=edit.type==='despesa',qty=d?0:Math.round(Calc.parseNum($('qty').value)*1000)/1000,val=Calc.parseNum($('value').value);
  return{qty,val,total:Math.round(val*100*(d||$('mode').value==='total'?1:qty))};
}
// Numa venda nova, põe o preço de venda do produto, sem mexer num valor escrito à mão.
function suggest(){
  if(edit.type==='compra'&&(!$('sale').value||$('sale').value===autoSale)){const p=priceOf(Calc.key($('product').value));$('sale').value=autoSale=p===null?'':dec(p)}
  if(edit.type!=='venda'||edit.id||($('value').value&&$('value').value!==auto))return;
  const p=priceOf(Calc.key($('product').value));auto=p===null?'':dec(p);$('value').value=auto;if(auto)$('mode').value='un';
}
const saleOf=()=>{const t=$('sale').value.trim();return edit.type==='compra'&&t?Math.round(Calc.parseNum(t)*100):null};
// Dados do produto (preço, foto) dentro de uma alteração já aberta.
function setMeta(m,name,patch){const k=Calc.key(name),n=[...m.values()].find(r=>r.type==='produto'&&Calc.key(r.product)===k)||{id:'p-'+crypto.randomUUID(),type:'produto',product:name};m.set(n.id,{...n,...patch})}
function live(){
  const {qty,total}=read(),d=edit.type==='despesa',ok=!d&&qty>0&&total>=0;$('sum').hidden=!ok;if(!ok)return;
  let gain=0,m=`Total: ${eur(total)} (${eur(total/qty)} por unidade)`;
  if(edit.type==='compra'){const s=saleOf();if(s!==null&&Number.isFinite(s)){const l=s-total/qty;gain=l;m+=`. A vender a ${eur(s)}, ${l<0?'perdes':'ganhas'} ${eur(Math.abs(l))} por unidade${s>0?` (margem ${num(Math.round(l/s*1000)/10)}%)`:''}`}}
  if(edit.type==='venda'){const p=Calc.summary(regs.filter(r=>r.id!==edit.id),$('date').value||today()).products.find(p=>p.key===Calc.key($('product').value));
    if(p&&p.stock>0){const c=p.stockValue/p.stock;gain=total-c*qty;m+=`. Custo ${eur(c)}, ${tone(gain)==='neg'?'prejuízo':'lucro'} ${eur(Math.abs(gain))}. Em stock: ${num(p.stock)}, ficam ${num(Math.max(0,Math.round((p.stock-qty)*1000)/1000))}`}
    if(host?.change&&!edit.id&&p&&priceOf(p.key)===null)m+='. Este preço fica guardado no produto'}
  $('sum').className=tone(gain);$('sum').textContent=m;
}
function fail(m,f){$('err').textContent=m;$('err').hidden=false;if(f)$(f).focus()}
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
  const old=regs.find(r=>r.id===id),ref=id?col.doc(id):col.doc();
  const body={type,product,qty,total,date,created:old?.created||Date.now()};
  const s=shortBy([...regs.filter(r=>r.id!==ref.id),{...body,id:ref.id}]);
  if(s)return fail(`Stock insuficiente de “${s.product}” (em falta: ${num(s.qty)}) em ${s.date.split('-').reverse().join('/')}. Regista primeiro a compra ou corrige a quantidade.`);
  busy=true;$('save').disabled=true;
  const pk=Calc.key(product),price=type==='compra'?sale:type==='venda'&&!id&&priceOf(pk)===null?Math.round(total/qty):null;
  try{if(host?.change&&price!==null&&price!==priceOf(pk))await host.change(m=>{m.set(ref.id,{...body,id:ref.id});setMeta(m,product,{price})},'Guardar registo');else await ref.set(body);$('dlg').close();kind=type;period=date.slice(0,period.length);render();const k=Calc.key(product);if(type==='compra'&&!id&&host?.change&&(!metas.get(k)?.photo||priceOf(k)===null))toast('Compra guardada',()=>openProduct(k),priceOf(k)===null?'Pôr preço':'Pôr foto');else toast(TXT[type][2]+' guardada')}
  catch(e){fail(saveErr(e))}finally{busy=false;$('save').disabled=false}
}
async function del(id){
  const r=regs.find(r=>r.id===id);if(!r||busy)return;
  const s=shortBy(regs.filter(x=>x.id!==id));
  if(s)return fail(`Não dá para apagar: já vendeste “${s.product}” desta compra. Apaga primeiro a venda.`);
  if(!await ask(`Apagar esta ${MANY[r.type][0]}?`,`${r.product}, ${eur(r.total)}.`,'Apagar','Não apagar')||busy)return;
  busy=true;
  try{await col.doc(id).delete();$('dlg').close();const {id:_,...b}=r;toast(TXT[r.type][2]+' apagada',()=>col.doc(id).set(b))}
  catch(e){fail(saveErr(e))}finally{busy=false}
}
function toast(m,back,name='Anular'){undo=back||null;$('tMsg').textContent=m;$('tBtn').textContent=back?name:'Fechar';$('toast').hidden=false;clearTimeout(tTimer);tTimer=setTimeout(()=>$('toast').hidden=true,back?10000:6000)}

// Ficha do produto: nome e foto. shot: undefined = igual, null = sem foto, Blob = foto nova.
function preview(u){const b=$('pPic');b.replaceChildren();if(u){const i=new Image();i.alt='Foto do produto';i.src=u;b.append(i)}else b.textContent='Sem foto';$('pDel').hidden=!u}
function pErr(m){$('pErr').textContent=m||'';$('pErr').hidden=!m}
function openProduct(k){
  const p=Calc.summary(regs,'9999').products.find(p=>p.key===k)||regs.filter(r=>r.type!=='despesa'&&Calc.key(r.product)===k).map(r=>({name:r.product}))[0];if(!p)return;
  prod=k;shot=undefined;$('pName').value=p.name;$('pPrice').value=priceOf(k)===null?'':dec(priceOf(k));pCalc();pErr();preview(null);
  const f=metas.get(k)?.photo;if(f){$('pPic').textContent='A abrir a foto…';$('pDel').hidden=false;host.photos.get(f).then(u=>{if(prod===k&&shot===undefined)preview(u)},()=>{if(prod===k&&shot===undefined)$('pPic').textContent='Não foi possível abrir a foto'})}
  if(!$('pdlg').open)$('pdlg').showModal();$('pTitle').focus();
}
function pPrice(){const t=$('pPrice').value.trim();return t?Math.round(Calc.parseNum(t)*100):null}
function pCalc(){
  const p=Calc.summary(regs,'9999').products.find(p=>p.key===prod),v=pPrice(),f=p&&v!==null?Calc.forecast(p,v):null,b=$('pCalc');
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
  const price=pPrice(),newPrice=price!==priceOf(from);if(Number.isNaN(price))return pErr('Escreve um preço válido, por exemplo 12,50.');
  busy=true;$('pSave').disabled=true;$('pSave').textContent='A guardar…';pErr();let added=null;
  try{
    if(shot)added=await host.photos.add(shot);
    await host.change(m=>{
      const all=[...m.values()].filter(r=>r.type!=='despesa');
      if(k!==from&&all.some(r=>r.type!=='produto'&&Calc.key(r.product)===k))throw Object.assign(new Error(),{texto:`Já existe um produto chamado “${name}”.`});
      if(k!==from)for(const r of all)if(r.type==='produto'&&Calc.key(r.product)===k)m.delete(r.id);
      for(const r of all)if(Calc.key(r.product)===from)m.set(r.id,{...r,product:name});
      if(shot!==undefined||newPrice)setMeta(m,name,{...(shot!==undefined&&{photo:added}),...(newPrice&&{price})})
    },'Alterar produto');
    if(shot!==undefined&&old)host.photos.remove(old);
    $('pdlg').close();toast('Produto guardado');
  }catch(e){if(added)host.photos.remove(added);pErr(saveErr(e))}
  finally{busy=false;$('pSave').disabled=false;$('pSave').textContent='Guardar'}
}

// Se a página for atualizada a meio do preenchimento, o formulário volta como estava.
const hot=window.claude?.hot;
function keep(){hot?.snapshot?.(()=>({period,edit:$('dlg').open?edit:null,dateTouched,fields:Object.fromEntries(FIELDS.map(f=>[f,$(f).value]))}))}
let pending=null;
function restore(d){if(d?.period)period=d.period;pending=d?.edit?d:null;tryRestore();render()}
function tryRestore(){if(!pending||!ready)return;const p=pending,r=regs.find(r=>r.id===p.edit.id);pending=null;if(p.edit.id&&!r)return;openForm(p.edit.type,r,p.fields);dateTouched=p.dateTouched}

document.addEventListener('click',e=>{const b=e.target.closest('button');if(!b||b.disabled)return;const d=b.dataset;
  if(b.id==='plus')$('kdlg').showModal();
  else if(d.new){$('kdlg').close();openForm(d.new)}
  else if(d.g){const i=+d.g;gOver=null;gPick=gPick?.i===i?null:{p:period,i};graph.show()}
  else if(d.kind){kind=d.kind;$('q').value='';render()}
  else if(d.edit){const r=regs.find(r=>r.id===d.edit);if(r)openForm(r.type,r)}
  else if(d.sell){const p=Calc.summary(regs,'9999').products.find(p=>p.key===d.sell);if(p)openForm('venda',null,{product:p.name,qty:'1',mode:'un',value:'',date:today()})}
  else if(d.prod){openProduct(d.prod);if(d.ask)$('pPrice').focus()}
  else if(d.p){period=d.p;render();if(d.top)scrollTo({top:0,behavior:'smooth'})}});
addEventListener('hashchange',show);show();
document.querySelector('nav').addEventListener('click',e=>{const l=e.target.closest('a');if(l){e.preventDefault();const h=l.getAttribute('href');if(location.hash===h)scrollTo(0,0);else location.hash=h}});
$('del').onclick=()=>del(edit.id);$('qp').oninput=render;
$('kCancel').onclick=()=>$('kdlg').close();
$('cYes').onclick=()=>reply(true);$('cNo').onclick=()=>reply(false);$('cdlg').onclose=()=>{if(!$('cdlg').open)reply(false)};
// O browser pode fechar uma janela com Escape sem avisar; aqui passa sempre pela pergunta.
addEventListener('keydown',e=>{if(e.key!=='Escape'||e.isComposing)return;const g=$('cdlg').open?null:[$('dlg'),$('pdlg'),$('mdlg')].find(x=>x.open);if($('cdlg').open){e.preventDefault();reply(false)}else if(g){e.preventDefault();leave(g)}},true);
addEventListener('beforeunload',e=>{if(($('dlg').open||$('pdlg').open||$('mdlg').open)&&!document.body.dataset.leave)e.preventDefault()});
for(const g of [$('dlg'),$('pdlg'),$('kdlg'),$('cdlg'),$('mdlg')])g.onclick=e=>{if(e.target===g&&!busy){const r=g.getBoundingClientRect();if(e.clientY<r.top||e.clientY>r.bottom||e.clientX<r.left||e.clientX>r.right){if(g!==$('kdlg')&&g!==$('cdlg'))leave(g);else g.close()}}};
$('gPlot').onpointerover=e=>{if(e.pointerType!=='mouse')return;const b=e.target.closest('[data-g]');gOver=b?+b.dataset.g:null;graph.show?.()};$('gPlot').onpointerleave=()=>{gOver=null;graph.show?.()};
$('hEdit').onclick=openCash;$('mForm').onsubmit=saveCash;$('mCancel').onclick=()=>leave($('mdlg'));$('mVal').oninput=()=>$('mErr').hidden=true;
for(const id of ['dlg','pdlg','mdlg'])$(id).oncancel=e=>{if(e.target!==$(id))return;e.preventDefault();leave($(id))};$('pCancel').onclick=()=>leave($('pdlg'));$('pForm').onsubmit=saveProduct;
$('pPrice').oninput=()=>{pErr();pCalc()};$('pCam').onchange=$('pFile').onchange=pick;$('pDel').onclick=()=>{shot=null;preview(null)};
$('prev').onclick=()=>shift(-1);$('next').onclick=()=>shift(1);
$('mMes').onclick=()=>{if(period.length===4){const t=today();period=t.startsWith(period)?t.slice(0,7):period+'-12';render()}};
$('mAno').onclick=()=>{period=period.slice(0,4);render()};
$('q').oninput=render;$('form').onsubmit=submit;$('cancel').onclick=()=>leave($('dlg'));
$('form').oninput=e=>{if(e.target.id==='date')dateTouched=true;if(e.target.id==='product')suggest();$('err').hidden=true;live();keep()};
$('tBtn').onclick=async()=>{$('toast').hidden=true;const u=undo;undo=null;if(u)try{await u()}catch(e){toast(saveErr(e))}};
$('csv').onclick=async()=>{if(!regs.length)return toast('Ainda não há registos para exportar.');try{await downloads.save({filename:`contas-da-loja-${today()}.csv`,data:Calc.toCSV(regs)})}catch(e){if(e?.code!=='declined')toast('Não foi possível exportar o ficheiro.')}};

function icon(){const c=document.createElement('canvas');c.width=c.height=256;const x=c.getContext('2d');x.fillStyle='#0a6b4b';x.beginPath();x.roundRect(12,12,232,232,52);x.fill();
  x.fillStyle='#fff';x.fillRect(62,128,132,76);x.fillStyle='#0a6b4b';x.fillRect(138,150,36,54);x.fillStyle='#ffc83d';x.fillRect(80,150,42,32);
  for(let i=0;i<5;i++){x.fillStyle=i%2?'#fff':'#ffc83d';const l=48+i*32;x.fillRect(l,64,32,58);x.beginPath();x.arc(l+16,122,16,0,Math.PI);x.fill()}return c.toDataURL('image/png')}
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
    regs=s.docs.map(d=>({...d.data(),id:d.id})).filter(r=>TXT[r.type]&&typeof r.date==='string'&&(r.type==='despesa'||r.qty>0));got=true;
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
