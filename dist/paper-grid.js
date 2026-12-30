// 內校紙本報告 tables: a grid of cells built in a spreadsheet-like editor.
// section.grid = {rows, cols, cells:[[cell]], merges:[{r,c,rs,cs}]}
// cell = {t:'label'|'input'|'calc'|'judge', v, align, formula, format, judge:[conditions]}
// A reference is a column letter alone (D: the same row as the cell using it) or with a row number (D3: one fixed cell).
const PAPER_GRID_MAX_ROWS=60,PAPER_GRID_MAX_COLS=26;
const PAPER_CELL_TYPES=[['input','預設'],['label','標題'],['seq','序號'],['judge','判定'],['calc','自動計算']];
// Row heights: g.heights holds px per row (32 = normal, the printed row height).
const PAPER_ROW_H=32;
const paperRowH=(g,r)=>Math.max(20,Number(g.heights?.[r])||PAPER_ROW_H);
const paperRowStyle=(g,r)=>g.heights?.[r]?` style="height:${paperRowH(g,r)}px"`:'';
// A report may grow past the template's size when devices are added.
const PAPER_REPORT_MAX_ROWS=200,PAPER_MAX_DEVICES=10;
// Column widths: g.widths holds one weight per column (1 = normal). The builder shows 110px per unit; pages and print share the width out by weight.
const PAPER_COL_UNIT=110,PAPER_COL_MIN=0.3;
const paperColWeight=(g,c)=>Math.max(PAPER_COL_MIN,Number(g.widths?.[c])||1);
function paperColgroup(g,extra=''){
 if(!g.widths?.some(w=>w&&w!==1))return extra?`<colgroup>${'<col>'.repeat(g.cols)}${extra}</colgroup>`:'';
 const sum=Array.from({length:g.cols},(_,c)=>paperColWeight(g,c)).reduce((a,b)=>a+b,0);
 return `<colgroup>${Array.from({length:g.cols},(_,c)=>`<col style="width:${(paperColWeight(g,c)/sum*100).toFixed(3)}%">`).join('')}${extra}</colgroup>`;
}
const paperLetter=c=>String.fromCharCode(65+c);
function paperBlankCell(t='input'){return {t,v:''}}
function paperNewGrid(rows=3,cols=4){return {rows,cols,cells:Array.from({length:rows},(_,r)=>Array.from({length:cols},()=>paperBlankCell(r===0?'label':'input'))),merges:[]}}

// Sections saved before grids (a header of columns over rows of values) are turned into grids.
function paperSectionToGrid(s){
 const header=paperHeader(s,false),H=header.length,cols=s.columns.length,rows=H+s.rows.length;
 const g={rows,cols,cells:Array.from({length:rows},()=>Array.from({length:cols},()=>paperBlankCell('input'))),merges:[]};
 for(const [hr,cells] of header.entries())for(const h of cells){
  const c=h.gi!==undefined?s.groups[h.gi].from:h.ci;
  g.cells[hr][c]={t:'label',v:h.gi!==undefined?h.label||'':s.columns[c].label||''};
  if(h.colspan>1||h.rowspan>1)g.merges.push({r:hr,c,rs:h.rowspan,cs:h.colspan});
 }
 s.rows.forEach((row,ri)=>s.columns.forEach((col,ci)=>{
  g.cells[H+ri][ci]=col.judge?{t:'judge',judge:paperClone(paperRowJudge(col,row,ci))}:col.formula?{t:'calc',formula:col.formula,format:col.format}:{t:'input',v:Array.isArray(row[ci])?'':String(row[ci]??'')};
 }));
 return g;
}
function paperEnsureGrid(s){if(s&&!s.grid&&Array.isArray(s.columns)){s.grid=paperSectionToGrid(s);delete s.columns;delete s.rows;delete s.groups}return s}

// ---------- cells, merges, values ----------
function paperMergeAt(g,r,c){return g.merges.find(m=>r>=m.r&&r<m.r+m.rs&&c>=m.c&&c<m.c+m.cs)}
function paperAnchor(g,r,c){const m=paperMergeAt(g,r,c);return m?[m.r,m.c]:[r,c]}
function paperCovered(g,r,c){const m=paperMergeAt(g,r,c);return !!m&&(m.r!==r||m.c!==c)}
function paperAnchors(g,sel){const out=[];for(let r=sel.r1;r<=sel.r2;r++)for(let c=sel.c1;c<=sel.c2;c++)if(!paperCovered(g,r,c))out.push([r,c]);return out}
function paperParseRef(ref){const m=/^([A-Z])(\d*)$/.exec(String(ref||'').toUpperCase());return m?{c:m[1].charCodeAt(0)-65,r:m[2]?Number(m[2])-1:null}:null}
function paperCleanFormula(f){return String(f||'').toUpperCase().replace(/\s+/g,'').replace(/×/g,'*').replace(/÷/g,'/')}
function paperEval(formula,get){
 const src=paperCleanFormula(formula);if(!src||!/^[A-Z0-9.+\-*/()]+$/.test(src))return '';
 let i=0,bad=false;
 const peek=()=>src[i],num=()=>{
  if(peek()==='('){i++;const v=expr();if(src[i++]!==')')bad=true;return v}
  if(peek()==='-'){i++;return -num()}
  if(/[A-Z]/.test(peek()||'')){const c=src.charCodeAt(i++)-65,d=/^\d*/.exec(src.slice(i))[0];i+=d.length;const v=get(c,d?Number(d)-1:null);if(!Number.isFinite(v))bad=true;return v}
  const m=/^\d*\.?\d+/.exec(src.slice(i));if(!m){bad=true;i=src.length;return 0}i+=m[0].length;return Number(m[0]);
 };
 const term=()=>{let v=num();while(peek()==='*'||peek()==='/'){const op=src[i++],r=num();v=op==='*'?v*r:v/r}return v};
 const expr=()=>{let v=term();while(peek()==='+'||peek()==='-'){const op=src[i++],r=term();v=op==='+'?v+r:v-r}return v};
 const v=expr();return bad||i<src.length||!Number.isFinite(v)?'':v;
}
function paperFormulaOk(f){return paperEval(f,()=>1)!==''}
// A cell's number; unit=true gives a percent cell in the unit it is shown in (×100), as judging compares what is printed.
function paperGridNum(g,r,c,depth=0,unit=false){
 if(depth>30||r==null||r<0||c<0||r>=g.rows||c>=g.cols)return NaN;
 const [ar,ac]=paperAnchor(g,r,c),cell=g.cells[ar][ac];
 if(cell.t==='calc'){const v=paperGridCalc(g,ar,ac,depth+1);return v===''?NaN:unit&&String(cell.format||'').endsWith('%')?v*100:v}
 if(cell.t==='judge')return NaN;
 if(cell.t==='seq')return paperGridSeq(g,ar,ac);
 return parseFloat(cell.v);
}
function paperGridCalc(g,r,c,depth=0){return paperEval(g.cells[r][c].formula,(cc,rr)=>paperGridNum(g,rr??r,cc,depth+1))}
function paperJudgeTest(v,j){
 const t=parseFloat(j.value),e=1e-9;
 if(j.op==='range'){
  const min=parseFloat(j.min),max=parseFloat(j.max);
  if(!Number.isFinite(v)||(!Number.isFinite(min)&&!Number.isFinite(max)))return '';
  return (!Number.isFinite(min)||v>=min-e)&&(!Number.isFinite(max)||v<=max+e)?'PASS':'FAIL';
 }
 if(!Number.isFinite(v)||!Number.isFinite(t))return '';
 const ok={'>':v>t+e,'<':v<t-e,'=':Math.abs(v-t)<=e,'<=':v<=t+e,'>=':v>=t-e}[j.op];
 return ok===undefined?'':ok?'PASS':'FAIL';
}
// Every condition must pass; while a value it needs is still empty the cell stays empty.
function paperGridJudge(g,r,c){
 const list=g.cells[r][c].judge||[];if(!list.length)return '';
 const res=list.map(j=>{const ref=paperParseRef(j.col);return ref?paperJudgeTest(paperGridNum(g,ref.r??r,ref.c,0,true),j):''});
 return res.includes('')?'':res.every(x=>x==='PASS')?'PASS':'FAIL';
}
function paperGridText(g,r,c){
 const cell=g.cells[r][c];
 if(cell.t==='calc')return paperFormat(paperGridCalc(g,r,c),cell.format);
 if(cell.t==='judge')return paperGridJudge(g,r,c);
 if(cell.t==='seq')return String(paperGridSeq(g,r,c));
 return String(cell.v??'');
}
// A column's heading: the 標題 cells stacked at the top of that column, e.g. 平均(s)+ .
// A column's heading parts: the 標題 cells stacked at the top of that column, e.g. ['平均(s)','+'].
function paperGridColParts(g,c){
 const parts=[];let last='';
 for(let r=0;r<g.rows;r++){
  const [ar,ac]=paperAnchor(g,r,c),cell=g.cells[ar][ac],key=ar+','+ac;
  if(cell.t!=='label')break;
  if(key!==last&&String(cell.v||'').trim())parts.push(String(cell.v).trim());last=key;
 }
 return parts;
}
// ---------- 序號: a row holding a 序號 cell is one device; a report repeats it once per device ----------
function paperGridSeq(g,r,c){let n=0;for(let rr=0;rr<=r;rr++)if(!paperCovered(g,rr,c)&&g.cells[rr][c].t==='seq')n++;return n}
const paperRowIsDevice=(g,r)=>g.cells[r].some((cell,c)=>cell.t==='seq'&&!paperCovered(g,r,c));
function paperGridDevices(g){const out=[];for(let r=0;r<g.rows;r++)if(paperRowIsDevice(g,r))out.push(r);return out}
// Copy device row src to just below at: its own merges come along, merges spanning the gap grow, and every reference below moves down.
function paperGridCopyRow(g,src,at){
 const off=at-src,row=g.cells[src].map(cell=>{const copy=paperClone(cell);
  if(copy.t==='input')copy.v=copy.d??'';
  if(copy.formula)copy.formula=paperCleanFormula(copy.formula).replace(/([A-Z])(\d+)/g,(m,l,d)=>Number(d)-1===src?l+(Number(d)+off):m);
  [copy.judge,...(copy.judgeSets||[])].forEach(list=>(list||[]).forEach(j=>{const p=paperParseRef(j.col);if(p&&p.r===src)j.col=paperLetter(p.c)+(p.r+1+off)}));
  return copy});
 const own=g.merges.filter(m=>m.r===src&&m.rs===1).map(m=>({...m,r:at}));
 paperGridShiftRefs(g,p=>p.r!=null&&p.r>=at?{...p,r:p.r+1}:p);
 g.merges.forEach(m=>{if(m.r>=at)m.r++;else if(at<m.r+m.rs)m.rs++});
 g.cells.splice(at,0,row);g.rows++;g.merges.push(...own);if(g.heights)g.heights.splice(at,0,g.heights[src]||0);
}
function paperGridDropRow(g,r){
 g.cells.splice(r,1);g.rows--;if(g.heights)g.heights.splice(r,1);
 g.merges=g.merges.filter(m=>!(m.r===r&&m.rs===1));
 g.merges.forEach(m=>{if(m.r>r)m.r--;else if(r<m.r+m.rs)m.rs--});
 g.merges=g.merges.filter(m=>m.rs>1||m.cs>1);
 paperGridShiftRefs(g,p=>p.r!=null&&p.r>r?{...p,r:p.r-1}:p);
}
// A new report from a template: the inputs remember the template's value, then the last device row is repeated up to n devices.
function paperGridSetDevices(g,n){
 g.cells.forEach(row=>row.forEach(cell=>{if(cell.t==='input'&&cell.v)cell.d=cell.v}));
 let rows=paperGridDevices(g);if(!rows.length)return;
 n=Math.min(n,PAPER_MAX_DEVICES);
 while(rows.length<n&&g.rows<PAPER_REPORT_MAX_ROWS){const last=rows.at(-1);paperGridCopyRow(g,last,last+1);rows=paperGridDevices(g)}
}
function paperAddDevice(si){
 const g=paperDraft.sections[si].grid,rows=paperGridDevices(g);if(!rows.length)return;
 if(rows.length>=PAPER_MAX_DEVICES||g.rows>=PAPER_REPORT_MAX_ROWS)return;
 paperGridCopyRow(g,rows.at(-1),rows.at(-1)+1);paperTouch();renderPaperEditor();
}
function paperRemoveDevice(si,r){
 const g=paperDraft.sections[si].grid;if(paperGridDevices(g).length<2)return;
 paperGridDropRow(g,r);paperTouch();renderPaperEditor();
}
function paperGridColName(g,c){return paperGridColParts(g,c).join('')}
function paperGridRowName(g,r){
 for(let c=0;c<g.cols;c++){if(paperCovered(g,r,c))continue;const cell=g.cells[r][c];if((cell.t==='label'||cell.t==='input')&&String(cell.v||'').trim())return String(cell.v).trim()}
 return `第 ${r+1} 列`;
}
// A condition written out: a range is min ≤ name ≤ max, or ±max when both ends are equal and opposite.
function paperCondFmt(name,j){
 const n=v=>String(v??'').trim(),u=n(j.unit),min=n(j.min),max=n(j.max);
 if(j.op!=='range')return `${name} ${PAPER_OP_SIGN[j.op]||j.op} ${n(j.value)}${u}`;
 if(min!==''&&max!==''){const lo=parseFloat(min),hi=parseFloat(max);return Number.isFinite(lo)&&hi>0&&Math.abs(lo+hi)<1e-12?`${name} ±${max}${u}`:`${min}${u} ≤ ${name} ≤ ${max}${u}`}
 return min!==''?`${name} ≥ ${min}${u}`:`${name} ≤ ${max}${u}`;
}
// 說明 names what is measured: when it is filled in it takes the place of the column name.
const paperNoteOf=j=>String(j.note||'').trim();
function paperGridCond(g,j,letters=true){
 const ref=paperParseRef(j.col),head=ref?paperGridColName(g,ref.c):'';
 return paperCondFmt((letters?`${j.col} ${paperNoteOf(j)||head}`:paperNoteOf(j)||head||j.col).trim(),j);
}
function paperGridJudges(g){const out=[];for(let r=0;r<g.rows;r++)for(let c=0;c<g.cols;c++)if(!paperCovered(g,r,c)&&g.cells[r][c].t==='judge')out.push([r,c]);return out}
// 允收標準 lines: what every judge cell shares is written once; the rest carry the name of their row in brackets: 誤差值(1310) ±0.393nm.
// The same condition on every column under one heading is written once with the rows it judges: 0.95 ≤ 量測值(10, 100) ≤ 1.05.
function paperGridAccept(g){
 const per=paperGridJudges(g).map(([r,c])=>({r,list:(g.cells[r][c].judge||[]).map(j=>({j,key:j.col+'|'+paperGridCond(g,j,false)}))}));
 if(!per.length)return [];
 const shared=new Set(per[0].list.map(x=>x.key).filter(k=>per.every(p=>p.list.some(x=>x.key===k))));
 const items=[],seen=new Set(),add=(prefix,j,key)=>{if(!seen.has(prefix+'|'+key)){seen.add(prefix+'|'+key);items.push({prefix,j})}};
 per[0].list.forEach(x=>{if(shared.has(x.key))add('',x.j,x.key)});
 per.forEach(p=>p.list.forEach(x=>{if(!shared.has(x.key))add(paperGridRowName(g,p.r),x.j,x.key)}));
 const groups=[];
 for(const {prefix,j} of items){
  const ref=paperParseRef(j.col),parts=ref?paperGridColParts(g,ref.c):[],head=parts.length>1?parts.slice(0,-1).join(''):'';
  const key=[prefix,paperNoteOf(j),j.op,j.min??'',j.max??'',j.value??'',j.unit??'',head].join('|');
  const same=head&&groups.find(x=>x.key===key);
  if(same)same.subs.push(parts.at(-1));else groups.push({key,prefix,j,head,subs:head?[parts.at(-1)]:[],name:parts.join('')||j.col});
 }
 const rowNames=[...new Set(per.filter(p=>!paperRowIsDevice(g,p.r)).map(p=>paperGridRowName(g,p.r)))].join(', ');
 return [...new Set(groups.map(x=>{const head=paperNoteOf(x.j)||x.head,name=x.subs.length>1?(x.prefix||!rowNames?head:`${head}(${rowNames})`):paperNoteOf(x.j)||x.name;
  return paperCondFmt(x.prefix?`${name}(${x.prefix})`:name,x.j)}))];
}
const paperCellAlign=(cell,print=false)=>cell.align||(print||cell.t==='label'||cell.t==='seq'?'center':'left');
const paperGridSpan=(g,r,c)=>{const m=paperMergeAt(g,r,c);return m&&(m.rs>1||m.cs>1)?`${m.cs>1?` colspan="${m.cs}"`:''}${m.rs>1?` rowspan="${m.rs}"`:''}`:''};

// ---------- the table on the page (template preview and report form) ----------
function paperGridSection(s,si,tpl){
 const head=tpl?`<input class="paper-section-title" aria-label="表格標題" placeholder="表格標題" value="${esc(s.title)}" oninput="paperSection(${si},'title',this.value)"><button class="danger" onclick="paperRemoveSection(${si})">刪除表格</button><button onclick="paperOpenGrid(${si})">${s.grid?'編輯表格':'建立表格'}</button>`:`<h4>${esc(s.title)||'　'}</h4>`;
 const g=s.grid;
 if(!g)return `<div class="paper-section" data-section="${si}"><div class="paper-section-head">${head}</div></div>`;
 const td=(r,c)=>{
  const cell=g.cells[r][c],al=`text-align:${paperCellAlign(cell)}`,span=paperGridSpan(g,r,c),cls=`pg-cell pg-${cell.t}`;
  if(cell.t==='label')return `<td class="${cls}"${span} style="${al}">${esc(cell.v||'')}</td>`;
  if(tpl){
   const body=cell.t==='input'?(cell.v?esc(cell.v):'<span class="pg-ph">輸入</span>'):cell.t==='calc'?'<span class="pg-ph">自動計算</span>'
    :cell.t==='seq'?String(paperGridSeq(g,r,c)):'<span class="pg-ph">判定</span>';
   return `<td class="${cls}"${span} style="${al}"><div class="pg-box">${body}</div></td>`;
  }
  if(cell.t==='seq')return `<td class="${cls}"${span} style="${al}">${paperGridSeq(g,r,c)}</td>`;
  if(cell.t==='input')return `<td class="${cls}"${span}><input style="${al}" aria-label="${esc(s.title)} ${paperLetter(c)}${r+1}" value="${esc(cell.v||'')}" oninput="paperGridInput(${si},${r},${c},this.value)"></td>`;
  return `<td class="${cls}"${span}><input class="paper-calc-box" style="${al}" readonly tabindex="-1" aria-label="${esc(s.title)} ${paperLetter(c)}${r+1} ${cell.t==='judge'?'判定':'自動計算'}" data-auto="${si}-${r}-${c}" placeholder="${cell.t==='judge'?'判定':'自動計算'}" value="${esc(paperGridText(g,r,c))}"></td>`;
 };
 const devices=tpl?[]:paperGridDevices(g),many=devices.length>1;
 const tool=r=>devices.includes(r)?`<td class="pg-row-tool">${many?`<button type="button" class="paper-icon-button" aria-label="刪除第 ${devices.indexOf(r)+1} 台" title="刪除" onclick="paperRemoveDevice(${si},${r})">${PAPER_TRASH}</button>`:''}</td>`:'';
 const rows=Array.from({length:g.rows},(_,r)=>`<tr${paperRowStyle(g,r)}>${Array.from({length:g.cols},(_,c)=>paperCovered(g,r,c)?'':td(r,c)).join('')}${tool(r)}</tr>`).join('');
 return `<div class="paper-section" data-section="${si}"><div class="paper-section-head">${head}</div>
 <div class="tablewrap"><table class="paper-grid paper-grid-cells">${paperColgroup(g,devices.length?'<col style="width:42px">':'')}<tbody>${rows}</tbody></table></div>${devices.length&&devices.length<PAPER_MAX_DEVICES?`<button type="button" class="paper-add-device" onclick="paperAddDevice(${si})">＋ 新增一台</button>`:''}</div>`;
}
function paperGridInput(si,r,c,value){
 const g=paperDraft.sections[si].grid;g.cells[r][c].v=value;paperTouch();
 document.querySelectorAll(`[data-auto^="${si}-"]`).forEach(el=>{const [,rr,cc]=el.dataset.auto.split('-').map(Number);el.value=paperGridText(g,rr,cc)});
}
function paperGridSheet(g){
 return `<table class="data">${paperColgroup(g)}<tbody>${Array.from({length:g.rows},(_,r)=>`<tr${paperRowStyle(g,r)}>${Array.from({length:g.cols},(_,c)=>{
  if(paperCovered(g,r,c))return '';const cell=g.cells[r][c];
  return `<td class="${cell.t==='label'?'label':''}"${paperGridSpan(g,r,c)} style="text-align:${paperCellAlign(cell,true)}">${esc(paperGridText(g,r,c))}</td>`;
 }).join('')}</tr>`).join('')}</tbody></table>`;
}

// ---------- 允收標準 (template and report) ----------
// Its own card above 校驗紀錄: one block per table that has judged cells, each with its own 修改.
// A template may keep several sets of acceptance values (組): each judged cell holds one condition list per set in judgeSets,
// s.acceptNames names them and s.acceptActive is the set in use, mirrored into cell.judge. Copied rows carry their sets along.
const paperAcceptNames=s=>Array.isArray(s.acceptNames)&&s.acceptNames.length?s.acceptNames:['第 1 組'];
function paperAcceptSync(s){
 const n=paperAcceptNames(s).length;if(n<2)return;
 s.acceptActive=Math.min(Math.max(0,s.acceptActive|0),n-1);
 paperGridJudges(s.grid).forEach(([r,c])=>{const cell=s.grid.cells[r][c];
  if(!Array.isArray(cell.judgeSets))cell.judgeSets=[];
  for(let i=0;i<n;i++)if(!Array.isArray(cell.judgeSets[i]))cell.judgeSets[i]=paperClone(cell.judge||[]);
  cell.judgeSets.length=n;cell.judge=paperClone(cell.judgeSets[s.acceptActive])});
}
function paperAcceptPick(si,i){const s=paperDraft.sections[si];paperAcceptSync(s);s.acceptActive=+i;paperAcceptSync(s);paperTouch();renderPaperEditor()}
function paperAcceptAdd(si){
 const s=paperDraft.sections[si],names=[...paperAcceptNames(s)];
 if(names.length<2){s.acceptNames=names;paperGridJudges(s.grid).forEach(([r,c])=>{const cell=s.grid.cells[r][c];cell.judgeSets=[paperClone(cell.judge||[])]})}
 else paperAcceptSync(s);
 const from=s.acceptActive|0;
 paperGridJudges(s.grid).forEach(([r,c])=>{const cell=s.grid.cells[r][c];cell.judgeSets.push(paperClone(cell.judgeSets[from]||cell.judge||[]))});
 names.push(`第 ${names.length+1} 組`);s.acceptNames=names;s.acceptActive=names.length-1;paperAcceptSync(s);paperTouch();renderPaperEditor();paperEditAccept(si);
}
function paperAcceptRemove(si){
 const s=paperDraft.sections[si],names=paperAcceptNames(s);if(names.length<2)return;
 if(!confirm(`刪除「${names[s.acceptActive|0]}」？`))return;
 paperAcceptSync(s);const i=s.acceptActive|0;
 paperGridJudges(s.grid).forEach(([r,c])=>s.grid.cells[r][c].judgeSets.splice(i,1));
 s.acceptNames=names.filter((_,k)=>k!==i);s.acceptActive=Math.max(0,i-1);
 if(s.acceptNames.length<2){paperAcceptSync(s);paperGridJudges(s.grid).forEach(([r,c])=>{const cell=s.grid.cells[r][c];cell.judge=paperClone(cell.judgeSets?.[0]||cell.judge||[]);delete cell.judgeSets});delete s.acceptNames;delete s.acceptActive}
 else paperAcceptSync(s);
 paperTouch();renderPaperEditor();
}
function paperAcceptCard(d,tpl){
 const list=d.sections.map((s,si)=>({s,si})).filter(({s})=>s.grid&&paperGridJudges(s.grid).length);if(!list.length)return '';
 return `<section class="panel paper-card"><h3>允收標準</h3>${list.map(({s,si})=>{const lines=paperGridAccept(s.grid),names=paperAcceptNames(s),many=names.length>1,label=esc(s.title)||`表格 ${si+1}`;
  const pick=many?`<select class="paper-accept-pick" aria-label="${label} 允收標準" onchange="paperAcceptPick(${si},this.value)">${names.map((n,i)=>`<option value="${i}" ${i===(s.acceptActive|0)?'selected':''}>${esc(n)}</option>`).join('')}</select>`:'';
  const tools=tpl?`<button type="button" aria-label="設定 ${label} 的允收標準" onclick="paperEditAccept(${si})">設定允收標準</button><button type="button" onclick="paperAcceptAdd(${si})">＋ 新增一組</button>${many?`<button type="button" class="danger" onclick="paperAcceptRemove(${si})">刪除此組</button>`:''}`:'';
  return `<div class="paper-accept"><p>${esc(lines.join(' ; '))}</p>${pick}${tools}</div>`}).join('')}</section>`;
}
function paperGridRefOptions(g,list=[]){
 const opts=Array.from({length:g.cols},(_,c)=>[paperLetter(c),`${paperLetter(c)} ${paperGridColName(g,c)||'未命名'}`]);
 list.forEach(j=>{if(j.col&&!opts.some(([v])=>v===j.col))opts.push([j.col,j.col])});
 return opts;
}
const paperJudgeKey=j=>JSON.stringify([j.col,j.op,j.value??'',j.min??'',j.max??'',String(j.note||'').trim(),String(j.unit||'').trim()]);
const paperJudgeStrip=({row,...j})=>{if(!String(j.note||'').trim())delete j.note;if(!String(j.unit||'').trim())delete j.unit;return j};
function paperEditAccept(si){
 const g=paperDraft.sections[si].grid,js=paperGridJudges(g);if(!js.length)return;
 const items=[],seen=new Set();
 js.forEach(([r,c])=>(g.cells[r][c].judge||[]).forEach(j=>{
  const k=paperJudgeKey(j),all=js.every(([r2,c2])=>(g.cells[r2][c2].judge||[]).some(x=>paperJudgeKey(x)===k));
  if(!all)items.push({...paperClone(j),row:r+','+c});else if(!seen.has(k)){seen.add(k);items.push({...paperClone(j),row:'all'})}
 }));
 const rows=js.map(([r,c])=>{const name=paperGridRowName(g,r);return [r+','+c,`第 ${r+1} 列${name!==`第 ${r+1} 列`?`（${name}）`:''}${js.filter(([r2])=>r2===r).length>1?' '+paperLetter(c):''}`]});
 paperJudgeEdit={options:paperGridRefOptions(g,items),rows,list:items.length?items:[{col:'',row:'all',op:'range',min:'',max:''}]};
 const s=paperDraft.sections[si],names=paperAcceptNames(s),many=names.length>1;
 modal('允收標準',`${many?`<label class="field paper-accept-name">名稱<input id="paperAcceptName" value="${esc(names[s.acceptActive|0])}"></label>`:''}<div id="paperJudgeList"></div><button type="button" class="paper-add" onclick="paperJudgeAdd()">＋ 新增條件</button>`,()=>{
  const list=paperJudgeRead(),error=paperJudgeError(list);if(error)return toast(error);
  js.forEach(([r,c])=>g.cells[r][c].judge=list.filter(j=>j.row==='all'||j.row===r+','+c).map(j=>paperJudgeStrip({...j})));
  if(many){const i=s.acceptActive|0;js.forEach(([r,c])=>{const cell=g.cells[r][c];if(!Array.isArray(cell.judgeSets))cell.judgeSets=[];cell.judgeSets[i]=paperClone(cell.judge)});
   s.acceptNames=[...names];s.acceptNames[i]=$('paperAcceptName').value.trim()||`第 ${i+1} 組`;paperAcceptSync(s)}
  paperTouch();closeModal();renderPaperEditor();
 });
 paperJudgeRender();
}

// ---------- the table builder ----------
let paperGridState=null;
function paperOpenGrid(si){
 const s=paperDraft.sections[si];
 paperGridState={si,g:paperClone(s.grid||paperNewGrid()),sel:{ar:0,ac:0,r1:0,c1:0,r2:0,c2:0},dirty:!s.grid,editing:false,drag:false};
 document.getElementById('paperGridBuilder')?.remove();
 const el=document.createElement('div');el.id='paperGridBuilder';el.className='paper-grid-builder';el.setAttribute('role','dialog');el.setAttribute('aria-modal','true');el.setAttribute('aria-label','編輯表格');el.tabIndex=-1;
 document.body.appendChild(el);
 el.addEventListener('keydown',paperGridKey);
 el.addEventListener('mousedown',paperGridMouseDown);
 el.addEventListener('mouseover',paperGridMouseOver);
 el.addEventListener('dblclick',e=>{if(e.target.closest('td[data-r]'))paperGridEdit()});
 el.addEventListener('input',paperGridTyping);el.addEventListener('compositionstart',paperGridTyping);
 el.addEventListener('focusout',e=>{if(e.target.classList?.contains('pgb-inline')&&paperGridState?.editing)paperGridCommit(null)});
 document.addEventListener('mouseup',paperGridMouseUp);
 paperGridDraw();
}
function paperGridClose(){document.getElementById('paperGridBuilder')?.remove();document.removeEventListener('mouseup',paperGridMouseUp);paperGridState=null}
function paperGridCancel(){if(paperGridState?.dirty&&!confirm('放棄這次的表格變更？'))return;paperGridClose()}
function paperGridConfirm(){
 paperGridFlush();const st=paperGridState,g=st.g;
 for(let r=0;r<g.rows;r++)for(let c=0;c<g.cols;c++){
  if(paperCovered(g,r,c))continue;const cell=g.cells[r][c];
  if(cell.t==='calc'&&!paperFormulaOk(cell.formula)){st.sel={ar:r,ac:c,r1:r,c1:c,r2:r,c2:c};paperGridDraw();return toast(`${paperLetter(c)}${r+1} 的計算方式無法計算`)}
 }
 g.cells.forEach(row=>row.forEach(cell=>{if(cell.t!=='calc'){delete cell.formula;delete cell.format}if(cell.t!=='judge'){delete cell.judge;delete cell.judgeSets}if(cell.t==='calc'||cell.t==='judge')delete cell.v;if(cell.t==='calc')cell.formula=paperCleanFormula(cell.formula)}));
 paperDraft.sections[st.si].grid=g;paperAcceptSync(paperDraft.sections[st.si]);paperTouch();paperGridClose();renderPaperEditor();
}
function paperGridChanged(){paperGridState.dirty=true;paperGridDraw()}
// Grow a selection until no merged cell sticks out of it, as a spreadsheet does.
function paperGridNorm(g,sel){
 let {r1,c1,r2,c2}=sel;[r1,r2]=[Math.min(r1,r2),Math.max(r1,r2)];[c1,c2]=[Math.min(c1,c2),Math.max(c1,c2)];
 for(let changed=true;changed;){changed=false;for(const m of g.merges){
  if(m.r<=r2&&m.r+m.rs-1>=r1&&m.c<=c2&&m.c+m.cs-1>=c1){const nr1=Math.min(r1,m.r),nr2=Math.max(r2,m.r+m.rs-1),nc1=Math.min(c1,m.c),nc2=Math.max(c2,m.c+m.cs-1);
   if(nr1!==r1||nr2!==r2||nc1!==c1||nc2!==c2){[r1,r2,c1,c2]=[nr1,nr2,nc1,nc2];changed=true}}}}
 return {...sel,r1,c1,r2,c2};
}
function paperGridSelect(ar,ac,er=ar,ec=ac){const g=paperGridState.g;[ar,ac]=paperAnchor(g,ar,ac);paperGridState.sel=paperGridNorm(g,{ar,ac,r1:ar,c1:ac,r2:er,c2:ec});paperGridDraw()}
function paperGridDraw(){
 const el=document.getElementById('paperGridBuilder'),st=paperGridState;if(!el||!st)return;
 const g=st.g,sel=st.sel,active=g.cells[sel.ar][sel.ac],anchors=paperAnchors(g,sel),types=new Set(anchors.map(([r,c])=>g.cells[r][c].t));
 const one=types.size===1?[...types][0]:'',addr=`${paperLetter(sel.c1)}${sel.r1+1}${sel.r2>sel.r1||sel.c2>sel.c1?`:${paperLetter(sel.c2)}${sel.r2+1}`:''}`;
 const btn=(act,label,extra='')=>`<button type="button" data-act="${act}" ${extra}>${label}</button>`;
 const aligns=new Set(anchors.map(([r,c])=>paperCellAlign(g.cells[r][c])));
 const same=(from,to,f)=>{const v=new Set();for(let i=from;i<=to;i++)v.add(f(i));return v.size===1?[...v][0]:''};
 const sizeW=same(sel.c1,sel.c2,c=>Math.round(paperColWeight(g,c)*PAPER_COL_UNIT)),sizeH=same(sel.r1,sel.r2,r=>paperRowH(g,r));
 let props='';
 if(one==='label'||one==='input')props=`<label class="pgb-field pgb-grow"><input id="pgbText" aria-label="${one==='label'?'內容':'預設值'}"${one==='input'?' placeholder="預設值"':''} value="${esc(active.v||'')}"  oninput="paperGridValue(this.value)" onkeydown="if(event.key==='Enter'){event.preventDefault();paperGridDraw()}"></label>`;
 else if(one==='calc')props=`<label class="pgb-field pgb-grow"><input id="pgbFormula" aria-label="計算方式" value="${esc(active.formula||'')}" placeholder="(D+F+H)/3" onchange="paperGridFormula(this.value)" onkeydown="if(event.key==='Enter'){event.preventDefault();this.blur()}"></label>
  <label class="pgb-field"><select aria-label="數字格式" onchange="paperGridSetAll('format',this.value)">${PAPER_FORMATS.map(([k,l])=>`<option value="${k}" ${paperFormatChoice(active.format)===k?'selected':''}>${l}</option>`).join('')}</select></label>`;

 else props='';
 const cellHtml=(r,c)=>{
  const cell=g.cells[r][c],on=r>=sel.r1&&r<=sel.r2&&c>=sel.c1&&c<=sel.c2,isActive=r===sel.ar&&c===sel.ac;
  const typing=isActive&&(cell.t==='label'||cell.t==='input')?`<input class="pgb-inline" aria-label="${paperLetter(c)}${r+1} 內容" autocomplete="off">`:'';
  const body=cell.t==='label'?esc(cell.v||''):cell.t==='input'?(cell.v?esc(cell.v):'<span class="pg-ph">輸入</span>')
   :cell.t==='calc'?`<span class="pg-ph">＝${esc(cell.formula||'未設定')}</span>`:cell.t==='seq'?'<span class="pg-ph">序號</span>':`<span class="pg-ph">判定${cell.judge?.length?`（${cell.judge.length}）`:''}</span>`;
  return `<td data-r="${r}" data-c="${c}"${paperGridSpan(g,r,c)} class="pgb-cell pg-${cell.t}${on?' is-selected':''}${isActive?' is-active':''}" style="text-align:${paperCellAlign(cell)}">${body}${typing}</td>`;
 };
 const prev=el.querySelector('.pgb-sheet'),keep=prev?[prev.scrollLeft,prev.scrollTop]:null;
 el.innerHTML=`<div class="pgb-panel">
 <div class="pgb-head"><h2>編輯表格</h2><span class="pgb-size">${g.rows} 列 × ${g.cols} 欄</span><span class="spacer"></span><button type="button" onclick="paperGridCancel()">取消</button><button type="button" class="primary" onclick="paperGridConfirm()">確認</button></div>
 <div class="pgb-ribbon" onclick="const b=event.target.closest('[data-act]');if(b)paperGridAct(b.dataset.act)">
  <div class="pgb-group"><span class="pgb-label">列</span><div class="pgb-buttons">${btn('rowAbove','上方插入')}${btn('rowBelow','下方插入')}${btn('rowDel','刪除列')}</div></div>
  <div class="pgb-group"><span class="pgb-label">欄</span><div class="pgb-buttons">${btn('colLeft','左方插入')}${btn('colRight','右方插入')}${btn('colDel','刪除欄')}</div></div>
  <div class="pgb-group"><span class="pgb-label">儲存格</span><div class="pgb-buttons">${btn('merge','合併')}${btn('split','拆分')}</div></div>
  <div class="pgb-group"><span class="pgb-label">大小</span><div class="pgb-buttons pgb-size-fields"><label>寬<input type="number" min="${Math.round(PAPER_COL_MIN*PAPER_COL_UNIT)}" max="600" step="1" value="${sizeW}" oninput="paperGridSizePreview('w',this.value)" onchange="paperGridSize('w',this.value)" onkeydown="if(event.key==='Enter')this.blur()"></label><label>高<input type="number" min="20" max="200" step="1" value="${sizeH}" oninput="paperGridSizePreview('h',this.value)" onchange="paperGridSize('h',this.value)" onkeydown="if(event.key==='Enter')this.blur()"></label></div></div>
  <div class="pgb-group"><span class="pgb-label">對齊</span><div class="pgb-buttons">${[['left','靠左'],['center','置中'],['right','靠右']].map(([k,l])=>btn('align-'+k,l,`aria-pressed="${aligns.size===1&&aligns.has(k)}"`)).join('')}</div></div>
  <div class="pgb-group"><span class="pgb-label">類型</span><div class="pgb-buttons pgb-types"><select aria-label="類型" onchange="paperGridAct('type-'+this.value)">${one?'':'<option value="" selected hidden></option>'}${PAPER_CELL_TYPES.map(([k,l])=>`<option value="${k}" ${one===k?'selected':''}>${l}</option>`).join('')}</select></div></div>
 </div>
 <div class="pgb-props"><span class="pgb-addr">${addr}</span>${props}</div>
 <div class="pgb-sheet"><table class="pgb-table"><colgroup><col style="width:40px">${Array.from({length:g.cols},(_,c)=>`<col style="width:${Math.round(paperColWeight(g,c)*PAPER_COL_UNIT)}px">`).join('')}</colgroup><thead><tr><th class="pgb-corner"></th>${Array.from({length:g.cols},(_,c)=>`<th data-col="${c}" class="${c>=sel.c1&&c<=sel.c2?'is-on':''}">${paperLetter(c)}<span class="pgb-col-resize" data-resize="${c}" aria-hidden="true"></span></th>`).join('')}</tr></thead>
 <tbody>${Array.from({length:g.rows},(_,r)=>`<tr${paperRowStyle(g,r)}><th data-row="${r}" class="${r>=sel.r1&&r<=sel.r2?'is-on':''}">${r+1}</th>${Array.from({length:g.cols},(_,c)=>paperCovered(g,r,c)?'':cellHtml(r,c)).join('')}</tr>`).join('')}</tbody></table></div>
 </div>`;
 // Keep the keyboard on the grid: the active cell's typing box, or the builder itself for calculated and judged cells.
 if(!el.contains(document.activeElement)||document.activeElement===el||document.activeElement.classList.contains('pgb-inline'))(el.querySelector('.pgb-inline')||el).focus({preventScroll:true});
 // The sheet stays where it was scrolled; only moving with the keyboard brings the active cell into view.
 const sheet=el.querySelector('.pgb-sheet');if(keep&&sheet){sheet.scrollLeft=keep[0];sheet.scrollTop=keep[1]}
 if(st.reveal){st.reveal=false;el.querySelector('td.is-active')?.scrollIntoView({block:'nearest',inline:'nearest'})}
}
function paperGridValue(value){
 const st=paperGridState,cell=st.g.cells[st.sel.ar][st.sel.ac];cell.v=value;st.dirty=true;
 const td=document.querySelector(`#paperGridBuilder td[data-r="${st.sel.ar}"][data-c="${st.sel.ac}"]`),box=td?.querySelector('.pgb-inline');
 if(td){td.innerHTML=cell.t==='label'?esc(value):value?esc(value):'<span class="pg-ph">輸入</span>';if(box)td.appendChild(box)}
}
function paperGridFormula(value){paperGridSetAll('formula',paperCleanFormula(value))}
function paperGridSetAll(key,value){const st=paperGridState;paperAnchors(st.g,st.sel).forEach(([r,c])=>{const cell=st.g.cells[r][c];if(cell.t==='calc')cell[key]=value});paperGridChanged()}
// Typing on a selected cell replaces its text, as in a spreadsheet; Enter, F2 or a double-click edit the text that is there.
function paperGridTyping(e){
 const st=paperGridState;if(!st||st.editing||!e.target.classList?.contains('pgb-inline'))return;
 st.editing=true;e.target.classList.add('is-on');
}
function paperGridEdit(){
 const st=paperGridState,cell=st.g.cells[st.sel.ar][st.sel.ac];
 if(cell.t==='calc'){document.getElementById('pgbFormula')?.focus();return}
 const box=document.querySelector('#paperGridBuilder .pgb-inline');if(!box)return;
 st.editing=true;box.value=String(cell.v||'');box.classList.add('is-on');box.focus();box.setSelectionRange(box.value.length,box.value.length);
}
// Write the typed text into the cell; move is [rows, cols] to step afterwards, or null to stay.
function paperGridCommit(move){
 const st=paperGridState,box=document.querySelector('#paperGridBuilder .pgb-inline');if(!st.editing||!box)return;
 st.editing=false;const {ar:r,ac:c}=st.sel,cell=st.g.cells[r][c],value=box.value;
 if(String(cell.v||'')!==value){cell.v=value;st.dirty=true}
 if(move){const g=st.g,m=paperMergeAt(g,r,c);paperGridSelect(Math.min(g.rows-1,(m&&move[0]?m.r+m.rs-1:r)+move[0]),Math.min(g.cols-1,(m&&move[1]?m.c+m.cs-1:c)+move[1]));return}
 // Without moving, update the cell in place so whatever took the focus is not redrawn away.
 box.value='';box.classList.remove('is-on');
 const td=box.closest('td');td.replaceChildren();td.insertAdjacentHTML('afterbegin',cell.t==='label'?esc(value):value?esc(value):'<span class="pg-ph">輸入</span>');td.appendChild(box);
 const field=document.getElementById('pgbText');if(field&&document.activeElement!==field)field.value=value;
}
function paperGridFlush(){if(paperGridState?.editing)paperGridCommit(null)}
function paperGridMouseDown(e){
 const st=paperGridState;if(!st||e.button!==0)return;
 const td=e.target.closest('td[data-r]'),colHead=e.target.closest('th[data-col]'),rowHead=e.target.closest('th[data-row]');
 if(e.target.closest('.pgb-ribbon button,.pgb-head button'))e.preventDefault();
 if(e.target.closest('.pgb-inline.is-on'))return;
 const grip=e.target.closest('[data-resize]');
 if(grip){e.preventDefault();paperGridFlush();const c=+grip.dataset.resize;
  if(e.detail===2){if(st.g.widths){st.g.widths[c]=1;paperGridChanged()}return}
  const col=grip.closest('table').querySelectorAll('col')[c+1],x0=e.clientX,w0=paperColWeight(st.g,c)*PAPER_COL_UNIT;
  const move=ev=>{const w=Math.max(PAPER_COL_MIN*PAPER_COL_UNIT,w0+(ev.clientX-x0)/(typeof uiZoom==='function'?uiZoom():uiZoom||1));col.style.width=Math.round(w)+'px';st.resizeTo=w};
  const up=()=>{document.removeEventListener('mousemove',move);document.removeEventListener('mouseup',up);
   if(st.resizeTo){const g=st.g;g.widths=Array.from({length:g.cols},(_,cc)=>paperColWeight(g,cc));g.widths[c]=Math.round(st.resizeTo/PAPER_COL_UNIT*100)/100;st.resizeTo=0;paperGridChanged()}};
  document.addEventListener('mousemove',move);document.addEventListener('mouseup',up);return}
 if(td||colHead||rowHead)paperGridFlush();
 if(td){e.preventDefault();const r=+td.dataset.r,c=+td.dataset.c;if(e.shiftKey)paperGridSelectRange(r,c);else{paperGridSelect(r,c);st.drag=true}}
 else if(colHead){e.preventDefault();const c=+colHead.dataset.col;st.sel=paperGridNorm(st.g,{ar:0,ac:c,r1:0,c1:e.shiftKey?st.sel.c1:c,r2:st.g.rows-1,c2:c});paperGridDraw()}
 else if(rowHead){e.preventDefault();const r=+rowHead.dataset.row;st.sel=paperGridNorm(st.g,{ar:r,ac:0,r1:e.shiftKey?st.sel.r1:r,c1:0,r2:r,c2:st.g.cols-1});paperGridDraw()}
}
function paperGridSelectRange(r,c){const st=paperGridState,old=JSON.stringify(st.sel);st.sel=paperGridNorm(st.g,{ar:st.sel.ar,ac:st.sel.ac,r1:st.sel.ar,c1:st.sel.ac,r2:r,c2:c,er:r,ec:c});if(JSON.stringify(st.sel)!==old)paperGridDraw()}
function paperGridMouseOver(e){const st=paperGridState;if(!st?.drag)return;const td=e.target.closest('td[data-r]');if(td)paperGridSelectRange(+td.dataset.r,+td.dataset.c)}
function paperGridMouseUp(){if(paperGridState)paperGridState.drag=false}
function paperGridKey(e){
 const st=paperGridState;if(!st||document.getElementById('dialog')?.open)return;
 if(e.target.closest('input,select,textarea')&&!e.target.classList.contains('pgb-inline'))return;
 if(e.isComposing||e.keyCode===229)return;
 st.reveal=true;
 if(st.editing){
  if(e.key==='Enter'||e.key==='Tab'){e.preventDefault();paperGridCommit(e.key==='Tab'?[0,e.shiftKey?-1:1]:[e.shiftKey?-1:1,0])}
  else if(e.key==='Escape'){e.preventDefault();st.editing=false;paperGridDraw()}
  return;
 }
 if(e.key==='Escape'){e.preventDefault();return paperGridCancel()}
 if(e.key==='Tab'){e.preventDefault();const m=paperMergeAt(st.g,st.sel.ar,st.sel.ac);return paperGridSelect(st.sel.ar,Math.max(0,Math.min(st.g.cols-1,e.shiftKey?st.sel.ac-1:(m?m.c+m.cs:st.sel.ac+1))))}
 const g=st.g,sel=st.sel,moves={ArrowUp:[-1,0],ArrowDown:[1,0],ArrowLeft:[0,-1],ArrowRight:[0,1]};
 if(moves[e.key]){e.preventDefault();const [dr,dc]=moves[e.key];
  if(e.shiftKey){const er=sel.er??sel.ar,ec=sel.ec??sel.ac;paperGridSelectRange(Math.max(0,Math.min(g.rows-1,er+dr)),Math.max(0,Math.min(g.cols-1,ec+dc)));return}
  const m=paperMergeAt(g,sel.ar,sel.ac),r=dr>0&&m?m.r+m.rs:sel.ar+dr,c=dc>0&&m?m.c+m.cs:sel.ac+dc;
  paperGridSelect(Math.max(0,Math.min(g.rows-1,r)),Math.max(0,Math.min(g.cols-1,c)));return}
 if(e.key==='Enter'||e.key==='F2'){e.preventDefault();paperGridEdit();return}
 if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();paperAnchors(g,sel).forEach(([r,c])=>{const cell=g.cells[r][c];if(cell.t==='label'||cell.t==='input')cell.v=''});paperGridChanged();return}
}
// Row and column changes keep merges and fixed references (D3) pointing at the same cells.
function paperGridShiftRefs(g,fn){
 const shift=ref=>{const p=paperParseRef(ref);if(!p)return ref;const n=fn(p);return n?paperLetter(n.c)+(n.r==null?'':n.r+1):ref};
 g.cells.forEach(row=>row.forEach(cell=>{
  if(cell.formula)cell.formula=paperCleanFormula(cell.formula).replace(/[A-Z]\d*/g,shift);
  if(cell.judge)cell.judge.forEach(j=>j.col=shift(j.col));
  if(cell.judgeSets)cell.judgeSets.forEach(list=>(list||[]).forEach(j=>j.col=shift(j.col)));
 }));
}
// While a size is typed the sheet follows at once; the value is kept when the field is left or Enter is pressed.
function paperGridSizePreview(kind,value){
 const st=paperGridState,sel=st.sel,v=Number(value),table=document.querySelector('#paperGridBuilder .pgb-table');if(!table||!Number.isFinite(v)||v<=0)return;
 if(kind==='w'){const cols=table.querySelectorAll('col'),w=Math.max(PAPER_COL_MIN*PAPER_COL_UNIT,Math.min(600,v));for(let c=sel.c1;c<=sel.c2;c++)if(cols[c+1])cols[c+1].style.width=Math.round(w)+'px'}
 else{const rows=table.querySelectorAll('tbody tr'),h=Math.max(20,Math.min(200,v));for(let r=sel.r1;r<=sel.r2;r++)if(rows[r])rows[r].style.height=h+'px'}
}
function paperGridSize(kind,value){
 const st=paperGridState,g=st.g,sel=st.sel,v=Number(value);if(!Number.isFinite(v)||v<=0)return paperGridDraw();
 if(kind==='w'){g.widths=Array.from({length:g.cols},(_,c)=>paperColWeight(g,c));const w=Math.max(PAPER_COL_MIN,Math.min(600,v)/PAPER_COL_UNIT);for(let c=sel.c1;c<=sel.c2;c++)g.widths[c]=Math.round(w*100)/100}
 else{g.heights=Array.from({length:g.rows},(_,r)=>g.heights?.[r]||0);const h=Math.round(Math.max(20,Math.min(200,v)));for(let r=sel.r1;r<=sel.r2;r++)g.heights[r]=h===PAPER_ROW_H?0:h}
 // Only the sheet changes, so moving from 寬 to 高 keeps the field just clicked.
 st.dirty=true;paperGridSizePreview(kind,value);
}
function paperGridAct(act){
 paperGridFlush();const st=paperGridState,g=st.g,sel=st.sel,anchors=paperAnchors(g,sel);
 st.dirty=true;
 const insertRow=at=>{if(g.rows>=PAPER_GRID_MAX_ROWS)return toast(`最多 ${PAPER_GRID_MAX_ROWS} 列`);
  const proto=g.cells[Math.min(at,g.rows-1)]||[];g.cells.splice(at,0,Array.from({length:g.cols},(_,c)=>paperBlankCell(proto[c]?.t==='label'?'label':'input')));g.rows++;if(g.heights)g.heights.splice(at,0,0);
  g.merges.forEach(m=>{if(m.r>=at)m.r++;else if(at<m.r+m.rs)m.rs++});paperGridShiftRefs(g,p=>p.r!=null&&p.r>=at?{...p,r:p.r+1}:p);return true};
 const insertCol=at=>{if(g.cols>=PAPER_GRID_MAX_COLS)return toast(`最多 ${PAPER_GRID_MAX_COLS} 欄`);
  g.cells.forEach(row=>row.splice(at,0,paperBlankCell(row[Math.min(at,row.length-1)]?.t==='label'?'label':'input')));g.cols++;if(g.widths)g.widths.splice(at,0,1);
  g.merges.forEach(m=>{if(m.c>=at)m.c++;else if(at<m.c+m.cs)m.cs++});paperGridShiftRefs(g,p=>p.c>=at?{...p,c:p.c+1}:p);return true};
 const dropMerges=()=>{g.merges=g.merges.filter(m=>m.rs>0&&m.cs>0&&(m.rs>1||m.cs>1))};
 if(act==='rowAbove'){if(insertRow(sel.r1)===true)paperGridSelect(sel.r1,sel.ac);return}
 if(act==='rowBelow'){if(insertRow(sel.r2+1)===true)paperGridSelect(sel.r2+1,sel.ac);return}
 if(act==='colLeft'){if(insertCol(sel.c1)===true)paperGridSelect(sel.ar,sel.c1);return}
 if(act==='colRight'){if(insertCol(sel.c2+1)===true)paperGridSelect(sel.ar,sel.c2+1);return}
 if(act==='rowDel'){const n=sel.r2-sel.r1+1;if(n>=g.rows)return toast('至少保留一列');
  g.cells.splice(sel.r1,n);g.rows-=n;if(g.heights)g.heights.splice(sel.r1,n);
  g.merges.forEach(m=>{const end=m.r+m.rs-1,lo=Math.max(m.r,sel.r1),hi=Math.min(end,sel.r2),cut=hi>=lo?hi-lo+1:0;m.rs-=cut;if(m.r>sel.r2)m.r-=n;else if(m.r>=sel.r1)m.r=sel.r1});dropMerges();
  paperGridShiftRefs(g,p=>p.r!=null&&p.r>sel.r2?{...p,r:p.r-n}:p);paperGridSelect(Math.min(sel.r1,g.rows-1),0);st.dirty=true;return}
 if(act==='colDel'){const n=sel.c2-sel.c1+1;if(n>=g.cols)return toast('至少保留一欄');
  g.cells.forEach(row=>row.splice(sel.c1,n));g.cols-=n;if(g.widths)g.widths.splice(sel.c1,n);
  g.merges.forEach(m=>{const end=m.c+m.cs-1,lo=Math.max(m.c,sel.c1),hi=Math.min(end,sel.c2),cut=hi>=lo?hi-lo+1:0;m.cs-=cut;if(m.c>sel.c2)m.c-=n;else if(m.c>=sel.c1)m.c=sel.c1});dropMerges();
  paperGridShiftRefs(g,p=>p.c>sel.c2?{...p,c:p.c-n}:p);paperGridSelect(0,Math.min(sel.c1,g.cols-1));st.dirty=true;return}
 if(act==='merge'){if(sel.r1===sel.r2&&sel.c1===sel.c2)return toast('請先選取兩格以上');
  g.merges=g.merges.filter(m=>!(m.r>=sel.r1&&m.r+m.rs-1<=sel.r2&&m.c>=sel.c1&&m.c+m.cs-1<=sel.c2));
  for(let r=sel.r1;r<=sel.r2;r++)for(let c=sel.c1;c<=sel.c2;c++)if(r!==sel.r1||c!==sel.c1)g.cells[r][c]=paperBlankCell(g.cells[sel.r1][sel.c1].t==='label'?'label':'input');
  g.merges.push({r:sel.r1,c:sel.c1,rs:sel.r2-sel.r1+1,cs:sel.c2-sel.c1+1});st.sel={...sel,ar:sel.r1,ac:sel.c1};return paperGridChanged()}
 if(act==='split'){const before=g.merges.length;g.merges=g.merges.filter(m=>!(m.r<=sel.r2&&m.r+m.rs-1>=sel.r1&&m.c<=sel.c2&&m.c+m.cs-1>=sel.c1));if(before===g.merges.length)return toast('選取範圍沒有合併的格子');return paperGridChanged()}
 if(act.startsWith('align-')){const a=act.slice(6);anchors.forEach(([r,c])=>g.cells[r][c].align=a);return paperGridChanged()}
 if(act.startsWith('type-')){const t=act.slice(5);anchors.forEach(([r,c])=>{const cell=g.cells[r][c];cell.t=t;if(t==='calc'&&cell.formula==null){cell.formula='';cell.format=PAPER_DEFAULT_FORMAT}if(t==='judge'&&!cell.judge)cell.judge=[]});
  paperGridChanged();if(t==='calc')document.getElementById('pgbFormula')?.focus();return}
}
