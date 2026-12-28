// 內校紙本報告: records filled from templates, printed in the layout of the paper 內校記錄表.
const PAPER_COMPANY='惠特科技股份有限公司',PAPER_FORM_NO='QM-26-01';
const PAPER_FORMATS=[['','一般'],['0.000','小數三位'],['0.000%','百分比（小數三位）']];
let paperView={mode:'list',id:''},paperDraft=null,paperDirty=false,paperSearch='';

function paperUid(){return Date.now().toString(36)+Math.random().toString(36).slice(2,7)}
function paperReports(){return db.internalPaperReports||(db.internalPaperReports=[])}
function paperSeedTemplates(){
 return [{id:'tpl-spectrum',name:'光譜儀',basis:'QM-OP-27',standards:['L-11-005','E-21-001','E-21-002','E-21-003'],sections:[
  {title:'1.雷射二極體監控:',columns:[{label:'類別／項次'},{label:'波長(nm)'},{label:'第一次量測值(nm)'},{label:'本次測試值(nm)'},{label:'波長偏移率(%)',formula:'(D-C)/C',format:'0.000%'},{label:'dBm'}],
   rows:[['E-21-001','1310','1309.2','','',''],['E-21-002','1550','1549.44','','',''],['E-21-003','1270','1268.12','','','']]},
  {title:'2.光譜儀',columns:[{label:'波長(nm)'},{label:'第一次量測值(nm)'},{label:'本次測試值(nm)'},{label:'誤差值(nm)',formula:'C-B',format:'0.000'},{label:'dBm'},{label:'判定'}],
   rows:[['1310','1309.48','','','','PASS'],['1550','1549.68','','','','PASS'],['1270','1268.36','','','','PASS']]}
 ]}];
}
function paperTemplates(){return db.settings.internalPaperTemplates||(db.settings.internalPaperTemplates=paperSeedTemplates())}
function paperCanEdit(){return !window.Cloud||Cloud.canWrite('internalPaper')}
const paperClone=value=>JSON.parse(JSON.stringify(value));

// Formulas use column letters (A = first column of the table) with + - * / and brackets, e.g. (D-C)/C.
function paperCalc(formula,row){
 const src=String(formula||'').replace(/\s+/g,'');if(!src||!/^[A-Z0-9.+\-*/()]+$/.test(src))return '';
 let i=0,bad=false;
 const peek=()=>src[i],num=()=>{
  if(peek()==='('){i++;const v=expr();if(src[i++]!==')')bad=true;return v}
  if(peek()==='-'){i++;return -num()}
  if(/[A-Z]/.test(peek()||'')){const v=parseFloat(row[src.charCodeAt(i++)-65]);if(!Number.isFinite(v))bad=true;return v}
  const m=/^\d*\.?\d+/.exec(src.slice(i));if(!m){bad=true;i=src.length;return 0}i+=m[0].length;return Number(m[0]);
 };
 const term=()=>{let v=num();while(peek()==='*'||peek()==='/'){const op=src[i++],r=num();v=op==='*'?v*r:v/r}return v};
 const expr=()=>{let v=term();while(peek()==='+'||peek()==='-'){const op=src[i++],r=term();v=op==='+'?v+r:v-r}return v};
 const v=expr();return bad||i<src.length||!Number.isFinite(v)?'':v;
}
function paperFormat(v,format){
 if(v===''||v==null)return '';
 if(format==='0.000%')return (v*100).toFixed(3)+'%';
 if(format==='0.000')return v.toFixed(3);
 return String(Math.round(v*1e6)/1e6);
}
function paperCell(section,row,ci){const col=section.columns[ci];return col.formula?paperFormat(paperCalc(col.formula,row),col.format):String(row[ci]??'')}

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
 const v=paperView;
 if(v.mode==='edit'||v.mode==='template')return renderPaperEditor();
 if(v.mode==='view')return renderPaperView();
 if(v.mode==='templates')return renderPaperTemplates();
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
 $('content').innerHTML=`<div class="internal-paper-workspace"><div class="toolbar"><input class="search" aria-label="搜尋內校紙本報告" placeholder="搜尋報告編號、設備編號或名稱" value="${esc(paperSearch)}" oninput="paperSearch=this.value;renderPaperListRows()">${edit?`<span class="toolbar-actions"><button onclick="paperGo('templates')">模板管理</button><button class="primary" onclick="newPaperReport()">＋ 新增報告</button></span>`:''}</div>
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
 modal('新增內校紙本報告',`<label class="field">報告模板<select id="paperTemplatePick">${tpls.map(t=>`<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}<option value="">空白（不使用模板）</option></select></label>`,()=>{
  const t=tpls.find(t=>t.id===$('paperTemplatePick').value);closeModal();
  paperDraft={id:'',no:'',templateId:t?.id||'',templateName:t?.name||'',equipmentId:'',name:'',brandModel:'',serial:'',date:today(),basis:t?.basis||'',
   standards:(t?.standards||[]).map(paperStandardFromRegistry),temperature:'',humidity:'',filler:paperFillerDefault(),
   sections:paperClone(t?.sections||[{title:'',columns:[{label:'項目'},{label:'標準值'},{label:'量測值'},{label:'判定'}],rows:[['','','','']]}])};
  paperDirty=false;paperView={mode:'edit',id:''};render();
 },'開始填寫');
}
function editPaperReport(id){const r=paperReports().find(r=>r.id===id);if(!r)return;paperDraft=paperClone(r);paperDirty=false;paperView={mode:'edit',id};render()}

// ---------- editor (report and template share it) ----------
function renderPaperEditor(){
 const tpl=paperView.mode==='template',d=paperDraft;if(!d)return paperGo(tpl?'templates':'list');
 const field=(key,label,type='text',extra='')=>`<label class="field">${label}<input type="${type}" value="${esc(d[key]??'')}" oninput="paperSet('${key}',this.value)" ${extra}></label>`;
 const ids=[...new Set(db.rows.map(r=>r.id).filter(Boolean))].sort();
 $('content').innerHTML=`<div class="internal-paper-workspace paper-editor"><div class="toolbar"><button onclick="paperGo('${tpl?'templates':d.id?'view':'list'}','${tpl?'':esc(d.id)}')">‹ 返回</button><strong class="paper-editor-no">${tpl?'編輯模板':esc(d.no||'報告編號：儲存後自動產生')}</strong><span class="toolbar-actions">${tpl&&d.id?'<button class="danger" onclick="deletePaperTemplate()">刪除模板</button>':''}<button class="primary" onclick="${tpl?'savePaperTemplate()':'savePaperReport()'}">儲存</button></span></div>
 <section class="panel paper-card"><h3>${tpl?'模板資料':'基本資料'}</h3><div class="formgrid paper-basic">${tpl?field('name','模板名稱')+field('basis','預設校驗依據'):
  field('equipmentId','設備編號／機台號')+field('name','名稱')+field('brandModel','廠牌／型號')+field('serial','序號')+field('date','校驗日期','date')+field('basis','校驗依據')+field('filler','填表人')}</div></section>
 <section class="panel paper-card"><h3>校驗使用標準件</h3><datalist id="paperIds">${ids.map(id=>`<option value="${esc(id)}">`).join('')}</datalist>
  <div class="tablewrap"><table class="paper-grid"><thead><tr><th class="paper-no">No.</th><th>編號</th>${tpl?'':'<th>名稱</th><th>廠牌／型號</th><th>有效日期</th>'}<th class="paper-tools"></th></tr></thead><tbody>${(tpl?d.standards.map(id=>({id})):d.standards).map((s,i)=>`<tr><td class="paper-no">${i+1}</td><td><input list="paperIds" aria-label="標準件 ${i+1} 編號" value="${esc(s.id)}" onchange="paperStandardId(${i},this.value)"></td>${tpl?'':`<td><input aria-label="標準件 ${i+1} 名稱" value="${esc(s.name)}" oninput="paperStandard(${i},'name',this.value)"></td><td><input aria-label="標準件 ${i+1} 廠牌型號" value="${esc(s.brandModel)}" oninput="paperStandard(${i},'brandModel',this.value)"></td><td><input type="date" aria-label="標準件 ${i+1} 有效日期" value="${esc(s.due)}" oninput="paperStandard(${i},'due',this.value)"></td>`}<td class="paper-tools"><button class="paper-icon-button" aria-label="刪除標準件 ${i+1}" onclick="paperRemoveStandard(${i})">✕</button></td></tr>`).join('')}</tbody></table></div>
  <button class="paper-add" onclick="paperAddStandard()">＋ 新增標準件</button>${tpl?'<p class="paper-hint">名稱、廠牌／型號、有效日期會在填寫報告時從設備清冊帶入。</p>':''}</section>
 <section class="panel paper-card"><h3>校驗紀錄</h3>${tpl?'':`<div class="formgrid paper-env">${field('temperature','溫度（°C）')}${field('humidity','濕度（%）')}</div>`}
  ${d.sections.map((s,si)=>paperSectionEditor(s,si,tpl)).join('')}
  ${tpl?'<button class="paper-add" onclick="paperAddSection()">＋ 新增表格</button>':''}</section></div>`;
}
function paperSectionEditor(s,si,tpl){
 const letters=s.columns.map((c,ci)=>String.fromCharCode(65+ci));
 return `<div class="paper-section" data-section="${si}"><div class="paper-section-head">${tpl?`<input class="paper-section-title" aria-label="表格標題" placeholder="表格標題，例如 1.雷射二極體監控:" value="${esc(s.title)}" oninput="paperSection(${si},'title',this.value)"><button class="danger" onclick="paperRemoveSection(${si})">刪除表格</button>`:`<h4>${esc(s.title)||'　'}</h4>`}</div>
 <div class="tablewrap"><table class="paper-grid"><thead>${tpl?`<tr class="paper-col-meta">${s.columns.map((c,ci)=>`<th><span class="paper-letter">${letters[ci]}</span><select aria-label="${letters[ci]} 欄格式" onchange="paperColumn(${si},${ci},'format',this.value)">${PAPER_FORMATS.map(([k,l])=>`<option value="${k}" ${String(c.format||'')===k?'selected':''}>${l}</option>`).join('')}</select><input aria-label="${letters[ci]} 欄公式" placeholder="公式，如 (D-C)/C" value="${esc(c.formula||'')}" onchange="paperColumn(${si},${ci},'formula',this.value.toUpperCase());renderPaperEditor()"><button class="paper-icon-button" aria-label="刪除 ${letters[ci]} 欄" onclick="paperRemoveColumn(${si},${ci})">✕</button></th>`).join('')}<th class="paper-tools"><button class="paper-icon-button" aria-label="新增欄位" onclick="paperAddColumn(${si})">＋</button></th></tr>`:''}
  <tr>${s.columns.map((c,ci)=>tpl?`<th><input aria-label="${letters[ci]} 欄名稱" placeholder="欄位名稱" value="${esc(c.label)}" oninput="paperColumn(${si},${ci},'label',this.value)"></th>`:`<th>${esc(c.label)}</th>`).join('')}<th class="paper-tools"></th></tr></thead>
  <tbody>${s.rows.map((row,ri)=>`<tr>${s.columns.map((c,ci)=>c.formula?`<td class="paper-calc" data-calc="${si}-${ri}-${ci}">${esc(paperCell(s,row,ci))||'—'}</td>`:`<td><input aria-label="${esc(s.title)} 第 ${ri+1} 列 ${esc(c.label)}" value="${esc(row[ci]??'')}" oninput="paperRowCell(${si},${ri},${ci},this.value)"></td>`).join('')}<td class="paper-tools"><button class="paper-icon-button" aria-label="刪除第 ${ri+1} 列" onclick="paperRemoveRow(${si},${ri})">✕</button></td></tr>`).join('')}</tbody></table></div>
  <button class="paper-add" onclick="paperAddRow(${si})">＋ 新增一列</button></div>`;
}
function paperTouch(){paperDirty=true}
function paperSet(key,value){paperDraft[key]=value;paperTouch()}
function paperStandard(i,key,value){paperDraft.standards[i][key]=value;paperTouch()}
function paperStandardId(i,value){
 if(paperView.mode==='template')paperDraft.standards[i]=value.trim();
 else{const found=paperStandardFromRegistry(value.trim());paperDraft.standards[i]=paperRegistryRow(value)?found:{...paperDraft.standards[i],id:value.trim()}}
 paperTouch();renderPaperEditor();
}
function paperAddStandard(){paperDraft.standards.push(paperView.mode==='template'?'':{id:'',name:'',brandModel:'',due:''});paperTouch();renderPaperEditor()}
function paperRemoveStandard(i){paperDraft.standards.splice(i,1);paperTouch();renderPaperEditor()}
function paperSection(si,key,value){paperDraft.sections[si][key]=value;paperTouch()}
function paperColumn(si,ci,key,value){paperDraft.sections[si].columns[ci][key]=value;paperTouch()}
function paperRowCell(si,ri,ci,value){
 const s=paperDraft.sections[si];s.rows[ri][ci]=value;paperTouch();
 s.columns.forEach((c,cj)=>{if(c.formula){const el=document.querySelector(`[data-calc="${si}-${ri}-${cj}"]`);if(el)el.textContent=paperCell(s,s.rows[ri],cj)||'—'}});
}
function paperAddRow(si){const s=paperDraft.sections[si];s.rows.push(s.columns.map(()=>''));paperTouch();renderPaperEditor()}
function paperRemoveRow(si,ri){paperDraft.sections[si].rows.splice(ri,1);paperTouch();renderPaperEditor()}
function paperAddSection(){paperDraft.sections.push({title:'',columns:[{label:''},{label:''},{label:''}],rows:[['','','']]});paperTouch();renderPaperEditor()}
function paperRemoveSection(si){if(!confirm('刪除這個表格？'))return;paperDraft.sections.splice(si,1);paperTouch();renderPaperEditor()}
function paperAddColumn(si){const s=paperDraft.sections[si];if(s.columns.length>=10)return toast('每個表格最多 10 欄');s.columns.push({label:''});s.rows.forEach(r=>r.push(''));paperTouch();renderPaperEditor()}
function paperRemoveColumn(si,ci){const s=paperDraft.sections[si];if(s.columns.length<=1)return;s.columns.splice(ci,1);s.rows.forEach(r=>r.splice(ci,1));paperTouch();renderPaperEditor()}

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

// ---------- view / print ----------
function renderPaperView(){
 const r=paperReports().find(r=>r.id===paperView.id);if(!r)return paperGo('list');
 const edit=paperCanEdit();
 $('content').innerHTML=`<div class="internal-paper-workspace"><div class="toolbar"><button onclick="paperGo('list')">‹ 返回列表</button><span class="toolbar-actions">${edit?`<button class="danger" onclick="deletePaperReport('${esc(r.id)}')">刪除</button><button onclick="editPaperReport('${esc(r.id)}')">編輯</button>`:''}<button class="primary" onclick="printPaperReport('${esc(r.id)}')">列印</button></span></div>
 <style>${PAPER_SHEET_CSS}</style><div class="paper-preview">${paperSheet(r)}</div></div>`;
}
function deletePaperReport(id){
 if(!paperCanEdit())return toast('此帳號僅供檢視');
 const r=paperReports().find(r=>r.id===id);if(!r||!confirm('刪除報告 '+r.no+'？'))return;
 db.internalPaperReports=paperReports().filter(x=>x.id!==id);paperView={mode:'list',id:''};save();
}
function paperDateText(date){return String(date||'').replace(/-/g,'/')}
function paperSheet(r){
 const td=(v,cls='',span=1)=>`<td class="${cls}" ${span>1?`colspan="${span}"`:''}>${esc(v??'')}</td>`;
 return `<div class="paper-sheet"><div class="paper-company">${PAPER_COMPANY}</div><div class="paper-title">內校記錄表</div>
 <div class="paper-numbers"><span>報告編號：${esc(r.no)}</span><small>${PAPER_FORM_NO}</small></div>
 <table class="paper-table paper-info"><colgroup><col style="width:13.5%"><col style="width:34%"><col style="width:17.5%"><col style="width:35%"></colgroup>
  <tr>${td('機台號','paper-label')}${td(r.equipmentId)}${td('名　　稱','paper-label')}${td(r.name,'paper-small')}</tr>
  <tr>${td('廠牌/型號','paper-label')}${td(r.brandModel)}${td('序　　號','paper-label')}${td(r.serial,'paper-small')}</tr>
  <tr>${td('校驗日期','paper-label')}${td(paperDateText(r.date))}${td('校驗依據','paper-label')}${td(r.basis,'paper-small')}</tr></table>
 <table class="paper-table paper-standards"><colgroup><col style="width:13.5%"><col style="width:17%"><col style="width:17%"><col style="width:30%"><col style="width:22.5%"></colgroup>
  <tr><td colspan="5" class="paper-head">校驗使用標準件</td></tr>
  <tr>${td('No.','paper-label')}${td('編　　號','paper-label')}${td('名稱','paper-label')}${td('廠牌/型號','paper-label')}${td('有效日期','paper-label')}</tr>
  ${(r.standards.length?r.standards:[{}]).map((s,i)=>`<tr>${td(s.id?i+1:'')}${td(s.id)}${td(s.name)}${td(s.brandModel)}${td(paperDateText(s.due))}</tr>`).join('')}</table>
 <table class="paper-table paper-record-head"><tr><td class="paper-head">校驗記錄</td></tr></table>
 <div class="paper-record">${r.sections.map((s,si)=>`<div class="paper-record-title">${esc(s.title)}</div>${si===0&&(r.temperature||r.humidity)?`<div class="paper-env-line"><span>溫度：${esc(r.temperature)}${r.temperature?'°C':''}</span><span>溼度：${esc(r.humidity)}${r.humidity?'%':''}</span></div>`:''}
  <table class="paper-table paper-data"><tr>${s.columns.map(c=>td(c.label,'paper-label paper-small')).join('')}</tr>${s.rows.map(row=>`<tr>${s.columns.map((c,ci)=>td(paperCell(s,row,ci))).join('')}</tr>`).join('')}</table>`).join('')}
  ${!r.sections.length&&(r.temperature||r.humidity)?`<div class="paper-env-line"><span>溫度：${esc(r.temperature)}°C</span><span>溼度：${esc(r.humidity)}%</span></div>`:''}</div>
 <table class="paper-table paper-sign"><colgroup><col style="width:13.5%"><col style="width:34%"><col style="width:17.5%"><col style="width:35%"></colgroup><tr>${td('核准','paper-label')}${td('')}${td('填表人','paper-label')}${td(r.filler)}</tr></table></div>`;
}
const PAPER_SHEET_CSS=`.paper-sheet{font-family:"微軟正黑體","Microsoft JhengHei",sans-serif;color:#000;font-size:12pt;line-height:1.3}
.paper-company,.paper-title{font-family:"標楷體","DFKai-SB","BiauKai",serif;font-weight:700;text-align:center}
.paper-company{font-size:14pt;margin-bottom:4pt}.paper-title{font-size:16pt;margin-bottom:6pt}
.paper-numbers{display:flex;justify-content:space-between;align-items:flex-end;font-size:14pt;margin-bottom:4pt}.paper-numbers small{font-size:8pt}
.paper-table{width:100%;border-collapse:collapse;table-layout:fixed}.paper-table td{border:1px solid #000;padding:3pt 4pt;text-align:center;vertical-align:middle;overflow-wrap:anywhere}
.paper-table+.paper-table{border-top:0}.paper-table+.paper-table tr:first-child td{border-top:0}
.paper-info td{height:34pt;font-size:14pt}.paper-info td.paper-small{font-size:12pt}
.paper-standards td{height:20pt;font-size:12pt}.paper-standards .paper-label{font-size:14pt}
.paper-head{text-align:left!important;font-size:14pt;height:22pt}
.paper-record{border:1px solid #000;border-top:0;padding:6pt 8pt 12pt}
.paper-record-title{font-size:12pt;margin:6pt 0 3pt}.paper-env-line{display:flex;gap:24pt;font-size:10pt;margin:0 0 3pt}
.paper-data td{height:20pt;font-size:12pt}.paper-data td.paper-small{font-size:10pt}
.paper-sign{border-top:0}.paper-sign td{height:40pt;border-top:0}.paper-sign td:last-child{font-size:14pt}`;
function printPaperReport(id){
 const r=paperReports().find(r=>r.id===id);if(!r)return;
 document.getElementById('paperPrintFrame')?.remove();
 const frame=document.createElement('iframe');frame.id='paperPrintFrame';frame.setAttribute('aria-hidden','true');
 frame.style.cssText='position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden';
 document.body.append(frame);
 const doc=frame.contentDocument;
 doc.open();doc.write(`<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="utf-8"><title>${esc(r.no)}</title><style>@page{size:A4;margin:19mm 6mm 19mm 6mm}body{margin:0}${PAPER_SHEET_CSS}</style></head><body>${paperSheet(r)}</body></html>`);doc.close();
 setTimeout(()=>{frame.contentWindow.focus();frame.contentWindow.print()},100);
}

// ---------- templates ----------
function renderPaperTemplates(){
 const tpls=paperTemplates(),used=id=>paperReports().filter(r=>r.templateId===id).length;
 $('content').innerHTML=`<div class="internal-paper-workspace"><div class="toolbar"><button onclick="paperGo('list')">‹ 返回列表</button><span class="toolbar-actions"><button class="primary" onclick="newPaperTemplate()">＋ 新增模板</button></span></div>
 <div class="tablewrap"><table class="paper-list-table"><thead><tr><th>模板名稱</th><th>校驗依據</th><th>表格數</th><th>標準件數</th><th>已使用</th></tr></thead><tbody>${tpls.map(t=>`<tr class="paper-list-row" tabindex="0" onclick="editPaperTemplate('${esc(t.id)}')" onkeydown="if(event.key==='Enter')editPaperTemplate('${esc(t.id)}')"><td>${esc(t.name)}</td><td>${esc(t.basis)}</td><td>${t.sections.length}</td><td>${t.standards.length}</td><td>${used(t.id)} 份</td></tr>`).join('')||'<tr><td colspan="5" class="paper-empty">尚無模板</td></tr>'}</tbody></table></div></div>`;
}
function newPaperTemplate(){paperDraft={id:'',name:'',basis:'',standards:[],sections:[{title:'',columns:[{label:''},{label:''},{label:''}],rows:[['','','']]}]};paperDirty=false;paperView={mode:'template',id:''};render()}
function editPaperTemplate(id){const t=paperTemplates().find(t=>t.id===id);if(!t)return;paperDraft=paperClone(t);paperDirty=false;paperView={mode:'template',id};render()}
function savePaperTemplate(){
 if(!paperCanEdit())return toast('此帳號僅供檢視');
 const d=paperDraft;d.name=String(d.name||'').trim();d.basis=String(d.basis||'').trim();
 if(!d.name)return toast('請填寫模板名稱');
 const tpls=paperTemplates();if(tpls.some(t=>t.id!==d.id&&t.name===d.name))return toast('已有同名模板');
 const badFormula=d.sections.flatMap(s=>s.columns).find(c=>c.formula&&paperCalc(c.formula,Array.from({length:10},(_,i)=>String(i*7+3)))==='');
 if(badFormula)return toast('公式無法計算：'+badFormula.formula);
 d.standards=d.standards.map(s=>String(s).trim()).filter(Boolean);
 if(!d.id){d.id='tpl-'+paperUid();tpls.push(d)}else{const i=tpls.findIndex(t=>t.id===d.id);tpls[i]=d}
 paperDirty=false;paperDraft=null;paperView={mode:'templates',id:''};save();toast('模板已儲存');
}
function deletePaperTemplate(){
 const d=paperDraft;if(!confirm('刪除模板「'+d.name+'」？已填寫的報告不受影響。'))return;
 db.settings.internalPaperTemplates=paperTemplates().filter(t=>t.id!==d.id);paperDirty=false;paperDraft=null;paperView={mode:'templates',id:''};save();
}
