// 內校紙本報告: records filled from templates, printed in the layout of the paper 內校記錄表.
const PAPER_COMPANY='惠特科技股份有限公司',PAPER_FORM_NO='QM-26-01';
const PAPER_FORMATS=[['0','整數'],['0.0','小數點後一位'],['0.00','小數點後兩位'],['0.000','小數點後三位'],['0.0%','百分比']],PAPER_DEFAULT_FORMAT='0.0';
let paperView={mode:'list',id:''},paperDraft=null,paperDirty=false,paperSearch='';

function paperUid(){return Date.now().toString(36)+Math.random().toString(36).slice(2,7)}
function paperReports(){const list=db.internalPaperReports||(db.internalPaperReports=[]);list.forEach(r=>(r.sections||[]).forEach(paperEnsureGrid));return list}
function paperSeedTemplates(){
 return [{id:'tpl-spectrum',name:'光譜儀',basis:'QM-OP-27',sections:[
  {title:'1.雷射二極體監控:',columns:[{label:'類別／項次'},{label:'波長(nm)'},{label:'第一次量測值(nm)'},{label:'本次測試值(nm)'},{label:'波長偏移率(%)',formula:'(D-C)/C',format:'0.000%'},{label:'dBm'}],
   rows:[['E-21-001','1310','1309.2','','',''],['E-21-002','1550','1549.44','','',''],['E-21-003','1270','1268.12','','','']]},
  {title:'2.光譜儀',columns:[{label:'波長(nm)'},{label:'第一次量測值(nm)'},{label:'本次測試值(nm)'},{label:'誤差值(nm)',formula:'C-B',format:'0.000'},{label:'dBm'},{label:'判定'}],
   rows:[['1310','1309.48','','','','PASS'],['1550','1549.68','','','','PASS'],['1270','1268.36','','','','PASS']]}
 ]}];
}
function paperTemplates(){const list=db.settings.internalPaperTemplates||(db.settings.internalPaperTemplates=paperSeedTemplates());list.forEach(t=>(t.sections||[]).forEach(paperEnsureGrid));return list}
function paperCanEdit(){return !window.Cloud||Cloud.canWrite('internalPaper')}
const paperClone=value=>JSON.parse(JSON.stringify(value));

function paperFormat(v,format){
 if(v===''||v==null)return '';
 return paperFormatRaw(v,format).replace(/^-(?=0(?:\.0*)?%?$)/,'');
}
function paperFormatRaw(v,format){
 const f=String(format||''),m=/^0(?:\.(0+))?(%?)$/.exec(f);
 if(!m)return String(Math.round(v*1e6)/1e6);
 const digits=(m[1]||'').length;if(!m[2])return v.toFixed(digits);
 // Percent: one decimal when the whole part is non-zero (13.7%); otherwise down to the first non-zero digit (0.0009%).
 const pct=v*100,abs=Math.abs(pct);
 if(abs>=1||abs===0)return pct.toFixed(1)+'%';
 return pct.toFixed(Math.min(12,-Math.floor(Math.log10(abs)))).replace(/(\.\d*?[1-9])0+$/,'$1')+'%';
}
const PAPER_JUDGE_OPS=['>','<','=','<=','>='];
const PAPER_OP_SIGN={'<=':'≤','>=':'≥'};
// An old judge column's conditions for one row: the column's plus the row's own (kept in its cell).
function paperRowJudge(col,row,ci){return [...(Array.isArray(col.judge)?col.judge:col.judge?[col.judge]:[]),...(Array.isArray(row[ci])?row[ci]:[])]}
// Tables saved before the grid editor: columns over rows, with merged headings groups [{from,to,label}] over neighbouring
// columns. Only paperSectionToGrid (paper-grid.js) still reads them.
function paperGroups(section){
 const n=section.columns.length,taken=new Set();
 return (section.groups||[]).filter(g=>Number.isInteger(g.from)&&Number.isInteger(g.to)&&g.from>=0&&g.to<n&&g.from<=g.to)
  .sort((x,y)=>x.from-y.from).filter(g=>{for(let i=g.from;i<=g.to;i++)if(taken.has(i))return false;for(let i=g.from;i<=g.to;i++)taken.add(i);return true});
}
function paperHeader(section,edit=false){
 const groups=paperGroups(section);
 if(!groups.length)return [section.columns.map((c,ci)=>({ci,colspan:1,rowspan:1}))];
 const top=[],bottom=[];
 for(let ci=0;ci<section.columns.length;ci++){
  const g=groups.find(g=>g.from===ci);
  if(!g){top.push({ci,colspan:1,rowspan:2});continue}
  const gi=section.groups.indexOf(g),subs=section.columns.slice(g.from,g.to+1),bare=!edit&&subs.every(c=>!String(c.label||'').trim());
  top.push({gi,label:g.label,colspan:g.to-g.from+1,rowspan:bare?2:1});
  if(!bare)for(let cj=g.from;cj<=g.to;cj++)bottom.push({ci:cj,colspan:1,rowspan:1});
  ci=g.to;
 }
 return [top,bottom];
}
function paperRegistryRow(id){
 const key=String(id||'').trim().toLocaleLowerCase();if(!key)return null;
 return db.rows.filter(r=>String(r.id).trim().toLocaleLowerCase()===key).sort((a,b)=>String(b.month).localeCompare(String(a.month)))[0]||null;
}
function paperStandardFromRegistry(id){
 const r=paperRegistryRow(id);if(!r)return {id,name:'',brandModel:'',due:''};
 const brand=equipmentValue(r,extraColumnKey('廠牌')),model=equipmentValue(r,extraColumnKey('型號'));
 return {id:r.id,name:r.name||'',brandModel:[brand,model].filter(Boolean).join('/'),due:r.due||''};
}
function paperNextNumber(date){
 const prefix='CAL-'+date.slice(0,4)+date.slice(5,7);
 const max=paperReports().filter(r=>String(r.no).startsWith(prefix)).map(r=>parseInt(String(r.no).slice(prefix.length),10)||0).reduce((a,b)=>Math.max(a,b),0);
 return prefix+String(max+1).padStart(4,'0');
}
function paperFillerDefault(){try{return localStorage.getItem('internalPaperFiller')||''}catch{return ''}}

// ---------- page ----------
function renderInternalPaperReport(){
 if(paperView.mode==='edit'||paperView.mode==='template')return renderPaperEditor();
 if(paperView.mode==='templates')return renderPaperTemplates();
 if(paperView.mode==='view')return renderPaperView();
 renderPaperList();
}
function paperGo(mode,id=''){
 if(paperDirty&&!confirm('尚未儲存的內容會遺失，確定離開？'))return;
 paperDirty=false;paperDraft=null;paperView={mode,id};render();
}
function renderPaperList(){
 const needle=paperSearch.trim().toLocaleLowerCase();
 const list=paperReports().filter(r=>!needle||[r.no,r.equipmentId,r.name,r.filler,r.templateName].some(x=>String(x||'').toLocaleLowerCase().includes(needle)))
  .sort((a,b)=>String(b.no).localeCompare(String(a.no)));
 const edit=paperCanEdit();
 $('content').innerHTML=`<div class="internal-paper-workspace"><div class="toolbar"><input class="search" aria-label="搜尋內校紙本報告" placeholder="搜尋" value="${esc(paperSearch)}" oninput="paperSearch=this.value;renderPaperListRows()">${edit?`<span class="toolbar-actions"><button type="button" onclick="paperGo('templates')">報告模板</button><button class="primary" onclick="newPaperReport()">＋ 新增報告</button></span>`:''}</div>
 <div class="tablewrap"><table class="paper-list-table"><thead><tr><th>報告編號</th><th>設備編號／機台號</th><th>名稱</th><th>校驗日期</th><th>模板</th><th>填表人</th></tr></thead><tbody id="paperListBody">${paperListRows(list)}</tbody></table></div></div>`;
}
function paperListRows(list){
 return list.map(r=>`<tr class="paper-list-row" tabindex="0" onclick="paperGo('view','${esc(r.id)}')" onkeydown="if(event.key==='Enter')paperGo('view','${esc(r.id)}')"><td>${esc(r.no)}</td><td>${esc(r.equipmentId)}</td><td>${esc(r.name)}</td><td>${esc(r.date)}</td><td>${esc(r.templateName||'—')}</td><td>${esc(r.filler)}</td></tr>`).join('')
  ||'<tr><td colspan="6" class="paper-empty">尚無內校紙本報告</td></tr>';
}
function renderPaperListRows(){
 const needle=paperSearch.trim().toLocaleLowerCase();
 $('paperListBody').innerHTML=paperListRows(paperReports().filter(r=>!needle||[r.no,r.equipmentId,r.name,r.filler,r.templateName].some(x=>String(x||'').toLocaleLowerCase().includes(needle))).sort((a,b)=>String(b.no).localeCompare(String(a.no))));
}
function newPaperReport(){
 const tpls=paperTemplates();
 const hasDevices=id=>{const t=tpls.find(t=>t.id===id);return !!t&&(t.sections||[]).some(s=>s.grid&&paperGridDevices(s.grid).length)};
 modal('新增內校紙本報告',`<label class="field">報告模板<select id="paperTemplatePick" onchange="paperDevicePick(this.value)"><option value="" selected>空白</option>${tpls.map(t=>`<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}</select></label><label class="field" id="paperDeviceField" style="display:none">台數<select id="paperDeviceCount">${Array.from({length:PAPER_MAX_DEVICES},(_,i)=>`<option value="${i+1}">${i+1}</option>`).join('')}</select></label>`,()=>{
  const t=tpls.find(t=>t.id===$('paperTemplatePick').value),count=Math.min(PAPER_MAX_DEVICES,Math.max(1,parseInt($('paperDeviceCount').value,10)||1));closeModal();
  paperDraft={id:'',no:'',templateId:t?.id||'',templateName:t?.name||'',equipmentId:'',name:'',brandModel:'',serial:'',date:today(),basis:t?.basis||'',
   standards:[],temperature:'',humidity:'',filler:paperFillerDefault(),
   sections:paperClone(t?.sections||[{title:'',grid:paperBlankReportGrid()}])};
  paperDraft.sections.forEach(s=>{if(s.grid)paperGridSetDevices(s.grid,count)});
  paperDirty=false;paperView={mode:'edit',id:''};render();
 },'開始填寫');
 window.paperDevicePick=id=>{$('paperDeviceField').style.display=hasDevices(id)?'':'none'};
}
function editPaperReport(id){const r=paperReports().find(r=>r.id===id);if(!r)return;paperDraft=paperClone(r);paperDirty=false;paperView={mode:'edit',id};render()}

// ---------- editor (report and template share it) ----------
function renderPaperEditor(){
 const tpl=paperView.mode==='template',d=paperDraft;if(!d)return paperGo(tpl?'templates':'list');
 const field=(key,label,type='text',extra='')=>`<label class="field">${label}<input type="${type}" value="${esc(d[key]??'')}" oninput="paperSet('${key}',this.value)" ${extra}></label>`;
 $('content').innerHTML=`<div class="internal-paper-workspace paper-editor"><div class="toolbar"><button onclick="paperGo('${tpl?'templates':d.id?'view':'list'}','${tpl?'':esc(d.id)}')">‹ 返回</button><strong class="paper-editor-no">${tpl?'':esc(d.no||'報告編號：儲存後自動產生')}</strong><span class="toolbar-actions">${tpl&&d.id?'<button class="danger" onclick="deletePaperTemplate()">刪除模板</button>':''}<button class="primary" onclick="${tpl?'savePaperTemplate()':'savePaperReport()'}">儲存</button></span></div>
 <section class="panel paper-card"><h3>${tpl?'模板資料':'基本資料'}</h3><div class="formgrid paper-basic">${tpl?field('name','模板名稱')+field('basis','預設校驗依據'):
  field('equipmentId','設備編號／機台號')+field('name','名稱')+field('brandModel','廠牌／型號')+field('serial','序號')+field('date','校驗日期','date')+field('basis','校驗依據')+field('filler','填表人')}</div></section>
 ${tpl?'':` <section class="panel paper-card"><h3>校驗使用標準件</h3>
  <div class="tablewrap"><table class="paper-grid"><thead><tr><th class="paper-no">No.</th><th>編號</th>${tpl?'':'<th>名稱</th><th>廠牌／型號</th><th>有效日期</th>'}<th class="paper-tools"></th></tr></thead><tbody>${(tpl?d.standards.map(id=>({id})):d.standards).map((s,i)=>`<tr><td class="paper-no">${i+1}</td><td><button type="button" class="paper-pick ${s.id?'':'is-empty'}" aria-haspopup="listbox" aria-label="標準件 ${i+1} 編號" onclick="paperPickOpen(${i},this)"><span>${esc(s.id)||'選擇編號'}</span><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button></td>${tpl?'':paperRegistryRow(s.id)?`<td><input class="paper-calc-box paper-locked" readonly tabindex="-1" aria-label="標準件 ${i+1} 名稱" value="${esc(s.name)}"></td><td><input class="paper-calc-box paper-locked" readonly tabindex="-1" aria-label="標準件 ${i+1} 廠牌型號" value="${esc(s.brandModel)}"></td><td><input class="paper-calc-box paper-locked" readonly tabindex="-1" aria-label="標準件 ${i+1} 有效日期" value="${esc(String(s.due||'').replace(/-/g,'/'))}"></td>`
  :`<td><input aria-label="標準件 ${i+1} 名稱" value="${esc(s.name)}" oninput="paperStandard(${i},'name',this.value)"></td><td><input aria-label="標準件 ${i+1} 廠牌型號" value="${esc(s.brandModel)}" oninput="paperStandard(${i},'brandModel',this.value)"></td><td><input type="date" aria-label="標準件 ${i+1} 有效日期" value="${esc(s.due)}" oninput="paperStandard(${i},'due',this.value)"></td>`}<td class="paper-tools"><button class="paper-icon-button" aria-label="刪除標準件 ${i+1}" onclick="paperRemoveStandard(${i})"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg></button></td></tr>`).join('')}</tbody></table></div>
  <button class="paper-add" onclick="paperAddStandard()">＋ 新增標準件</button></section>`}
 ${paperAcceptCard(d,tpl)}
 <section class="panel paper-card"><h3>校驗紀錄</h3>${tpl?'':`<div class="formgrid paper-env">${field('temperature','溫度（°C）')}${field('humidity','濕度（%）')}</div>`}
  ${d.sections.map((s,si)=>paperGridSection(s,si,tpl)).join('')}
  ${tpl?'<button class="paper-add" onclick="paperAddSection()">＋ 新增表格</button>':''}</section></div>`;
}
let paperJudgeEdit={options:[],rows:[],list:[]};
const PAPER_TRASH='<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg>';
function paperJudgeRender(){
 const {options,list}=paperJudgeEdit;
 $('paperJudgeList').innerHTML=list.map((j,i)=>`<div class="paper-judge-item" data-index="${i}">
  <label class="field">判定欄位<select data-k="col"><option value="">請選擇</option>${options.map(([v,l])=>`<option value="${v}" ${j.col===v?'selected':''}>${esc(l)}</option>`).join('')}</select></label>
  ${paperJudgeEdit.rows.length?`<label class="field">套用列<select data-k="row"><option value="all">全部</option>${paperJudgeEdit.rows.map(([v,l])=>`<option value="${v}" ${j.row===v?'selected':''}>${esc(l)}</option>`).join('')}</select></label>`:''}
  <label class="field">條件<select data-k="op" onchange="paperJudgeRead();paperJudgeRender()"><option value="range" ${j.op==='range'?'selected':''}>範圍</option>${PAPER_JUDGE_OPS.map(op=>`<option value="${op}" ${j.op===op?'selected':''}>${PAPER_OP_SIGN[op]||op}</option>`).join('')}</select></label>
  ${j.op==='range'?`<label class="field">最小值<input data-k="min" inputmode="decimal" placeholder="不限" value="${esc(j.min??'')}"></label><label class="field">最大值<input data-k="max" inputmode="decimal" placeholder="不限" value="${esc(j.max??'')}"></label>`
   :`<label class="field paper-judge-single">數值<input data-k="value" inputmode="decimal" value="${esc(j.value??'')}"></label>`}
  <label class="field paper-judge-unit">單位<input data-k="unit" value="${esc(j.unit??'')}"></label>
  <button type="button" class="paper-icon-button" aria-label="刪除第 ${i+1} 個條件" onclick="paperJudgeRemove(${i})">${PAPER_TRASH}</button>
  <label class="field paper-judge-note">說明<input data-k="note"  value="${esc(j.note??'')}"></label></div>`).join('');
}
function paperJudgeRead(){
 paperJudgeEdit.list=[...document.querySelectorAll('#paperJudgeList .paper-judge-item')].map(item=>{
  const get=k=>item.querySelector(`[data-k="${k}"]`)?.value.trim()??'',op=get('op');
  const base={col:get('col'),row:get('row')||'all',op,note:get('note'),unit:get('unit')};return op==='range'?{...base,min:get('min'),max:get('max')}:{...base,value:get('value')};
 });
 return paperJudgeEdit.list;
}
function paperJudgeError(list){
 for(const [n,j] of list.entries()){
  const no=list.length>1?`第 ${n+1} 個條件：`:'';
  if(!j.col)return no+'請選擇判定欄位';
  if(j.op==='range'){const min=parseFloat(j.min),max=parseFloat(j.max);
   if(!Number.isFinite(min)&&!Number.isFinite(max))return no+'請填寫最小值或最大值';
   if((j.min&&!Number.isFinite(min))||(j.max&&!Number.isFinite(max)))return no+'最小值、最大值請填數字';
   if(Number.isFinite(min)&&Number.isFinite(max)&&min>max)return no+'最小值不可大於最大值';
  }else if(!Number.isFinite(parseFloat(j.value)))return no+'請填寫數值';
 }
 return '';
}
function paperBlankReportGrid(){const g=paperNewGrid(2,4);['項目','標準值','量測值','判定'].forEach((v,c)=>g.cells[0][c].v=v);return g}
function paperJudgeAdd(){paperJudgeRead();paperJudgeEdit.list.push({col:'',row:'all',op:'range',min:'',max:''});paperJudgeRender()}
function paperJudgeRemove(i){paperJudgeRead();paperJudgeEdit.list.splice(i,1);paperJudgeRender()}
function paperFormatChoice(format){const f=String(format||'');return PAPER_FORMATS.some(([k])=>k===f)?f:f.endsWith('%')?'0.0%':PAPER_DEFAULT_FORMAT}
function paperTouch(){paperDirty=true}
function paperSet(key,value){paperDraft[key]=value;paperTouch()}
function paperStandard(i,key,value){paperDraft.standards[i][key]=value;paperTouch()}
function paperStandardId(i,value){
 if(paperView.mode==='template')paperDraft.standards[i]=value.trim();
 else{const found=paperStandardFromRegistry(value.trim());paperDraft.standards[i]=paperRegistryRow(value)?found:{...paperDraft.standards[i],id:value.trim()}}
 paperTouch();renderPaperEditor();
}
// Shared picker panel: a search box on top, eight rows visible, the rest scroll.
// items: [{value,title,sub,search}]; free: Enter on unmatched text uses the text itself.
function pickPanelOpen(button,{items,placeholder,label,free=false,onPick}){
 paperPickClose();
 const host=button.closest('dialog')||document.body;
 const box=document.createElement('div');box.className='paper-pick-panel';box.id='paperPickPanel';
 box.innerHTML=`<input class="paper-pick-search" placeholder="${esc(placeholder)}" aria-label="${esc(label)}"><div class="paper-pick-list" role="listbox"></div>`;
 host.appendChild(box);
 const r=button.uiRect(),below=uiViewH()-r.bottom>380;
 Object.assign(box.style,{left:r.left+'px',width:Math.max(r.width,280)+'px',...(below?{top:r.bottom+4+'px'}:{bottom:uiViewH()-r.top+4+'px'})});
 // Inside a transformed dialog "fixed" is relative to the dialog, so correct by where the box actually landed.
 box.style.animation='none';const got=box.uiRect(),want=below?r.bottom+4:r.top-4-got.height;
 if(Math.abs(got.left-r.left)>1||Math.abs(got.top-want)>1){box.style.left=parseFloat(box.style.left)+r.left-got.left+'px';if(below)box.style.top=parseFloat(box.style.top)+want-got.top+'px';else box.style.bottom=parseFloat(box.style.bottom)-(want-got.top)+'px'}
 box.style.animation='';
 const search=box.querySelector('input'),list=box.querySelector('.paper-pick-list'),norm=v=>String(v??'').normalize('NFKC').toLocaleLowerCase();
 let hits=[];
 const draw=()=>{const terms=norm(search.value).trim().split(/\s+/).filter(Boolean);hits=items.filter(it=>terms.every(t=>norm(it.search??(it.title+' '+it.sub)).includes(t)));
  list.innerHTML=hits.map((it,n)=>`<button type="button" role="option" data-n="${n}"><b>${esc(it.title)}</b><span>${esc(it.sub||'')}</span></button>`).join('')||`<p class="paper-pick-empty">${free&&search.value.trim()?'按 Enter 使用「'+esc(search.value.trim())+'」':'找不到符合條件的資料'}</p>`};
 const pick=value=>{paperPickClose();onPick(value)};
 list.onclick=e=>{const b=e.target.closest('[data-n]');if(b)pick(hits[b.dataset.n].value)};
 search.oninput=draw;
 search.onkeydown=e=>{if(e.isComposing)return;if(e.key==='Escape'){e.preventDefault();e.stopPropagation();paperPickClose();button.focus()}
  if(e.key==='Enter'){e.preventDefault();const q=search.value.trim(),exact=items.find(it=>norm(it.title)===norm(q));if(exact)pick(exact.value);else if(hits.length===1)pick(hits[0].value);else if(free&&q)pick(q)}};
 draw();search.focus();
 setTimeout(()=>{document.addEventListener('mousedown',paperPickOutside);addEventListener('scroll',paperPickScroll,{capture:true})});
}
function paperPickScroll(e){if(!e.target.closest?.('#paperPickPanel'))paperPickClose()}
function paperPickOpen(i,button){
 const ids=[...new Set(db.rows.map(r=>String(r.id||'').trim()).filter(Boolean))].sort();
 pickPanelOpen(button,{items:ids.map(id=>({value:id,title:id,sub:paperRegistryRow(id)?.name||''})),placeholder:'搜尋編號或名稱',label:'搜尋標準件',free:true,onPick:id=>paperStandardId(i,id)});
}
function paperPickOutside(e){if(!e.target.closest('#paperPickPanel'))paperPickClose()}
function paperPickClose(){document.getElementById('paperPickPanel')?.remove();document.removeEventListener('mousedown',paperPickOutside);removeEventListener('scroll',paperPickScroll,{capture:true})}
function paperAddStandard(){paperDraft.standards.push(paperView.mode==='template'?'':{id:'',name:'',brandModel:'',due:''});paperTouch();renderPaperEditor()}
function paperRemoveStandard(i){paperDraft.standards.splice(i,1);paperTouch();renderPaperEditor()}
function paperSection(si,key,value){paperDraft.sections[si][key]=value;paperTouch()}
function paperAddSection(){paperDraft.sections.push({title:'',grid:null});paperTouch();renderPaperEditor()}
function paperRemoveSection(si){if(!confirm('刪除這個表格？'))return;paperDraft.sections.splice(si,1);paperTouch();renderPaperEditor()}
function savePaperReport(){
 if(!paperCanEdit())return toast('此帳號僅供檢視');
 const d=paperDraft;['equipmentId','name','brandModel','serial','basis','filler','temperature','humidity'].forEach(k=>d[k]=String(d[k]||'').trim());
 if(!d.equipmentId)return toast('請填寫設備編號／機台號');
 if(!/^\d{4}-\d{2}-\d{2}$/.test(d.date||''))return toast('請填寫校驗日期');
 d.standards=d.standards.filter(s=>s.id||s.name);
 const list=paperReports(),now=new Date().toISOString();
 if(!d.id){d.id=paperUid();d.no=paperNextNumber(d.date);d.createdAt=now;list.push(d)}
 else{const i=list.findIndex(r=>r.id===d.id);d.updatedAt=now;if(i>=0)list[i]=d;else list.push(d)}
 try{localStorage.setItem('internalPaperFiller',d.filler)}catch{}
 paperDirty=false;paperDraft=null;paperView={mode:'view',id:d.id};save();toast('已儲存 '+d.no);
}

// ---------- view / print / PDF ----------
// The sheet is drawn once into a fixed A4 image (HTML rendered through an SVG foreignObject), so the
// preview, the print-out, the PNG and the PDF are the same picture and cannot reflow.
const PAPER_PAGE_W=794,PAPER_PAGE_H=1123,PAPER_SCALE=2;
let paperLogoData=null,paperImageCache={key:'',url:'',canvas:null};
function paperLogo(){
 return paperLogoData||(paperLogoData=fetch('fittech-logo.png').then(r=>r.blob()).then(b=>new Promise(res=>{const f=new FileReader();f.onload=()=>res(f.result);f.readAsDataURL(b)})).catch(()=>''));
}
function renderPaperView(){
 const r=paperReports().find(r=>r.id===paperView.id);if(!r)return paperGo('list');
 const edit=paperCanEdit(),id=esc(r.id);
 $('content').innerHTML=`<div class="internal-paper-workspace"><div class="toolbar"><button onclick="paperGo('list')">‹ 返回列表</button><span class="toolbar-actions">${edit?`<button class="danger" onclick="deletePaperReport('${id}')">刪除</button><button onclick="editPaperReport('${id}')">編輯</button>`:''}<button class="primary" onclick="printPaperReport('${id}')">列印</button></span></div>
 <div class="paper-preview" id="paperPreview"><div class="paper-rendering"><div class="cloud-loading" role="status" aria-label="報告產生中"><span aria-hidden="true"></span></div></div></div></div>`;
 paperImage(r).then(({url})=>{const box=$('paperPreview');if(box&&paperView.id===r.id)box.innerHTML=`<img class="paper-image" src="${url}" alt="${esc(r.no)} 內校記錄表">`})
  .catch(()=>{const box=$('paperPreview');if(box)box.innerHTML='<p class="paper-rendering">報告圖片產生失敗，請改用 Chrome 或 Edge 開啟。</p>'});
}
function deletePaperReport(id){
 if(!paperCanEdit())return toast('此帳號僅供檢視');
 const r=paperReports().find(r=>r.id===id);if(!r||!confirm('刪除報告 '+r.no+'？'))return;
 db.internalPaperReports=paperReports().filter(x=>x.id!==id);paperView={mode:'list',id:''};save();
}
function paperDateText(date){return String(date||'').replace(/-/g,'/')}
function paperSheet(r,logo){
 const accept=r.sections.filter(s=>s.grid).map(s=>paperGridAccept(s.grid).join(' ; ')).filter(Boolean);
 const td=(v,cls='',span=1)=>`<td class="${cls}"${span>1?` colspan="${span}"`:''}>${esc(v??'')}</td>`;
 return `<div class="sheet"><div class="brand"><div class="company">${logo?`<img class="logo" src="${logo}" alt=""/>`:''}<span>${PAPER_COMPANY}</span></div><div class="title">內校記錄表</div></div>
 <div class="numbers"><span>報告編號：${esc(r.no)}</span><small>${PAPER_FORM_NO}</small></div>
 <table class="info"><colgroup><col style="width:13.5%"/><col style="width:34%"/><col style="width:17.5%"/><col style="width:35%"/></colgroup><tbody>
  <tr>${td('機台號','label')}${td(r.equipmentId)}${td('名　　稱','label')}${td(r.name,'small')}</tr>
  <tr>${td('廠牌/型號','label')}${td(r.brandModel)}${td('序　　號','label')}${td(r.serial,'small')}</tr>
  <tr>${td('校驗日期','label')}${td(paperDateText(r.date))}${td('校驗依據','label')}${td(r.basis,'small')}</tr>
  <tr><td colspan="4" class="head">校驗使用標準件</td></tr></tbody></table>
 <table class="standards"><colgroup><col style="width:13.5%"/><col style="width:17%"/><col style="width:17%"/><col style="width:30%"/><col style="width:22.5%"/></colgroup><tbody>
  <tr>${td('No.','label')}${td('編　　號','label')}${td('名稱','label')}${td('廠牌/型號','label')}${td('有效日期','label')}</tr>
  ${(r.standards.length?r.standards:[{}]).map((s,i)=>`<tr>${td(s.id?i+1:'')}${td(s.id)}${td(s.name,'small')}${td(s.brandModel,'small')}${td(paperDateText(s.due))}</tr>`).join('')}
  ${accept.length?`<tr><td colspan="5" class="head">允收標準</td></tr><tr><td colspan="5" class="accept">${accept.map(l=>`<div>${esc(l)}</div>`).join('')}</td></tr>`:''}
  <tr><td colspan="5" class="head">校驗記錄</td></tr></tbody></table>
 <div class="record">${r.temperature||r.humidity?`<div class="env"><span>溫度：${esc(r.temperature)}${r.temperature?'°C':''}</span><span>溼度：${esc(r.humidity)}${r.humidity?'%':''}</span></div>`:''}
  ${r.sections.map(s=>`<div class="record-title">${esc(s.title)}</div>${s.grid?paperGridSheet(s.grid):''}`).join('')}</div>
 <table class="sign"><colgroup><col style="width:13.5%"/><col style="width:34%"/><col style="width:17.5%"/><col style="width:35%"/></colgroup><tbody><tr>${td('核准','label')}${td('')}${td('填表人','label')}${td(r.filler,'big')}</tr></tbody></table></div>`;
}
const PAPER_SHEET_CSS=`*{box-sizing:border-box}
.page{width:${PAPER_PAGE_W}px;min-height:${PAPER_PAGE_H}px;display:flex;flex-direction:column;padding:44px 30px 40px;background:#fff;color:#000;font-family:"微軟正黑體","Microsoft JhengHei","Noto Sans CJK TC","PingFang TC",sans-serif;font-size:16px;line-height:1.3}
.brand{text-align:center}
.company{display:flex;align-items:center;justify-content:center;gap:10px}
.logo{height:40px}
.company,.title{font-family:"標楷體","DFKai-SB","BiauKai","Noto Serif CJK TC",serif;font-weight:700}
.company{font-size:19px;margin-bottom:4px}.title{font-size:22px}
.numbers{display:flex;justify-content:space-between;align-items:flex-end;font-size:18px;margin:8px 0 4px}.numbers small{font-size:11px}
table{width:100%;border-collapse:collapse;table-layout:fixed}
td{border:1.5px solid #000;padding:4px 5px;text-align:center;vertical-align:middle;overflow-wrap:anywhere;word-break:break-word}
table+table,.record+table{margin-top:-1.5px}
.info td{height:44px;font-size:18px}.info td.small{font-size:16px}
.standards td{height:30px;font-size:15px}.standards td.label{font-size:17px;height:36px}.standards td.small{font-size:14px}
td.head{text-align:left;font-size:17px;height:34px;padding-left:12px}
.sheet{flex:1;display:flex;flex-direction:column}.record{flex:1;border:1.5px solid #000;border-top:0;padding:4px 12px 16px}
.record-title{font-size:16px;margin:10px 0 4px}.env{display:flex;gap:32px;font-size:13px;margin:8px 0 0}
.data td{height:32px;font-size:15px}.data td.label{font-size:12px;height:30px;background:#EDEDED;-webkit-print-color-adjust:exact;print-color-adjust:exact}
td.accept{text-align:left;font-size:14px;line-height:1.5;padding:6px 12px}
.sign td{height:58px;font-size:16px}.sign td.big{font-size:18px}`;
// Lay the sheet out in a clean frame to measure it, then rasterise it.
async function paperImage(r){
 const key=JSON.stringify(r);
 if(paperImageCache.key===key)return paperImageCache;
 const logo=await paperLogo();
 const frame=document.createElement('iframe');frame.style.cssText='position:fixed;left:-10000px;top:0;width:'+PAPER_PAGE_W+'px;height:'+PAPER_PAGE_H+'px;border:0';
 document.body.append(frame);
 try{
  const doc=frame.contentDocument;doc.open();doc.write(`<!DOCTYPE html><html><head><style>body{margin:0}${PAPER_SHEET_CSS}</style></head><body><div class="page">${paperSheet(r,logo)}</div></body></html>`);doc.close();
  await new Promise(res=>setTimeout(res,30));
  if(doc.fonts?.ready)await doc.fonts.ready;
  const page=doc.querySelector('.page'),height=Math.max(PAPER_PAGE_H,Math.ceil(page.scrollHeight));
  const markup=new XMLSerializer().serializeToString(page);
  const svg=`<svg xmlns="http://www.w3.org/2000/svg" width="${PAPER_PAGE_W}" height="${height}"><foreignObject width="100%" height="100%"><div xmlns="http://www.w3.org/1999/xhtml"><style>${PAPER_SHEET_CSS.replace(/</g,'&lt;')}</style>${markup}</div></foreignObject></svg>`;
  const img=new Image();img.decoding='sync';
  await new Promise((res,rej)=>{img.onload=res;img.onerror=rej;img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg)});
  const canvas=document.createElement('canvas');canvas.width=PAPER_PAGE_W*PAPER_SCALE;canvas.height=height*PAPER_SCALE;
  const ctx=canvas.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.scale(PAPER_SCALE,PAPER_SCALE);ctx.drawImage(img,0,0);
  const blob=await new Promise((res,rej)=>canvas.toBlob(b=>b?res(b):rej(new Error('toBlob')),'image/png'));
  if(paperImageCache.url)URL.revokeObjectURL(paperImageCache.url);
  paperImageCache={key,url:URL.createObjectURL(blob),canvas,blob};
  return paperImageCache;
 }finally{frame.remove()}
}
function paperFileName(r,ext){return (r.no+'_'+(r.equipmentId||'')).replace(/[\\/:*?"<>|]+/g,'-')+'.'+ext}
function paperDownload(blob,name){const a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
async function downloadPaperImage(id){const r=paperReports().find(r=>r.id===id);if(!r)return;try{paperDownload((await paperImage(r)).blob,paperFileName(r,'png'))}catch{toast('圖片產生失敗')}}
// A4 PDF with one JPEG per page, written by hand so no library is needed.
async function paperPdfBlob(canvas){
 const pageW=595.28,pageH=841.89,slicePx=Math.round(canvas.width*pageH/pageW),pages=[];
 for(let y=0;y<canvas.height;y+=slicePx){
  const h=Math.min(slicePx,canvas.height-y),c=document.createElement('canvas');c.width=canvas.width;c.height=h;
  const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,h);ctx.drawImage(canvas,0,y,c.width,h,0,0,c.width,h);
  const jpeg=new Uint8Array(await (await new Promise(res=>c.toBlob(res,'image/jpeg',0.92))).arrayBuffer());
  pages.push({jpeg,w:c.width,h,ptH:h*pageW/canvas.width});
 }
 const enc=new TextEncoder(),parts=[],offsets=[];let size=0;
 const push=chunk=>{const bytes=typeof chunk==='string'?enc.encode(chunk):chunk;parts.push(bytes);size+=bytes.length};
 const obj=(n,body)=>{offsets[n]=size;push(`${n} 0 obj\n`);body();push('\nendobj\n')};
 push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'.replace(/[^\x00-\x7f]/g,'-'));
 const count=pages.length,kids=pages.map((p,i)=>`${3+i*3} 0 R`).join(' ');
 obj(1,()=>push('<</Type/Catalog/Pages 2 0 R>>'));
 obj(2,()=>push(`<</Type/Pages/Kids[${kids}]/Count ${count}>>`));
 pages.forEach((p,i)=>{
  const page=3+i*3,content=page+1,image=page+2,draw=`q ${pageW} 0 0 ${p.ptH.toFixed(2)} 0 ${(pageH-p.ptH).toFixed(2)} cm /Im0 Do Q`;
  obj(page,()=>push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 ${pageW} ${pageH}]/Resources<</XObject<</Im0 ${image} 0 R>>>>/Contents ${content} 0 R>>`));
  obj(content,()=>push(`<</Length ${draw.length}>>\nstream\n${draw}\nendstream`));
  obj(image,()=>{push(`<</Type/XObject/Subtype/Image/Width ${p.w}/Height ${p.h}/ColorSpace/DeviceRGB/BitsPerComponent 8/Filter/DCTDecode/Length ${p.jpeg.length}>>\nstream\n`);push(p.jpeg);push('\nendstream')});
 });
 const total=3+count*3,xref=size;
 push(`xref\n0 ${total}\n0000000000 65535 f \n`+Array.from({length:total-1},(_,i)=>String(offsets[i+1]).padStart(10,'0')+' 00000 n \n').join(''));
 push(`trailer\n<</Size ${total}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`);
 return new Blob(parts,{type:'application/pdf'});
}
async function downloadPaperPdf(id){const r=paperReports().find(r=>r.id===id);if(!r)return;try{paperDownload(await paperPdfBlob((await paperImage(r)).canvas),paperFileName(r,'pdf'))}catch{toast('PDF 產生失敗')}}
async function printPaperReport(id){
 const r=paperReports().find(r=>r.id===id);if(!r)return;
 let url;try{url=(await paperImage(r)).url}catch{return toast('報告圖片產生失敗')}
 document.getElementById('paperPrintFrame')?.remove();
 const frame=document.createElement('iframe');frame.id='paperPrintFrame';frame.setAttribute('aria-hidden','true');
 frame.style.cssText='position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
 document.body.append(frame);
 const doc=frame.contentDocument;
 doc.open();doc.write(`<!DOCTYPE html><html><head><title>${esc(r.no)}</title><style>@page{size:A4;margin:0}html,body{margin:0}img{display:block;width:210mm}</style></head><body><img src="${url}"></body></html>`);doc.close();
 const img=doc.querySelector('img');const go=()=>{frame.contentWindow.focus();frame.contentWindow.print()};
 if(img.complete)setTimeout(go,50);else img.onload=()=>setTimeout(go,50);
}

// ---------- templates ----------
function renderPaperTemplates(){
 const tpls=paperTemplates(),used=id=>paperReports().filter(r=>r.templateId===id).length;
 $('content').innerHTML=`<div class="internal-paper-workspace"><div class="toolbar"><button onclick="paperGo('list')">‹ 返回</button><span class="toolbar-actions"><button class="primary" onclick="newPaperTemplate()">＋ 新增模板</button></span></div>
 <div class="tablewrap"><table class="paper-list-table"><thead><tr><th>模板名稱</th><th>校驗依據</th><th>表格數</th><th>已使用</th></tr></thead><tbody>${tpls.map(t=>`<tr class="paper-list-row" tabindex="0" onclick="editPaperTemplate('${esc(t.id)}')" onkeydown="if(event.key==='Enter')editPaperTemplate('${esc(t.id)}')"><td>${esc(t.name)}</td><td>${esc(t.basis)}</td><td>${t.sections.length}</td><td>${used(t.id)} 份</td></tr>`).join('')||'<tr><td colspan="4" class="paper-empty">尚無模板</td></tr>'}</tbody></table></div></div>`;
}
function newPaperTemplate(){paperDraft={id:'',name:'',basis:'',sections:[{title:'',grid:null}]};paperDirty=false;paperView={mode:'template',id:''};render()}
function editPaperTemplate(id){const t=paperTemplates().find(t=>t.id===id);if(!t)return;paperDraft=paperClone(t);paperDirty=false;paperView={mode:'template',id};render()}
function savePaperTemplate(){
 if(!paperCanEdit())return toast('此帳號僅供檢視');
 const d=paperDraft;d.name=String(d.name||'').trim();d.basis=String(d.basis||'').trim();
 if(!d.name)return toast('請填寫模板名稱');
 const tpls=paperTemplates();if(tpls.some(t=>t.id!==d.id&&t.name===d.name))return toast('已有同名模板');
 if(d.sections.some(s=>!s.grid))return toast('還有表格沒有建立，請按「建立表格」或刪除該表格');
 delete d.standards;
 if(!d.id){d.id='tpl-'+paperUid();tpls.push(d)}else{const i=tpls.findIndex(t=>t.id===d.id);tpls[i]=d}
 paperDirty=false;paperDraft=null;paperView={mode:'templates',id:''};save();toast('模板已儲存');
}
function deletePaperTemplate(){
 const d=paperDraft;if(!confirm('刪除模板「'+d.name+'」？已填寫的報告不受影響。'))return;
 db.settings.internalPaperTemplates=paperTemplates().filter(t=>t.id!==d.id);paperDirty=false;paperDraft=null;paperView={mode:'templates',id:''};save();
}
