new MutationObserver(()=>{for(const c of document.querySelectorAll('.stack td:not([data-l])')){let i=0,p=c;while(p=p.previousElementSibling)i+=p.colSpan;c.dataset.l=c.closest('table').rows[0].cells[i]?.textContent||''}}).observe(document,{childList:true,subtree:true})
{
const $=i=>document.getElementById(i);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=v=>Math.max(0,Math.floor(Number(v)||0));
const uid=()=>(crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2)).replace(/-/g,'').slice(0,16);
let products={}, machines={}, logRows=[], view='stock';

// ---------- derived ----------
const inMachines=pid=>Object.values(machines).reduce((s,m)=>s+num(m.items?.[pid]),0);
const sorted=o=>Object.entries(o).sort((a,b)=>String(a[1].name).localeCompare(String(b[1].name)));

// ---------- render ----------
function renderStats(){
  const store=Object.values(products).reduce((s,p)=>s+num(p.storage),0);
  const inm=Object.keys(products).reduce((s,id)=>s+inMachines(id),0);
  const low=Object.values(products).filter(p=>p.low!=null&&num(p.storage)<=num(p.low)).length;
  const s=[[store+inm,'Total units on hand','hi'],[store,'In storage'],[inm,'In machines'],[Object.keys(machines).length,'Machines'],[low,'Low on storage']];
  $('stats').innerHTML=s.map(([n,l,c])=>`<div class="stat ${c||''}"><b>${n}</b><span>${l}</span></div>`).join('');
}
function renderProducts(){
  const rows=sorted(products);
  if(!rows.length){$('products').innerHTML='<div class="empty">No products yet. Add your first prize to start tracking.</div>';return}
  $('products').innerHTML=`<table class="stack"><thead><tr><th>Product</th><th class="n">On hand</th><th class="n">In storage</th><th class="n">In machines</th><th>Where</th><th></th></tr></thead><tbody>${rows.map(([id,p])=>{
    const im=inMachines(id),st=num(p.storage),isLow=p.low!=null&&st<=num(p.low);
    const where=sorted(machines).filter(([,m])=>num(m.items?.[id])>0).map(([,m])=>`<span class="chip">${esc(m.name)} · ${num(m.items[id])}</span>`).join('');
    return `<tr><td><div class="name">${esc(p.name)}</div>${p.cost!=null&&p.cost!==''?`<div class="sub">$${Number(p.cost).toFixed(2)} each</div>`:''}</td>
    <td class="n big">${st+im}</td><td class="n ${isLow?'low':''}">${st}${isLow?' · low':''}</td><td class="n">${im}</td>
    <td>${where||'<span class="sub">None loaded</span>'}</td>
    <td><div class="btns"><button class="b s" data-a="receive" data-p="${esc(id)}">Receive</button><button class="b g s" data-a="editP" data-p="${esc(id)}">Edit</button></div></td></tr>`}).join('')}</tbody></table>`;
}
function renderMachines(){
  const ms=sorted(machines);
  if(!ms.length){$('machines').innerHTML='<div class="empty">No machines yet. Add one, then load prizes into it.</div>';return}
  $('machines').innerHTML='<div class="grid">'+ms.map(([mid,m])=>{
    const items=Object.entries(m.items||{}).filter(([pid,q])=>num(q)>0&&products[pid]).sort((a,b)=>String(products[a[0]].name).localeCompare(String(products[b[0]].name)));
    const tot=items.reduce((s,[,q])=>s+num(q),0);
    return `<article class="mc"><div class="hd"><div><h3>${esc(m.name)}</h3>${m.location?`<div style="font-size:14px">${esc(m.location)}</div>`:''}</div><div class="tot">${tot}<small>prizes inside</small></div></div>
    <ul>${items.length?items.map(([pid,q])=>`<li><span class="q">${num(q)}</span><span class="p">${esc(products[pid].name)}</span>
      <span class="btns"><button class="b g s" data-a="unload" data-m="${esc(mid)}" data-p="${esc(pid)}" title="Move back to storage">Pull</button><button class="b g s" data-a="won" data-m="${esc(mid)}" data-p="${esc(pid)}" title="Prizes won by players">Won</button></span></li>`).join(''):'<li class="sub">Empty. Load some prizes.</li>'}</ul>
    <div class="ft"><button class="b s" data-a="load" data-m="${esc(mid)}">Load prizes</button><button class="b g s" data-a="count" data-m="${esc(mid)}">Count machine</button><button class="b g s" data-a="editM" data-m="${esc(mid)}">Edit</button></div></article>`}).join('')+'</div>';
}
function renderLog(){
  $('log').innerHTML=logRows.length?logRows.map(r=>`<li><time>${new Date(r.t).toLocaleString([], {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'})}</time><span>${esc(r.text)}</span></li>`).join(''):'<li class="sub">Nothing recorded yet.</li>';
}
function render(){renderStats();renderProducts();renderMachines();renderLog()}

// ---------- tabs ----------
function show(v){view=v;for(const t of['stock','machines','log']){$('v-'+t).classList.toggle('hide',t!==v);$('tab-'+t).setAttribute('aria-selected',t===v)}
  if(location.hash!=='#'+v)history.replaceState(null,'','#'+v)}
for(const t of['stock','machines','log'])$('tab-'+t).addEventListener('click',()=>show(t));
const fromHash=()=>{const h=location.hash.slice(1);if(['stock','machines','log'].includes(h))show(h)};
addEventListener('hashchange',fromHash);fromHash();

// ---------- dialog ----------
let onOk=null;
function form(title,fields,okText,handler){
  $('dlgTitle').textContent=title;$('dlgErr').textContent='';$('dlgOk').textContent=okText||'Save';
  $('dlgFields').innerHTML=fields.map(f=>`<label for="f-${f.id}">${esc(f.label)}</label>`+(f.options?
    `<select id="f-${f.id}">${f.options.map(([v,l])=>`<option value="${esc(v)}"${v===f.value?' selected':''}>${esc(l)}</option>`).join('')}</select>`:
    `<input id="f-${f.id}" type="${f.type||'text'}" ${f.type==='number'?'inputmode="numeric" min="0" step="'+(f.step||1)+'"':''} value="${esc(f.value??'')}" placeholder="${esc(f.ph||'')}">`)).join('');
  onOk=handler;$('dlg').showModal();setTimeout(()=>$('dlgFields').querySelector('input,select')?.focus(),30);
}
$('dlgCancel').addEventListener('click',()=>$('dlg').close());
$('dlgForm').addEventListener('submit',async e=>{e.preventDefault();
  const vals={};for(const el of $('dlgFields').querySelectorAll('input,select'))vals[el.id.slice(2)]=el.value.trim();
  try{const msg=await onOk(vals);if(msg){$('dlgErr').textContent=msg;return}$('dlg').close()}catch(err){$('dlgErr').textContent='Could not save: '+(err?.message||err)}});

// ---------- writes ----------
let saving=Promise.resolve();
function persist(){const snap=JSON.stringify({version:1,products,machines,log:logRows});
  saving=saving.then(()=>window.store.save(snap)).catch(e=>note('Could not save to disk: '+(e?.message||e)));return saving}
async function saveP(id,p){products[id]=p;render();await persist()}
async function saveM(id,m){machines[id]=m;render();await persist()}
async function log(text){logRows.unshift({t:Date.now(),text});logRows=logRows.slice(0,1000);renderLog();await persist()}
const prodOpts=()=>sorted(products).map(([id,p])=>[id,`${p.name} (${num(p.storage)} in storage)`]);

$('addProduct').addEventListener('click',()=>form('Add product',[
  {id:'name',label:'Product name',ph:'e.g. Plush bear, small'},
  {id:'storage',label:'Starting quantity in storage',type:'number',value:0},
  {id:'cost',label:'Cost per unit (optional)',type:'number',step:'0.01'},
  {id:'low',label:'Warn me when storage drops to (optional)',type:'number'}],'Add product',async v=>{
  if(!v.name)return 'Give the product a name.';
  const p={name:v.name,storage:num(v.storage),cost:v.cost===''?null:Number(v.cost),low:v.low===''?null:num(v.low),created:Date.now()};
  await saveP(uid(),p);await log(`Added product ${p.name} with ${p.storage} in storage`)}));

$('addMachine').addEventListener('click',()=>form('Add machine',[
  {id:'name',label:'Machine name',ph:'e.g. Crane 1'},{id:'location',label:'Location (optional)',ph:'e.g. Front entrance'}],'Add machine',async v=>{
  if(!v.name)return 'Give the machine a name.';
  await saveM(uid(),{name:v.name,location:v.location,items:{},created:Date.now()});await log(`Added machine ${v.name}`)}));

document.addEventListener('click',e=>{
  const b=e.target.closest('button[data-a]');if(!b)return;
  const a=b.dataset.a,pid=b.dataset.p,mid=b.dataset.m,p=products[pid],m=machines[mid];
  if(a==='receive')form(`Receive ${p.name}`,[{id:'q',label:'How many arrived?',type:'number'}],'Add to storage',async v=>{
    const q=num(v.q);if(!q)return 'Enter a quantity above 0.';
    await saveP(pid,{...p,storage:num(p.storage)+q});await log(`Received ${q} × ${p.name} into storage`)});
  if(a==='editP')form(`Edit ${p.name}`,[{id:'name',label:'Product name',value:p.name},
    {id:'storage',label:'Quantity in storage (set exact count)',type:'number',value:num(p.storage)},
    {id:'cost',label:'Cost per unit (optional)',type:'number',step:'0.01',value:p.cost??''},
    {id:'low',label:'Warn when storage drops to (optional)',type:'number',value:p.low??''},
    {id:'del',label:'Delete this product?',options:[['no','Keep it'],['yes','Delete it and remove it from all machines']],value:'no'}],'Save',async v=>{
    if(v.del==='yes'){
      for(const [id,mm] of Object.entries(machines))if(mm.items?.[pid]!=null){const it={...mm.items};delete it[pid];await saveM(id,{...mm,items:it})}
      delete products[pid];render();await persist();await log(`Deleted product ${p.name}`);return}
    if(!v.name)return 'Give the product a name.';
    const st=num(v.storage);
    await saveP(pid,{...p,name:v.name,storage:st,cost:v.cost===''?null:Number(v.cost),low:v.low===''?null:num(v.low)});
    if(st!==num(p.storage))await log(`Adjusted storage count of ${v.name} from ${num(p.storage)} to ${st}`)});
  if(a==='load'){
    if(!Object.keys(products).length){form('No products yet',[],'OK',()=>{});return}
    form(`Load ${m.name}`,[{id:'p',label:'Product',options:prodOpts()},{id:'q',label:'How many to put in?',type:'number'}],'Load',async v=>{
      const pp=products[v.p],q=num(v.q);if(!q)return 'Enter a quantity above 0.';
      if(q>num(pp.storage))return `Only ${num(pp.storage)} ${pp.name} in storage. Receive more first.`;
      await saveP(v.p,{...pp,storage:num(pp.storage)-q});
      await saveM(mid,{...m,items:{...m.items,[v.p]:num(m.items?.[v.p])+q}});
      await log(`Loaded ${q} × ${pp.name} into ${m.name}`)})}
  if(a==='unload')form(`Pull ${p.name} from ${m.name}`,[{id:'q',label:`How many back to storage? (${num(m.items[pid])} inside)`,type:'number',value:num(m.items[pid])}],'Move to storage',async v=>{
    const q=num(v.q);if(!q)return 'Enter a quantity above 0.';if(q>num(m.items[pid]))return `There are only ${num(m.items[pid])} inside.`;
    await saveM(mid,{...m,items:{...m.items,[pid]:num(m.items[pid])-q}});await saveP(pid,{...p,storage:num(p.storage)+q});
    await log(`Pulled ${q} × ${p.name} from ${m.name} back to storage`)});
  if(a==='won')form(`${p.name} won from ${m.name}`,[{id:'q',label:`How many were won? (${num(m.items[pid])} inside)`,type:'number'}],'Record',async v=>{
    const q=num(v.q);if(!q)return 'Enter a quantity above 0.';if(q>num(m.items[pid]))return `There are only ${num(m.items[pid])} inside.`;
    await saveM(mid,{...m,items:{...m.items,[pid]:num(m.items[pid])-q}});await log(`${q} × ${p.name} won from ${m.name}`)});
  if(a==='count'){
    const ids=Object.keys(m.items||{}).filter(id=>products[id]&&num(m.items[id])>0);
    if(!ids.length){form('Nothing to count',[],'OK',()=>{});return}
    form(`Count ${m.name}`,ids.map(id=>({id:'c'+id,label:`${products[id].name} (system says ${num(m.items[id])})`,type:'number',value:num(m.items[id])})),'Save count',async v=>{
      const items={...m.items},notes=[];
      for(const id of ids){const c=num(v['c'+id]),was=num(m.items[id]);if(c>was)return `${products[id].name}: count is higher than what was loaded. Use Load prizes for extra stock.`;
        if(c!==was){items[id]=c;notes.push(`${was-c} × ${products[id].name}`)}}
      await saveM(mid,{...m,items});await log(notes.length?`Counted ${m.name}: ${notes.join(', ')} won since last count`:`Counted ${m.name}: no change`)})}
  if(a==='editM')form(`Edit ${m.name}`,[{id:'name',label:'Machine name',value:m.name},{id:'location',label:'Location',value:m.location||''},
    {id:'del',label:'Delete this machine?',options:[['no','Keep it'],['yes','Delete it and return its prizes to storage']],value:'no'}],'Save',async v=>{
    if(v.del==='yes'){
      for(const [id,q] of Object.entries(m.items||{}))if(products[id]&&num(q)>0)await saveP(id,{...products[id],storage:num(products[id].storage)+num(q)});
      delete machines[mid];render();await persist();await log(`Deleted machine ${m.name}; its prizes went back to storage`);return}
    if(!v.name)return 'Give the machine a name.';
    await saveM(mid,{...m,name:v.name,location:v.location})});
});

render();

// ---------- data ----------
const note=t=>{$('note').classList.toggle('hide',!t);$('noteText').textContent=t||''};
async function loadAll(){
  try{const d=JSON.parse(await window.store.load()||'{}');products=d.products||{};machines=d.machines||{};logRows=d.log||[];render();note('')}
  catch(e){note('Could not read your inventory file: '+(e?.message||e))}
}
window.store.onReload(loadAll);
loadAll();
}
