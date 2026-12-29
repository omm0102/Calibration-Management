// 內校紙本報告: records filled from templates, printed in the layout of the paper 內校記錄表.
const PAPER_COMPANY='惠特科技股份有限公司',PAPER_FORM_NO='QM-26-01';
const PAPER_FORMATS=[['0','整數'],['0.0','小數點後一位'],['0.00','小數點後兩位'],['0.000','小數點後三位'],['0.0%','百分比']],PAPER_DEFAULT_FORMAT='0.0';
let paperView={mode:'list',id:''},paperDraft=null,paperDirty=false,paperSearch='';

function paperUid(){return Date.now().toString(36)+Math.random().toString(36).slice(2,7)}
function paperReports(){return db.internalPaperReports||(db.internalPaperReports=[])}
function paperSeedTemplates(){
 return [{id:'tpl-spectrum',name:'光譜儀',basis:'QM-OP-27',sections:[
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
 const f=String(format||''),m=/^0(?:\.(0+))?(%?)$/.exec(f);
 if(!m)return String(Math.round(v*1e6)/1e6);
 const digits=(m[1]||'').length;if(!m[2])return v.toFixed(digits);
 // Percent: one decimal when the whole part is non-zero (13.7%); otherwise down to the first non-zero digit (0.0009%).
 const pct=v*100,abs=Math.abs(pct);
 if(abs>=1||abs===0)return pct.toFixed(1)+'%';
 return pct.toFixed(Math.min(12,-Math.floor(Math.log10(abs)))).replace(/(\.\d*?[1-9])0+$/,'$1')+'%';
}
const PAPER_JUDGE_OPS=['>','<','=','<=','>='];
// The value a cell stands for: a calculated column in the unit it is shown in (percent ×100), otherwise the typed number.
function paperValue(section,row,ci){
 const col=section.columns[ci];if(!col)return NaN;
 if(col.formula){const v=paperCalc(col.formula,row);return v===''?NaN:String(col.format||'').endsWith('%')?v*100:v}
 return parseFloat(row[ci]);
}
// Several conditions may be set; the cell passes only when every condition passes.
function paperJudge(section,row,judge){
 const results=(Array.isArray(judge)?judge:[judge]).map(one=>paperJudgeOne(section,row,one));
 return !results.length||results.includes('')?'':results.every(r=>r==='PASS')?'PASS':'FAIL';
}
function paperJudgeOne(section,row,judge){
 const ci=String(judge.col||'').charCodeAt(0)-65,v=paperValue(section,row,ci),t=parseFloat(judge.value);
 if(judge.op==='range'){
  const min=parseFloat(judge.min),max=parseFloat(judge.max),e=1e-9;
  if(!Number.isFinite(v)||(!Number.isFinite(min)&&!Number.isFinite(max)))return '';
  return (!Number.isFinite(min)||v>=min-e)&&(!Number.isFinite(max)||v<=max+e)?'PASS':'FAIL';
 }
 if(!Number.isFinite(v)||!Number.isFinite(t))return '';
 const e=1e-9,ok={'>':v>t+e,'<':v<t-e,'=':Math.abs(v-t)<=e,'<=':v<=t+e,'>=':v>=t-e}[judge.op];
 return ok===undefined?'':ok?'PASS':'FAIL';
}
function paperAuto(col){return !!(col.formula||col.judge)}
// A judge column's conditions for one row: the ones for every row (on the column) plus that row's own (kept in its cell).
function paperRowJudge(col,row,ci){return [...(Array.isArray(col.judge)?col.judge:col.judge?[col.judge]:[]),...(Array.isArray(row[ci])?row[ci]:[])]}
// Written-out conditions, e.g. "D 誤差值(nm) ±0.5、E dBm >= -10"; a range whose ends are equal and opposite is shortened to ±.
// letters=false leaves out the column letter (for the printed sheet).
function paperCondText(section,j,letters=true){
 const n=v=>String(v??'').trim(),ci=String(j.col||'').charCodeAt(0)-65,label=paperColName(section,ci);
 const name=(letters?`${j.col} ${label}`:label||j.col).trim(),min=n(j.min),max=n(j.max);
 if(j.op!=='range')return `${name} ${j.op} ${n(j.value)}`;
 if(min!==''&&max!==''){const lo=parseFloat(min),hi=parseFloat(max);return Number.isFinite(lo)&&hi>0&&Math.abs(lo+hi)<1e-12?`${name} ±${max}`:`${name} ${min}～${max}`}
 return min!==''?`${name} >= ${min}`:`${name} <= ${max}`;
}
// A column's name with its merged heading in front, e.g. 平均(s)+ or 平衡電壓(V) for an unnamed sub-column.
function paperColName(section,ci){
 const label=String(section.columns[ci]?.label||'').trim(),g=paperGroups(section).find(g=>g.from<=ci&&ci<=g.to);
 return g?String(g.label||'').trim()+label:label;
}
function paperJudgeText(section,list){return list.map(j=>paperCondText(section,j)).join('、')}
// How a row is named in the acceptance list: its first typed value (e.g. 1550), else "第 n 列".
function paperRowName(section,ri){
 const first=section.columns.findIndex(c=>!paperAuto(c)),v=first>=0?section.rows[ri]?.[first]:'';
 return v&&!Array.isArray(v)?String(v):`第 ${ri+1} 列`;
}
// Acceptance standard lines of one judge column: conditions for every row, then each row's own.
function paperAcceptLines(section,ci,letters=false){
 const col=section.columns[ci],line=(j,row)=>`${row?row+'｜':''}${String(j.note||'').trim()?String(j.note).trim()+'：':''}${paperCondText(section,j,letters)}`;
 return [...new Set([...(Array.isArray(col.judge)?col.judge:col.judge?[col.judge]:[]).map(j=>line(j,'')),
  ...section.rows.flatMap((row,ri)=>Array.isArray(row[ci])?row[ci].map(j=>line(j,paperRowName(section,ri))):[])])];
}
// Merged headings: groups [{from,to,label}] over neighbouring columns give the table a second header row.
// edit=true keeps every column's own heading visible (the template editor needs them to open column settings).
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
const paperSpan=c=>`${c.colspan>1?` colspan="${c.colspan}"`:''}${c.rowspan>1?` rowspan="${c.rowspan}"`:''}`;
function paperCell(section,row,ci){const col=section.columns[ci];return col.judge?paperJudge(section,row,paperRowJudge(col,row,ci)):col.formula?paperFormat(paperCalc(col.formula,row),col.format):String(row[ci]??'')}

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
 if(v.mode==='templates'||v.mode==='template')paperView={mode:'list',id:''};
 if(paperView.mode==='edit')return renderPaperEditor();
 if(paperView.mode==='view')return renderPaperView();
 renderPaperList();
}
// 設定 → 內校報告模板
function renderPaperTemplateSettings(){
 if(paperView.mode!=='template')paperView={mode:'templates',id:''};
 paperView.mode==='template'?renderPaperEditor():renderPaperTemplates();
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
 $('content').innerHTML=`<div class="internal-paper-workspace"><div class="toolbar"><input class="search" aria-label="搜尋內校紙本報告" placeholder="搜尋報告編號、設備編號或名稱" value="${esc(paperSearch)}" oninput="paperSearch=this.value;renderPaperListRows()">${edit?`<span class="toolbar-actions"><button class="primary" onclick="newPaperReport()">＋ 新增報告</button></span>`:''}</div>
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
   standards:[],temperature:'',humidity:'',filler:paperFillerDefault(),
   sections:paperClone(t?.sections||[{title:'',columns:[{label:'項目'},{label:'標準值'},{label:'量測值'},{label:'判定'}],rows:[['','','','']]}])};
  paperDirty=false;paperView={mode:'edit',id:''};render();
 },'開始填寫');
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
  <button class="paper-add" onclick="paperAddStandard()">＋ 新增標準件</button>${tpl?'<p class="paper-hint">名稱、廠牌／型號、有效日期會在填寫報告時從設備清冊帶入。</p>':''}</section>`}
 <section class="panel paper-card"><h3>校驗紀錄</h3>${tpl?'':`<div class="formgrid paper-env">${field('temperature','溫度（°C）')}${field('humidity','濕度（%）')}</div>`}
  ${d.sections.map((s,si)=>paperSectionEditor(s,si,tpl)).join('')}
  ${tpl?'<button class="paper-add" onclick="paperAddSection()">＋ 新增表格</button>':''}</section></div>`;
}
function paperSectionEditor(s,si,tpl){
 const head=tpl?`<input class="paper-section-title" aria-label="表格標題" placeholder="表格標題，例如 1.雷射二極體監控:" value="${esc(s.title)}" oninput="paperSection(${si},'title',this.value)"><button class="danger" onclick="paperRemoveSection(${si})">刪除表格</button>`:`<h4>${esc(s.title)||'　'}</h4>`;
 const th=h=>h.gi!==undefined?(tpl?`<th${paperSpan(h)} class="paper-group-th"><button type="button" class="paper-col-button paper-group-button" aria-label="設定合併標題 ${esc(h.label)}" onclick="paperEditGroups(${si})"><span>${esc(h.label)||'合併標題'}</span></button></th>`:`<th${paperSpan(h)} class="paper-group-th">${esc(h.label)}</th>`)
  :(c=>tpl?`<th${paperSpan(h)}><button type="button" class="paper-col-button" aria-label="設定欄位 ${esc(c.label||'未命名')}" onclick="paperEditColumn(${si},${h.ci})"><span><b class="paper-col-letter">${String.fromCharCode(65+h.ci)}</b>${esc(c.label)||'未命名欄位'}</span></button></th>`:`<th${paperSpan(h)}>${esc(c.label)}</th>`)(s.columns[h.ci]);
 const header=paperHeader(s,tpl),judges=s.columns.map((c,ci)=>c.judge?ci:-1).filter(ci=>ci>=0);
 const accept=judges.map(ci=>{const lines=paperAcceptLines(s,ci,tpl);return `<div class="paper-accept"><div class="paper-accept-head"><b>允收標準</b>${judges.length>1?`<span>${esc(s.columns[ci].label)}</span>`:''}<button type="button" onclick="paperEditJudge(${si},${ci})">修改</button></div>${lines.length?`<ul>${lines.map(l=>`<li>${esc(l)}</li>`).join('')}</ul>`:'<p class="paper-hint">尚未設定判定條件</p>'}</div>`}).join('');
 const cell=(row,ri,c,ci)=>tpl&&c.judge?`<td><div class="paper-calc-box paper-judge-text" aria-label="${esc(c.label)} 判定">${paperJudgeText(s,paperRowJudge(c,row,ci)).split('、').filter(Boolean).map(t=>`<div>${esc(t)}</div>`).join('')||'判定'}</div></td>`
  :paperAuto(c)?`<td><input class="paper-calc-box" readonly tabindex="-1" aria-label="${esc(c.label)} ${c.judge?'判定':'自動計算'}" data-calc="${si}-${ri}-${ci}" placeholder="${c.judge?'判定':'自動計算'}" value="${tpl?'':esc(paperCell(s,row,ci))}"></td>`
  :`<td><input aria-label="${esc(s.title)} 第 ${ri+1} 列 ${esc(c.label)}" ${tpl?'placeholder="預設值"':''} value="${esc(row[ci]??'')}" oninput="paperRowCell(${si},${ri},${ci},this.value)"></td>`;
 return `<div class="paper-section" data-section="${si}"><div class="paper-section-head">${head}</div>
 ${accept}<div class="tablewrap"><table class="paper-grid"><thead>${header.map((cells,hi)=>`<tr>${cells.map(th).join('')}${hi===0?`<th class="paper-tools"${header.length>1?' rowspan="2"':''}></th>`:''}</tr>`).join('')}</thead>
  <tbody>${s.rows.map((row,ri)=>`<tr>${s.columns.map((c,ci)=>cell(row,ri,c,ci)).join('')}<td class="paper-tools"><button class="paper-icon-button" aria-label="刪除第 ${ri+1} 列" onclick="paperRemoveRow(${si},${ri})"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg></button></td></tr>`).join('')}</tbody></table></div>
  ${tpl?`<div class="paper-section-actions"><button class="paper-add" onclick="paperAddRow(${si})">＋ 新增一列</button><button class="paper-add" onclick="paperAddColumn(${si})">＋ 新增一欄</button><button class="paper-add" onclick="paperEditGroups(${si})">合併標題</button></div>`:''}</div>`;
}
// One column's settings in a small dialog: name, and optionally an automatic calculation.
function paperEditColumn(si,ci){
 const s=paperDraft.sections[si],c=s.columns[ci],letter=i=>String.fromCharCode(65+i);
 const type=c.judge?'judge':c.formula?'calc':'normal';
 paperJudgeSetup(s,ci);
 modal('欄位設定',`<label class="field">欄位名稱<input id="paperColLabel" value="${esc(c.label)}"></label>
 <div class="paper-type-switch" role="radiogroup" aria-label="欄位類型">${[['normal','一般'],['calc','自動計算'],['judge','判定']].map(([k,l])=>`<button type="button" role="radio" data-type="${k}" aria-checked="${type===k}" onclick="paperColumnType('${k}')">${l}</button>`).join('')}</div>
 <div class="paper-type-box" data-box="calc" ${type==='calc'?'':'hidden'}>
  <label class="field">計算方式<input id="paperColFormula" placeholder="用欄位字母計算，例如 (D-C)/C" value="${esc(c.formula||'')}"></label>
  <label class="field">數字格式<select id="paperColFormat">${PAPER_FORMATS.map(([k,l])=>`<option value="${k}" ${paperFormatChoice(c.format)===k?'selected':''}>${l}</option>`).join('')}</select></label>
 </div>
 <div class="paper-type-box" data-box="judge" ${type==='judge'?'':'hidden'}><div id="paperJudgeList"></div><button type="button" class="paper-add" onclick="paperJudgeAdd()">＋ 新增條件</button></div>`,()=>{
  const chosen=document.querySelector('.paper-type-switch [aria-checked="true"]').dataset.type;
  const formula=$('paperColFormula').value.toUpperCase().replace(/\s+/g,'').replace(/×/g,'*').replace(/÷/g,'/');
  if(chosen==='calc'&&(!formula||paperCalc(formula,Array.from({length:10},(_,i)=>String(i*7+3)))===''))return toast('計算方式無法計算，請確認欄位字母與符號');
  const list=paperJudgeRead();
  if(chosen==='judge'){const error=paperJudgeError(list);if(error)return toast(error)}
  if(chosen!=='judge')s.rows.forEach(row=>{if(Array.isArray(row[ci]))row[ci]=''});
  c.label=$('paperColLabel').value.trim();
  delete c.formula;delete c.format;delete c.judge;
  if(chosen==='calc'){c.formula=formula;c.format=$('paperColFormat').value}
  if(chosen==='judge')paperJudgeApply(s,ci,list);
  paperTouch();closeModal();renderPaperEditor();
 });
 paperJudgeRender();
 if(s.columns.length>1)$('modalSave').closest('.modal-actions').insertAdjacentHTML('afterbegin',`<button type="button" class="danger paper-col-delete" onclick="closeModal();paperRemoveColumn(${si},${ci})">刪除</button>`);
}
let paperJudgeEdit={options:[],rows:[],list:[]};
function paperJudgeApply(s,ci,list){
 const strip=({row,...j})=>{if(!String(j.note||'').trim())delete j.note;return j};
 s.columns[ci].judge=list.filter(j=>j.row==='all').map(strip);
 s.rows.forEach((row,ri)=>{const own=list.filter(j=>j.row===String(ri)).map(strip);row[ci]=own.length?own:''});
}
// 允收標準: the judge conditions of one column, editable in the template and in each report.
function paperEditJudge(si,ci){
 const s=paperDraft.sections[si],c=s.columns[ci];
 paperJudgeSetup(s,ci);
 modal('允收標準'+(s.columns.filter(x=>x.judge).length>1?`（${c.label}）`:''),`<div id="paperJudgeList"></div><button type="button" class="paper-add" onclick="paperJudgeAdd()">＋ 新增條件</button>`,()=>{
  const list=paperJudgeRead(),error=paperJudgeError(list);if(error)return toast(error);
  if(!list.length)return toast('請新增至少一個判定條件');
  paperJudgeApply(s,ci,list);paperTouch();closeModal();renderPaperEditor();
 });
 paperJudgeRender();
}
function paperJudgeSetup(s,ci){
 const c=s.columns[ci],letter=i=>String.fromCharCode(65+i);
 paperJudgeEdit={options:s.columns.map((col,i)=>i===ci?null:[letter(i),letter(i)+' '+(paperColName(s,i)||'未命名')]).filter(Boolean),rows:s.rows.map((row,ri)=>[String(ri),`第 ${ri+1} 列`+(paperRowName(s,ri)!==`第 ${ri+1} 列`?`（${paperRowName(s,ri)}）`:'')]),
  list:paperClone([...(Array.isArray(c.judge)?c.judge:c.judge?[c.judge]:[]).map(j=>({...j,row:'all'})),...s.rows.flatMap((row,ri)=>Array.isArray(row[ci])?row[ci].map(j=>({...j,row:String(ri)})):[])])};
 if(!paperJudgeEdit.list.length)paperJudgeEdit.list=[{col:'',row:'all',op:'range',min:'',max:''}];
}
const PAPER_TRASH='<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg>';
function paperJudgeRender(){
 const {options,list}=paperJudgeEdit;
 $('paperJudgeList').innerHTML=list.map((j,i)=>`<div class="paper-judge-item" data-index="${i}">
  <label class="field">判定欄位<select data-k="col"><option value="">請選擇</option>${options.map(([v,l])=>`<option value="${v}" ${j.col===v?'selected':''}>${esc(l)}</option>`).join('')}</select></label>
  <label class="field">套用列<select data-k="row"><option value="all">全部</option>${paperJudgeEdit.rows.map(([v,l])=>`<option value="${v}" ${j.row===v?'selected':''}>${esc(l)}</option>`).join('')}</select></label>
  <label class="field">條件<select data-k="op" onchange="paperJudgeRead();paperJudgeRender()"><option value="range" ${j.op==='range'?'selected':''}>範圍</option>${PAPER_JUDGE_OPS.map(op=>`<option ${j.op===op?'selected':''}>${op}</option>`).join('')}</select></label>
  ${j.op==='range'?`<label class="field">最小值<input data-k="min" inputmode="decimal" placeholder="不限" value="${esc(j.min??'')}"></label><span class="paper-judge-tilde">～</span><label class="field">最大值<input data-k="max" inputmode="decimal" placeholder="不限" value="${esc(j.max??'')}"></label>`
   :`<label class="field paper-judge-single">數值<input data-k="value" inputmode="decimal" value="${esc(j.value??'')}"></label>`}
  <button type="button" class="paper-icon-button" aria-label="刪除第 ${i+1} 個條件" onclick="paperJudgeRemove(${i})">${PAPER_TRASH}</button>
  <label class="field paper-judge-note">說明<input data-k="note" placeholder="例如 消散時間 ±1000V 降至 ±100V（可留空）" value="${esc(j.note??'')}"></label></div>`).join('');
}
function paperJudgeRead(){
 paperJudgeEdit.list=[...document.querySelectorAll('#paperJudgeList .paper-judge-item')].map(item=>{
  const get=k=>item.querySelector(`[data-k="${k}"]`)?.value.trim()??'',op=get('op');
  const base={col:get('col'),row:get('row')||'all',op,note:get('note')};return op==='range'?{...base,min:get('min'),max:get('max')}:{...base,value:get('value')};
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
let paperGroupEdit=[];
function paperEditGroups(si){
 const s=paperDraft.sections[si];
 paperGroupEdit=paperClone(paperGroups(s));if(!paperGroupEdit.length)paperGroupEdit=[{from:0,to:Math.min(1,s.columns.length-1),label:''}];
 modal('合併標題',`<div id="paperGroupList"></div><button type="button" class="paper-add" onclick="paperGroupRead();paperGroupEdit.push({from:0,to:0,label:''});paperGroupRender(${si})">＋ 新增合併</button>`,()=>{
  const list=paperGroupRead();
  for(const [n,g] of list.entries()){const no=list.length>1?`第 ${n+1} 個：`:'';
   if(!g.label)return toast(no+'請填寫標題');if(g.from>g.to)return toast(no+'起始欄不可在結束欄之後');
   if(list.some((h,m)=>m!==n&&h.from<=g.to&&g.from<=h.to))return toast('合併的範圍不可重疊');}
  s.groups=list.sort((x,y)=>x.from-y.from);if(!s.groups.length)delete s.groups;
  paperTouch();closeModal();renderPaperEditor();
 });
 paperGroupRender(si);
}
function paperGroupRender(si){
 const s=paperDraft.sections[si],opts=v=>s.columns.map((c,i)=>`<option value="${i}" ${v===i?'selected':''}>${String.fromCharCode(65+i)} ${esc(c.label)||'未命名'}</option>`).join('');
 $('paperGroupList').innerHTML=paperGroupEdit.map((g,i)=>`<div class="paper-group-item"><label class="field">標題<input data-k="label" value="${esc(g.label)}" placeholder="例如 散消時間(s)量測次數"></label><label class="field">從<select data-k="from">${opts(g.from)}</select></label><span class="paper-judge-tilde">～</span><label class="field">到<select data-k="to">${opts(g.to)}</select></label><button type="button" class="paper-icon-button" aria-label="刪除第 ${i+1} 個合併" onclick="paperGroupRead();paperGroupEdit.splice(${i},1);paperGroupRender(${si})">${PAPER_TRASH}</button></div>`).join('')||'<p class="paper-hint">目前沒有合併標題。</p>';
}
function paperGroupRead(){
 paperGroupEdit=[...document.querySelectorAll('#paperGroupList .paper-group-item')].map(item=>({label:item.querySelector('[data-k=label]').value.trim(),from:Number(item.querySelector('[data-k=from]').value),to:Number(item.querySelector('[data-k=to]').value)}));
 return paperGroupEdit;
}
function paperJudgeAdd(){paperJudgeRead();paperJudgeEdit.list.push({col:'',row:'all',op:'range',min:'',max:''});paperJudgeRender()}
function paperJudgeRemove(i){paperJudgeRead();paperJudgeEdit.list.splice(i,1);paperJudgeRender()}
function paperColumnType(type){
 document.querySelectorAll('.paper-type-switch [data-type]').forEach(b=>b.setAttribute('aria-checked',String(b.dataset.type===type)));
 document.querySelectorAll('.paper-type-box').forEach(box=>box.hidden=box.dataset.box!==type);
}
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
function paperColumn(si,ci,key,value){paperDraft.sections[si].columns[ci][key]=value;paperTouch()}
function paperRowCell(si,ri,ci,value){
 const s=paperDraft.sections[si];s.rows[ri][ci]=value;paperTouch();
 s.columns.forEach((c,cj)=>{if(paperAuto(c)){const el=document.querySelector(`[data-calc="${si}-${ri}-${cj}"]`);if(el)el.value=paperCell(s,s.rows[ri],cj)}});
}
function paperAddRow(si){const s=paperDraft.sections[si];s.rows.push(s.columns.map(()=>''));paperTouch();renderPaperEditor()}
function paperRemoveRow(si,ri){paperDraft.sections[si].rows.splice(ri,1);paperTouch();renderPaperEditor()}
function paperAddSection(){paperDraft.sections.push({title:'',columns:[{label:''},{label:''},{label:''}],rows:[['','','']]});paperTouch();renderPaperEditor()}
function paperRemoveSection(si){if(!confirm('刪除這個表格？'))return;paperDraft.sections.splice(si,1);paperTouch();renderPaperEditor()}
function paperAddColumn(si){const s=paperDraft.sections[si];if(s.columns.length>=16)return toast('每個表格最多 16 欄');s.columns.push({label:''});s.rows.forEach(r=>r.push(''));paperTouch();renderPaperEditor()}
function paperRemoveColumn(si,ci){const s=paperDraft.sections[si];if(s.columns.length<=1)return;s.columns.splice(ci,1);s.rows.forEach(r=>r.splice(ci,1));
 if(s.groups){s.groups=s.groups.map(g=>({...g,from:g.from>ci?g.from-1:g.from,to:g.to>=ci?g.to-1:g.to})).filter(g=>g.from<=g.to);if(!s.groups.length)delete s.groups}
 // Judge conditions that pointed at the removed column go; later letters move up by one.
 const fix=list=>list.filter(j=>j.col.charCodeAt(0)-65!==ci).map(j=>{const k=j.col.charCodeAt(0)-65;return k>ci?{...j,col:String.fromCharCode(64+k)}:j});
 s.columns.forEach(c=>{if(Array.isArray(c.judge))c.judge=fix(c.judge)});s.rows.forEach(r=>r.forEach((v,k)=>{if(Array.isArray(v))r[k]=fix(v)}));
 paperTouch();renderPaperEditor()}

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
 <div class="paper-preview" id="paperPreview"><p class="paper-rendering">報告產生中…</p></div></div>`;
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
  <tr><td colspan="5" class="head">校驗記錄</td></tr></tbody></table>
 <div class="record">${r.sections.map((s,si)=>`<div class="record-title">${esc(s.title)}</div>${si===0&&(r.temperature||r.humidity)?`<div class="env"><span>溫度：${esc(r.temperature)}${r.temperature?'°C':''}</span><span>溼度：${esc(r.humidity)}${r.humidity?'%':''}</span></div>`:''}
  ${s.columns.some(c=>c.judge)?`<div class="accept"><b>允收標準：</b>${s.columns.map((c,ci)=>c.judge?paperAcceptLines(s,ci):[]).flat().map(l=>`<div>${esc(l)}</div>`).join('')}</div>`:''}
  <table class="data"><tbody>${paperHeader(s).map(cells=>`<tr>${cells.map(h=>`<td class="label tiny"${paperSpan(h)}>${esc(h.gi!==undefined?h.label:s.columns[h.ci].label)}</td>`).join('')}</tr>`).join('')}${s.rows.map(row=>`<tr>${s.columns.map((c,ci)=>td(paperCell(s,row,ci))).join('')}</tr>`).join('')}</tbody></table>`).join('')}
  ${!r.sections.length&&(r.temperature||r.humidity)?`<div class="env"><span>溫度：${esc(r.temperature)}°C</span><span>溼度：${esc(r.humidity)}%</span></div>`:''}</div>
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
.record-title{font-size:16px;margin:10px 0 4px}.env{display:flex;gap:32px;font-size:13px;margin:0 0 4px}
.data td{height:32px;font-size:15px}.data td.tiny{font-size:12px;height:30px}
.accept{font-size:13px;margin:0 0 4px;line-height:1.45}.accept>div{padding-left:12px}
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
 $('content').innerHTML=`<div class="internal-paper-workspace"><div class="toolbar"><span class="toolbar-actions"><button class="primary" onclick="newPaperTemplate()">＋ 新增模板</button></span></div>
 <div class="tablewrap"><table class="paper-list-table"><thead><tr><th>模板名稱</th><th>校驗依據</th><th>表格數</th><th>已使用</th></tr></thead><tbody>${tpls.map(t=>`<tr class="paper-list-row" tabindex="0" onclick="editPaperTemplate('${esc(t.id)}')" onkeydown="if(event.key==='Enter')editPaperTemplate('${esc(t.id)}')"><td>${esc(t.name)}</td><td>${esc(t.basis)}</td><td>${t.sections.length}</td><td>${used(t.id)} 份</td></tr>`).join('')||'<tr><td colspan="4" class="paper-empty">尚無模板</td></tr>'}</tbody></table></div></div>`;
}
function newPaperTemplate(){paperDraft={id:'',name:'',basis:'',sections:[{title:'',columns:[{label:''},{label:''},{label:''}],rows:[['','','']]}]};paperDirty=false;paperView={mode:'template',id:''};render()}
function editPaperTemplate(id){const t=paperTemplates().find(t=>t.id===id);if(!t)return;paperDraft=paperClone(t);paperDirty=false;paperView={mode:'template',id};render()}
function savePaperTemplate(){
 if(!paperCanEdit())return toast('此帳號僅供檢視');
 const d=paperDraft;d.name=String(d.name||'').trim();d.basis=String(d.basis||'').trim();
 if(!d.name)return toast('請填寫模板名稱');
 const tpls=paperTemplates();if(tpls.some(t=>t.id!==d.id&&t.name===d.name))return toast('已有同名模板');
 const badFormula=d.sections.flatMap(s=>s.columns).find(c=>c.formula&&paperCalc(c.formula,Array.from({length:10},(_,i)=>String(i*7+3)))==='');
 if(badFormula)return toast('公式無法計算：'+badFormula.formula);
 delete d.standards;
 if(!d.id){d.id='tpl-'+paperUid();tpls.push(d)}else{const i=tpls.findIndex(t=>t.id===d.id);tpls[i]=d}
 paperDirty=false;paperDraft=null;paperView={mode:'templates',id:''};save();toast('模板已儲存');
}
function deletePaperTemplate(){
 const d=paperDraft;if(!confirm('刪除模板「'+d.name+'」？已填寫的報告不受影響。'))return;
 db.settings.internalPaperTemplates=paperTemplates().filter(t=>t.id!==d.id);paperDirty=false;paperDraft=null;paperView={mode:'templates',id:''};save();
}
