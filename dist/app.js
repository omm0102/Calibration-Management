'use strict';
// Whole-page proportional scaling: on desktop the UI is laid out at 1920x1080 and zoomed to fit the window, so pages never scroll.
const UI_BASE_WIDTH=1920,UI_BASE_HEIGHT=1080,UI_MIN_ZOOM=.5;
let uiZoom=1;
function applyUiZoom(){const zoom=innerWidth>1100?Math.max(UI_MIN_ZOOM,Math.min(1,innerWidth/UI_BASE_WIDTH,innerHeight/UI_BASE_HEIGHT)):1;uiZoom=Math.round(zoom*1000)/1000;document.documentElement.style.setProperty('--ui-zoom',uiZoom)}
applyUiZoom();addEventListener('resize',applyUiZoom);
// Element rectangles in layout (unzoomed) pixels, for sizes and positions written back into styles.
Element.prototype.uiRect=function(){const r=this.getBoundingClientRect();return new DOMRect(r.x/uiZoom,r.y/uiZoom,r.width/uiZoom,r.height/uiZoom)};
const uiViewW=()=>innerWidth/uiZoom,uiViewH=()=>innerHeight/uiZoom;
const $=id=>document.getElementById(id), esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const iso=d=>new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,10), today=()=>iso(new Date()), add=(s,n)=>{let d=new Date(s+'T12:00:00');d.setDate(d.getDate()+n);return iso(d)}, uid=()=>Array.from(crypto.getRandomValues(new Uint8Array(16)),x=>x.toString(16).padStart(2,'0')).join('');
const KEY='aming-calibration-demo-v1';let page='dashboard',month=today().slice(0,7),tab='內校',query='',status='all',offset=0,calendarMonth='',selectedWeek=false;
const nav=[['',[['dashboard','總覽儀表板','▦'],['calendar','行事曆','▦'],['registry','設備管理清冊','▤'],['report','設備管理月報','▧']]],['外校管理',[['external','外校進度','◷'],['vendors','外校廠商資訊','▤'],['reminders','設備校驗通知','']]],['內校管理',[['internal','內校排程','◴'],['internalPaper','內校紙本報告',''],['cleanroom','無塵室平面圖','']]],['其他功能',[['settings','設定','']]]];
const SAMPLE_VERSION='real-20261022';
function seed(){
 const rows=structuredClone(CALIBRATION_SAMPLE).map(r=>({...r,key:uid()}));
 return{version:1,rows,manual:[],events:{},quotes:{},reports:{},settings:{sampleDatasetVersion:SAMPLE_VERSION,importColumns:[...CALIBRATION_SAMPLE_COLUMNS]},imports:[{file:'量測監控設備清冊 (1).xlsx',months:[...new Set(rows.map(r=>r.month))],count:rows.length,at:new Date().toLocaleString('zh-TW')}]};
}
function legacyDemoEquipment(r){
 const i=Number(String(r.asset).replace('FA-',''))-2001;
 if(!Number.isInteger(i)||i<0||i>=28||!['2026-09','2026-10','2026-11'].includes(r.month))return false;
 const id=(i<18?'A-'+String(1+Math.floor(i/3)).padStart(2,'0'):'E-'+String(1+Math.floor((i-18)/2)).padStart(2,'0'))+'-'+String(i%3+1).padStart(3,'0');
 return r.id===id&&r.name===['數位游標卡尺','外徑分厘卡','千分表','高度規','花崗岩平台','溫濕度計','壓力錶'][i%7]&&!Object.keys(r.extra||{}).length;
}
function migrateSampleData(){
 if(db.settings.sampleDatasetVersion===SAMPLE_VERSION)return;
 const archiveKey=KEY+'-before-real-sample-v1';
 if(!localStorage.getItem(archiveKey))localStorage.setItem(archiveKey,JSON.stringify(db));
 if(!db.imports.length){
  const removed=new Set(db.rows.filter(legacyDemoEquipment).map(r=>r.key));
  db.rows=db.rows.filter(r=>!removed.has(r.key));
  const existing=new Set(db.rows.map(r=>r.month+'|'+r.id));
  const sample=seed();db.rows.push(...sample.rows.filter(r=>!existing.has(r.month+'|'+r.id)));
  for(const [id,state]of Object.entries(db.events))if(state.signature?.split(',').some(key=>removed.has(key)))delete db.events[id];
  for(const [m,values]of Object.entries({'2026-10':{'亞諾士':12500,'昭俐科技':8600},'2026-09':{'亞諾士':14300,'昭俐科技':7200}})){
   for(const [vendor,value]of Object.entries(values))if(db.quotes[m]?.[vendor]===value)delete db.quotes[m][vendor];
  }
  db.imports=sample.imports;
 }
 db.manual=db.manual.filter(e=>!((e.name==='確認報價'&&e.note==='與廠商確認本月外校報價')||(e.name==='核對設備資料'&&!e.start&&!e.note)));
 db.settings.sampleDatasetVersion=SAMPLE_VERSION;
}
let db;try{db=JSON.parse(localStorage.getItem(KEY))||seed()}catch{db=seed()};if(!db.rows)db=seed();
migrateSampleData();
normalizeExternalStages();
function normalizeExternalStages(){
 for(const r of db.rows)if(r.type==='外校'&&r.mode==='寄出'&&r.date)r.shippedDate=r.date;
 for(const r of db.rows)if(r.type==='外校'&&(r.mode||'收件')==='收件'){r.receiptDate=r.date||''}
 for(const r of db.rows)if(r.type==='外校'&&r.externalStageVersion!==2){
  if(r.p.length<6){const old=r.p;r.p=[!!old[0],!!old[1],!!old[2],false,!!old[3],!!old[4]]}
  r.externalStageVersion=2;
 }
 for(const r of db.rows)if(['外校','遊校'].includes(r.type)){
  const last=r.type==='外校'?5:3;
  if(r.calibrationCompletionVersion!==1){if(!r.calibrationDate&&r.p[last]&&r.completed)r.calibrationDate=r.completed;r.calibrationCompletionVersion=1}
  r.p[last]=!!r.calibrationDate;r.completed=r.calibrationDate||'';
 }
}
function monthlyFilterMemory(key=month){
 db.settings.monthFilterMemory??={};
 return db.settings.monthFilterMemory[key]??={registryFilters:{},registrySearches:{},registrySortKey:'id',registrySortDir:1};
}
function initializeMonthlyFilters(){
 if(!db.settings.monthFilterMemory){
  const state=monthlyFilterMemory();
  Object.assign(state,{registryFilters:db.settings.registryFilters||{},registrySearches:db.settings.registrySearches||{}});
 }
}
initializeMonthlyFilters();
let filterMemoryMonth=month;
function saveMonthlyFilters(){
 const state=monthlyFilterMemory(filterMemoryMonth);
 Object.assign(state,{registryFilters,registrySortKey:sortKey,registrySortDir:sortDir});
}
function loadMonthlyFilters(){
 const state=monthlyFilterMemory();filterMemoryMonth=month;
 registryFilters=state.registryFilters;
 sortKey=state.registrySortKey;sortDir=state.registrySortDir;
 query=page==='registry'?(state.registrySearches[tab]||''):page==='internal'?(state.internalSearch||''):'';
}
// Motion helpers (see DESIGN.md「動態」): skipped when the system asks for reduced motion.
const reducedMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const MOTION_EASE='cubic-bezier(.22,1,.36,1)';
// A field that failed validation takes focus and shakes once (restarts cleanly if it fails again).
function flagInvalid(field){
 if(!field)return;field.focus();
 if(reducedMotion())return;
 field.classList.remove('is-shaking');void field.offsetWidth;field.classList.add('is-shaking');
 field.addEventListener('animationend',()=>field.classList.remove('is-shaking'),{once:true});
}
// Follow-up rows: a new row opens from its slot; a removed row fades, then its slot folds.
function followUpRow(id){return document.querySelector(`.dashboard-follow-up li[data-event-id="${CSS.escape(id)}"]`)}
function rowSlot(row){const style=getComputedStyle(row);return {height:row.offsetHeight+'px',minHeight:style.minHeight,paddingTop:style.paddingTop,paddingBottom:style.paddingBottom,marginBottom:'0px'}}
function rowFolded(row){return {height:'0px',minHeight:'0px',paddingTop:'0px',paddingBottom:'0px',marginBottom:-(parseFloat(getComputedStyle(row.parentElement).rowGap)||0)+'px'}}
function animateRowIn(id){
 const row=followUpRow(id);if(!row||reducedMotion())return;
 row.style.overflow='hidden';
 row.animate([{...rowFolded(row),opacity:0,translate:'0 -4px'},{...rowSlot(row),opacity:1,translate:'0 0'}],{duration:250,easing:MOTION_EASE})
  .finished.finally(()=>row.style.overflow='');
}
async function animateRowOut(row){
 if(!row||reducedMotion())return;
 row.style.pointerEvents='none';
 await row.animate([{opacity:1},{opacity:0}],{duration:150,easing:MOTION_EASE,fill:'forwards'}).finished;
 row.style.overflow='hidden';
 await row.animate([rowSlot(row),rowFolded(row)],{duration:200,easing:MOTION_EASE,fill:'forwards'}).finished;
}
// Page changes: the new page's content rises 6px into place while fading in (the dashboard has its own card entrance instead).
function enterPage(){
 if(reducedMotion())return;
 $('content').animate([{opacity:0,translate:'0 6px'},{opacity:1,translate:'0 0'}],{duration:250,easing:MOTION_EASE});
}
// Busy buttons: while a click waits on loading, the label is hidden and a spinning broken ring takes its place (no waiting text).
let pressedButton=null;
document.addEventListener('click',event=>{pressedButton=event.target.closest?.('button')||null},true);
// The ring waits BUSY_DELAY_MS so quick work shows none, and once shown stays at least BUSY_MIN_MS so it never flashes.
const BUSY_DELAY_MS=300,BUSY_MIN_MS=500,busyState=new WeakMap();
function setButtonBusy(button,on){
 if(!button)return;
 if(on){
  if(busyState.has(button))return;
  const state={disabled:button.disabled,html:null,shownAt:0};
  busyState.set(button,state);button.disabled=true;button.classList.add('is-pending');button.setAttribute('aria-busy','true');
  state.timer=setTimeout(()=>{
   state.html=button.innerHTML;state.shownAt=performance.now();
   button.innerHTML=`<span class="busy-label">${button.innerHTML}</span><svg class="busy-ring" viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8"/></svg>`;
   button.classList.add('is-busy');
  },BUSY_DELAY_MS);
  return;
 }
 const state=busyState.get(button);if(!state)return;
 clearTimeout(state.timer);
 const finish=()=>{
  busyState.delete(button);
  if(state.html!==null)button.innerHTML=state.html;
  button.disabled=state.disabled;button.classList.remove('is-busy','is-pending');button.removeAttribute('aria-busy');
 };
 const left=state.html===null?0:BUSY_MIN_MS-(performance.now()-state.shownAt);
 return left>0?new Promise(resolve=>setTimeout(()=>{finish();resolve()},left)):finish();
}
async function withButtonBusy(task,button=pressedButton){setButtonBusy(button,true);try{return await task()}finally{await setButtonBusy(button,false)}}
function persist(){if(window.Cloud)Cloud.persistData(db);else localStorage.setItem(KEY,JSON.stringify(db))}function save(){persist();render()}// Toast styled like a detached field status: tinted box, status glyph, then the message. The tone is read from the wording unless given.
const TOAST_ICONS={
 success:'<circle cx="12" cy="12" r="9"/><path d="m8 12.5 2.8 2.8L16.5 9.5"/>',
 warning:'<path d="M12 3.5 21.5 20h-19z"/><path d="M12 10v4.5M12 17.2v.3"/>',
 error:'<circle cx="12" cy="12" r="9"/><path d="m9 9 6 6M15 9l-6 6"/>'
};
function toastType(t){t=String(t);return /失敗|無法|錯誤|衝突|阻擋|重複/.test(t)?'error':/請|不可|不得|須|必填|超出|已有|已存在|沒有|尚未|僅供|需要|部分|已設定/.test(t)?'warning':'success'}
let toastTimer=0;
function toast(t,type=toastType(t)){const box=$('toast');box.className='toast-'+type;box.setAttribute('role',type==='error'?'alert':'status');box.innerHTML=`<svg class="toast-icon" viewBox="0 0 24 24" aria-hidden="true">${TOAST_ICONS[type]}</svg><span>${esc(t)}</span>`;void box.offsetWidth;box.classList.add('visible');clearTimeout(toastTimer);toastTimer=setTimeout(()=>box.classList.remove('visible'),2500)}
const rows=()=>db.rows.filter(r=>r.month===month);const months=()=>[...new Set(db.rows.map(r=>r.month))].sort();const complete=r=>r.type==='內校'?!!r.p[2]:!!r.calibrationDate;const stages=r=>r.type==='內校'?['預計校驗日','收件確認','已完成']:r.type==='外校'?['報價單','請購單','外送單','設備確認','寄出／取件日期','校驗日期']:['報價單','請購單','遊校日期','校驗日期'];
tab=db.settings.registryTab||tab;
function canManageUsers(){return window.Cloud?.isAdmin()===true}
// 隱藏: pages an admin has hidden from an account. They leave its sidebar and cannot be opened. Kept in the
// shared settings, which only an admin can change.
function pageHiddenList(userId){const list=db.settings.hiddenPages?.[userId];return Array.isArray(list)?list:[]}
function pageHidden(id){return !!window.Cloud?.userId&&!Cloud.isAdmin()&&pageHiddenList(Cloud.userId()).includes(id)}
function go(p){if(SETTINGS_PAGES.includes(p)){settingsSection=p;p='settings'}if(p==='settings'&&!canManageUsers())return;if(pageHidden(p))return;if(page==='registry'&&p!=='registry')registryPinnedObserver?.disconnect();if(['calendar','dashboard'].includes(p))window.Cloud?.refreshSchedules?.();const fromPage=page;if(fromPage!==p&&p==='internalPaper'&&!paperDirty&&['templates','template'].includes(paperView.mode))paperView={mode:'list',id:''};if(fromPage!==p)$('content').replaceChildren();page=p;hideNavigationTooltip();query=p==='registry'?(monthlyFilterMemory().registrySearches[tab]||''):p==='internal'?(monthlyFilterMemory().internalSearch||''):'';status='all';render();if(fromPage!==p&&p!=='dashboard')enterPage()}window.go=go;
function missingExternalVendorMonths(){return [...new Set(db.rows.filter(r=>['外校','遊校'].includes(r.type)&&!String(r.vendor??'').trim()).map(r=>String(r.month||'')))].sort()}
function hasMissingExternalVendor(){return missingExternalVendorMonths().length>0}
function formatNoticeMonth(month){
 return /^\d{4}-(0[1-9]|1[0-2])$/.test(month)?month.replace('-',' / '):month||'未指定月份';
}
function missingExternalVendorNotice(){return missingExternalVendorMonths().map(formatNoticeMonth).join('、')+' 外校設備未填寫廠商'}
function openNoticeRegistry(targetMonth){
 month=targetMonth;
 tab='外校／遊校';
 go('registry');
}
function dashboardNoticeRows(currentDay){
 const currentMonth=currentDay.slice(0,7);
 const notices=missingExternalVendorMonths().map(month=>{
  const validMonth=/^\d{4}-(0[1-9]|1[0-2])$/.test(month);
  const priority=validMonth&&month<currentMonth?'urgent':month===currentMonth?'medium':'low';
  return {month,priority,label:formatNoticeMonth(month)+' 外校設備未填寫廠商'};
 });
 for(const {reminder,row,status} of calibrationReminderEntries(currentDay)){
  if(!['overdue','active'].includes(status))continue;
  notices.push({
   month:row.month,
   priority:status==='overdue'?'urgent':'medium',
   label:status==='overdue'
    ?`${row.id} ${row.name}｜外校已逾期${row.due?'（有效日期 '+row.due+'）':''}${reminder.notes?' · '+reminder.notes:''}`
    :`${row.id} ${row.name} 須提前安排校驗`
  });
 }
 const priorityOrder={urgent:0,medium:1,low:2};
 notices.sort((a,b)=>priorityOrder[a.priority]-priorityOrder[b.priority]);
 const priorityLabels={urgent:'緊急，已逾期',medium:'中等優先',low:'不緊急'};
 return notices.length?`<ul class="dashboard-list dashboard-notice-list">${notices.map(({month,label,priority})=>
  `<li><button type="button" class="dashboard-notice-row is-${priority}" title="${priorityLabels[priority]}" data-month="${esc(month)}" onclick="openNoticeRegistry(this.dataset.month)">${esc(label)}</button></li>`
 ).join('')}</ul>`:'';
}
function sidebarIcon(id){
 const shapes={
  dashboard:'<rect x="3" y="3" width="11" height="11" rx="2"/><rect x="18" y="3" width="11" height="17" rx="2"/><rect x="3" y="18" width="11" height="11" rx="2"/><path d="M18 25h11v4H18z"/>',
  calendar:'<rect x="3" y="5" width="26" height="25" rx="4"/><path d="M3 12h26M10 2v7M22 2v7"/><text x="16" y="25" text-anchor="middle" fill="currentColor" stroke="none" font-size="14" font-weight="800">31</text>',
  registry:'<rect x="6" y="6" width="20" height="24" rx="2"/><path d="M11 6V4h3a2 2 0 0 1 4 0h3v4H11zM11 14h10M11 20h10M11 26h10"/>',
  report:'<path d="M3 28h27M6 28v-7h4v7m4 0V16h4v12m4 0V10h4v18M4 17l8-8 7 4L28 3M22 3h6v6"/>',
  external:'<path d="M10 6H7a2 2 0 0 0-2 2v20a2 2 0 0 0 2 2h18a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-3"/><path d="M10 9V6h3V3h6v3h3v3z"/><path d="M9.5 15l1.8 1.8 3.2-3.6M18 15h5M9.5 20.5l1.8 1.8 3.2-3.6M18 20.5h5M9.5 26l1.8 1.8 3.2-3.6M18 26h5"/>',
  internal:'<path d="M16 28H7a3 3 0 0 1-3-3V9a3 3 0 0 1 3-3h16a3 3 0 0 1 3 3v5M4 12h22M9 3v5M21 3v5"/><circle cx="23" cy="23" r="6.5"/><path d="M23 19.5V23l2.5 2"/>',
  vendors:'<path d="M3 30h26M7 30V9h18v21M11 9V3h10v6M11 14h2m6 0h2m-10 5h2m6 0h2M13 30v-6h6v6"/>',
  reminders:'<path d="M16 4v3M6 24h20l-3-4v-6a7 7 0 0 0-14 0v6zm7 4a3 3 0 0 0 6 0M5 14a11 11 0 0 1 4-8m18 8a11 11 0 0 0-4-8"/>',
  users:'<path fill="currentColor" stroke="none" fill-rule="evenodd" d="M22 15h4l.9 3 2.7-.9 2 3.3-2.2 2.1.1 1.8 2.1 1.8-2 3.4-2.7-.8L26 32h-4l-.8-3.3-2.8.8-2-3.4 2.2-1.8v-1.8l-2.2-2.1 2-3.3 2.8.9zM24 19.6a3.9 3.9 0 1 0 0 7.8 3.9 3.9 0 0 0 0-7.8z"/><ellipse fill="currentColor" stroke="none" cx="13" cy="7.5" rx="7.6" ry="7.5"/><path fill="currentColor" stroke="none" d="M.5 26c1.5-6.2 4.6-9.1 10.5-9.1h4c1.8 0 2.1.5 1.3 1.8-1.8 2.9-2.7 5.8-2.1 9 .2 1-.2 1.4-1.6 1.4-4 0-8.1-.4-11.1-1C.4 27.8.1 27 .5 26z"/>',
  internalPaper:'<rect x="6" y="3" width="20" height="26" rx="2"/><path d="M10 8h12M10 12h12M10 16h7M10 21l4-3 4 2 5-4"/><path fill="currentColor" stroke="none" d="M10 23.5h2.5V26H10zM14 21.5h2.5V26H14zM18 22.5h2.5V26H18z"/>',
  cleanroom:'<path d="M5 25V5c0-2 1.5-3 4-3v19c-2.5 0-4 1.5-4 4s2 5 5 5h19V6H9M20 25H13V11h11v14h-2m-9-8h4v8m3-14v9m0-2h1m3 0h-1"/>',
  equipment:'<path d="M3 3h6v15l-3 7-3-7zM13 3h6v18l-3 8-3-8zM23 3h6v13l-3 7-3-7zM3 10h6m4 2h6m4-3h6M3 15h6m4 2h6m4-3h6"/>',
  import:'<path d="M16 20V4M9 11l7-7 7 7M4 21v8h24v-8"/>',
  settings:'<path d="M25.5 12.8 28.8 13.6 28.8 18.4 25.5 19.2 25.0 20.4 26.8 23.3 23.3 26.8 20.4 25.0 19.2 25.5 18.4 28.8 13.6 28.8 12.8 25.5 11.6 25.0 8.7 26.8 5.2 23.3 7.0 20.4 6.5 19.2 3.2 18.4 3.2 13.6 6.5 12.8 7.0 11.6 5.2 8.7 8.7 5.2 11.6 7.0 12.8 6.5 13.6 3.2 18.4 3.2 19.2 6.5 20.4 7.0 23.3 5.2 26.8 8.7 25.0 11.6z"/><circle cx="16" cy="16" r="4.5"/>',
 };
 return `<svg class="sidebar-icon" viewBox="0 0 32 32" width="21" height="21" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${shapes[id]||''}</svg>`;
}
function updateSidebarIndicator(){
 const nav=$('nav'),active=nav.querySelector('button.active');if(!active)return;
 nav.querySelector('.sidebar-active-indicator')?.remove();
 const indicator=document.createElement('span');indicator.className='sidebar-active-indicator';indicator.setAttribute('aria-hidden','true');nav.prepend(indicator);
 const bounds=active.uiRect(),base=nav.uiRect();
 Object.assign(indicator.style,{left:(bounds.left-base.left+nav.scrollLeft)+'px',top:(bounds.top-base.top+nav.scrollTop)+'px',width:bounds.width+'px',height:bounds.height+'px'});
}
function capturePageScroll(){
 const positions=[];
 for(const element of document.body.querySelectorAll('*'))if(element.scrollTop||element.scrollLeft){
  const path=[];let node=element;
  while(node&&node!==document.body){path.unshift([...node.parentElement.children].indexOf(node));node=node.parentElement}
  positions.push({path,top:element.scrollTop,left:element.scrollLeft});
 }
 return {x:window.scrollX,y:window.scrollY,positions};
}
function restorePageScroll(state){
 for(const position of state.positions){let node=document.body;for(const index of position.path){node=node?.children[index];if(!node)break}if(node){node.scrollTop=position.top;node.scrollLeft=position.left}}
 window.scrollTo({left:state.x,top:state.y,behavior:'instant'});
}
function render(){
 normalizeExternalStages();
 if(filterMemoryMonth!==month){saveMonthlyFilters();loadMonthlyFilters()}
 const memory=monthlyFilterMemory();
 if(page==='registry'){memory.registrySearches[tab]=query;db.settings.registryTab=tab}
 if(page==='internal')memory.internalSearch=query;
 saveMonthlyFilters();persist();
 const previousPage=document.body.dataset.page;
 const scroll=previousPage===page?capturePageScroll():null;
 // Read how far the registry is scrolled before anything changes, so the measurement never restyles a half-updated page.
 registryRowsHint=page==='registry'&&previousPage==='registry'?registryRowsInView():REGISTRY_FIRST_ROWS;
 renderPage();if(scroll)restorePageScroll(scroll);
 if(page==='dashboard'&&previousPage!==page)animateDashboardEntrance();
}
function hideNavigationTooltip(){const tooltip=$('navigationTooltip');if(tooltip)tooltip.hidden=true}
function showNavigationTooltip(button){if(matchMedia('(min-width:651px)').matches)return hideNavigationTooltip();const tooltip=$('navigationTooltip'),rect=button.uiRect();tooltip.textContent=button.dataset.tooltip;tooltip.hidden=false;tooltip.style.left=(rect.right+12)+'px';tooltip.style.top=Math.max(8,Math.min(uiViewH()-tooltip.offsetHeight-8,rect.top+(rect.height-tooltip.offsetHeight)/2))+'px'}
document.addEventListener('mouseover',e=>{const button=e.target.closest('#nav button[data-tooltip],#cloudAccountToggle[data-tooltip]');if(button)showNavigationTooltip(button);else hideNavigationTooltip()});
document.addEventListener('focusin',e=>{const button=e.target.closest('#nav button[data-tooltip],#cloudAccountToggle[data-tooltip]');if(button)showNavigationTooltip(button);else hideNavigationTooltip()});
document.addEventListener('keydown',e=>{if(e.key==='Escape')hideNavigationTooltip()});
window.addEventListener('scroll',hideNavigationTooltip,true);
function moveDashboardMonth(delta){const date=new Date((month||today().slice(0,7))+'-01T12:00:00');date.setMonth(date.getMonth()+delta);month=iso(date).slice(0,7);render()}
function hasMissingRegistryData(){return rows().some(r=>r.type==='外校'&&!String(r.vendor??'').trim())}
function titleWarning(message){return `<span class="title-warning" role="img" aria-label="${esc(message)}" title="${esc(message)}">!!!</span>`}
function animateDashboardEntrance(){
 if(matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 document.querySelectorAll('.dashboard-grid>.dashboard-card').forEach((card,index)=>{
  card.dataset.entranceDelay=String(index*50);
  // Cards fade up 16px one after another (50ms apart, 450ms each) so the whole grid settles within about half a second.
  card.animate([{opacity:0,translate:'0 16px'},{opacity:1,translate:'0 0'}],{duration:450,delay:index*50,easing:MOTION_EASE,fill:'backwards'});
 });
}

function dashboardDate(date){
 calendarMonth=date.slice(0,7);offset=0;selectedWeek=false;
 go('calendar');showDay(date);
}
function dashboardTaskCheckbox(input){
 return `<label class="dashboard-task-check">${input}<span aria-hidden="true">
  <svg viewBox="0 0 16 16"><path d="M3.5 8.5 6.5 11.5 12.5 4.5" pathLength="1"/></svg>
 </span></label>`;
}
function dashboardAgenda(events,overdue=false){
 return events.length?`<ul class="dashboard-list dashboard-task-list">${dashboardAgendaRows(events,overdue)}</ul>`:'';
}
function dashboardAgendaRows(events,overdue=false){
 const isAdmin=!window.Cloud||Cloud.isAdmin();
 const canWriteInternal=window.Cloud?.canWrite('internal')===true;
 return events.map(event=>{
  if(event.equipment){const row=event.equipment;return `<li class="dashboard-task-row late">
   <div class="dashboard-task-label"><strong><span>${esc(row.id)}</span></strong><span><span>${esc(row.name)}</span></span></div>
   ${canWriteInternal?dashboardTaskCheckbox(`<input type="checkbox" aria-label="${esc(row.id)} 已完成" data-key="${esc(row.key)}" ${complete(row)?'checked':''} onchange="setOverdueCalibrationComplete(this)">`):''}
  </li>`}
  const type=overdue?'late':eventVisualType(event);
  const canComplete=event.schedule?event.schedule.editable:event.followUp&&followUpPersonal()||isAdmin;
  return `<li class="dashboard-task-row ${type}"${event.id&&!event.start?` data-event-id="${esc(event.id)}"`:''}${event.followUp&&followUpPersonal()?' data-follow-up':''}>
   <div class="dashboard-task-label">${event.type==='internal'&&event.rows?.length
    ?event.rows.map(row=>`<strong><span>${esc(row.id)}</span></strong><span><span>${esc(row.name)}</span></span>`).join('')
    :event.start
    ?`<button type="button" class="dashboard-task-link" data-date="${esc(event.start)}" onclick="dashboardDate(this.dataset.date)"><span>${esc(event.name)}</span></button>`
    :`<strong><span>${esc(event.name)}</span></strong>`}</div>
   ${canComplete?undatedTaskActions(event):''}
   ${canComplete?dashboardTaskCheckbox(`<input type="checkbox" aria-label="${esc(event.name)} 已完成" data-event-id="${esc(event.id)}" ${event.schedule?'data-managed-schedule':''} ${event.done?'checked':''} onchange="toggleEvent(this.dataset.eventId,'${overdue?'overdue':'today'}')">`):''}
  </li>`;
 }).join('');
}
function setOverdueCalibrationComplete(control){
 const row=db.rows.find(item=>item.key===control.dataset.key);
 if(!row||row.type!=='內校'||!row.date||row.date>=today()||inactiveEquipment(row)||!window.Cloud?.canWrite('internal')){
  control.checked=!!row&&complete(row);
  return;
 }
 if(control.checked)row.p=stages(row).map(()=>true);
 else row.p[2]=false;
 row.completed=control.checked?today():'';
 save();
}
function setTodayCalibrationComplete(control){
 const row=db.rows.find(item=>item.key===control.dataset.key);
 const date=today();
 if(!row||row.type!=='內校'||row.date!==date||inactiveEquipment(row)||!window.Cloud?.canWrite('internal')){
  control.checked=!!row&&complete(row);
  return;
 }
 if(control.checked)row.p=stages(row).map(()=>true);
 else row.p[2]=false;
 row.completed=control.checked?date:'';
 save();
}
function renderDashboard(){
 const content=$('content');
 const taskKey=control=>control.dataset.key?'equipment:'+control.dataset.key:'event:'+control.dataset.eventId;
 const taskCheckboxes='.dashboard-task-row input[type="checkbox"]';
 const previouslyUnchecked=new Set([...content.querySelectorAll(taskCheckboxes)]
  .filter(control=>!control.defaultChecked).map(taskKey));
 const active=rows().filter(row=>!inactiveEquipment(row)&&['內校','外校','遊校'].includes(row.type));
 const progressCounts=[
  {type:'全部設備',color:'is-total',devices:active},
  {type:'內校',color:'is-internal',devices:active.filter(row=>row.type==='內校')},
  {type:'外校',color:'is-external',devices:active.filter(row=>row.type!=='內校')}
 ];
 const currentDay=today(),events=allEvents();
 const canComplete=window.Cloud?.canWrite('internal')===true;
 const todayInternal=db.rows.filter(row=>row.type==='內校'&&row.date===currentDay&&!inactiveEquipment(row))
  .sort((a,b)=>String(a.id).localeCompare(String(b.id),'zh-Hant',{numeric:true}));
 const todayEvents=events.filter(event=>(event.type!=='internal'||event.schedule)&&(!event.done||event.actionDate===currentDay)&&event.start&&event.start<=currentDay&&event.end>=currentDay);
 const todayCalibrationEvents=todayEvents.filter(event=>event.type==='internal');
 // Overdue internal calibration is listed one instrument per row, each with its own checkbox.
 const overdue=events.filter(event=>!event.done&&event.end&&event.end<currentDay).sort((a,b)=>a.end.localeCompare(b.end))
  .flatMap(event=>event.type==='internal'&&event.auto?event.rows.filter(row=>!inactiveEquipment(row)&&!complete(row))
   .sort((a,b)=>String(a.id).localeCompare(String(b.id),'zh-Hant',{numeric:true})).map(row=>({equipment:row})):[event]);

 const previousCounts=new Map([...content.querySelectorAll('.dashboard-progress-value')].map(value=>[value.firstElementChild.textContent,value.lastElementChild.textContent]));
 const template=document.createElement('template');
 template.innerHTML=`<div class="dashboard-grid dashboard-rebuilt">
  <section class="dashboard-card dashboard-today-calibration">
   <div class="dashboard-card-heading"><h2>今日校驗項目</h2></div>
   ${todayInternal.length||todayCalibrationEvents.length?`<ul class="dashboard-list dashboard-task-list dashboard-calibration-items">${todayInternal.map(row=>`<li class="dashboard-task-row internal">
    <div class="dashboard-task-label"><strong><span>${esc(row.id)}</span></strong><span><span>${esc(row.name)}</span></span></div>
    ${canComplete?dashboardTaskCheckbox(`<input type="checkbox" aria-label="${esc(row.id)} 已完成" data-key="${esc(row.key)}" ${complete(row)?'checked':''} onchange="setTodayCalibrationComplete(this)">`):''}
   </li>`).join('')}${dashboardAgendaRows(todayCalibrationEvents)}</ul>`:''}
  </section>
  <section class="dashboard-card dashboard-today">
   <div class="dashboard-card-heading"><h2>今日待辦事項</h2></div>
   ${dashboardAgenda(todayEvents.filter(event=>event.type!=='internal'))}
  </section>
  <section class="dashboard-card dashboard-follow-up">
   <div class="dashboard-card-heading"><h2>待追蹤事項</h2>
    ${!window.Cloud||followUpPersonal()||Cloud.isAdmin()?`<button type="button" class="todo-add" data-follow-up aria-label="新增待追蹤事項" onclick="editManual(null,'','新增待追蹤事項')"><svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M9 2v14M2 9h14"/></svg></button>`:''}
   </div>
   ${dashboardAgenda(events.filter(event=>!event.start&&(!event.done||(event.actionDate||event.done)===currentDay)))}
  </section>
  <section class="dashboard-card dashboard-progress-summary">
   <div class="dashboard-card-heading"><h2>校驗概況</h2>${`<div class="dashboard-month-navigation"><button class="arrow-icon-button" aria-label="上一個月" onclick="moveDashboardMonth(-1)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg></button><span aria-live="polite">${esc((month||today().slice(0,7)).replace('-','/'))}</span><button class="arrow-icon-button" aria-label="下一個月" onclick="moveDashboardMonth(1)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button></div>`}</div>
   <div class="dashboard-progress-charts">${progressCounts.map(({type,color,devices})=>{
    const total=devices.length,done=devices.filter(complete).length;
    const progress=total?100*done/total:0;
    return `<div class="dashboard-progress-chart ${color}">
     <div class="dashboard-progress-ring" role="img" aria-label="${type}完成 ${done}，共 ${total}">
      <svg viewBox="0 0 100 100" aria-hidden="true">
       <circle class="dashboard-progress-track" cx="50" cy="50" r="46"/>
       ${progress?`<circle class="dashboard-progress-fill" cx="50" cy="50" r="46" pathLength="100" stroke-dasharray="${progress} 100" transform="rotate(-90 50 50)"/>`:''}
      </svg>
      <div class="dashboard-progress-value"><span>${type}</span><strong>${done}/${total}</strong></div>
     </div>
    </div>`;
   }).join('')}</div>
  </section>
  <section class="dashboard-card dashboard-late"><div class="dashboard-card-heading"><h2>逾期事項</h2></div>${dashboardAgenda(overdue,true)}</section>
  <section class="dashboard-card dashboard-notices">
   <div class="dashboard-card-heading"><h2>通知</h2></div>
   ${dashboardNoticeRows(currentDay)}
  </section>
 </div>`;
 const currentGrid=content.querySelector(':scope > .dashboard-rebuilt');
 const nextGrid=template.content.firstElementChild;
 // Keep the hovered card mounted while updating its contents.
 if(currentGrid){
  for(const [index,card] of [...currentGrid.children].entries()){
   const nextCard=nextGrid.children[index];
   if(card.innerHTML!==nextCard.innerHTML)card.replaceChildren(...nextCard.childNodes);
  }
 }else{
  content.replaceChildren(nextGrid);
 }
 for(const control of content.querySelectorAll(taskCheckboxes)){
  if(control.checked&&previouslyUnchecked.has(taskKey(control)))control.closest('.dashboard-task-row').classList.add('just-completed');
 }
 // A count that changed settles in softly from below.
 for(const value of content.querySelectorAll('.dashboard-progress-value')){
  const before=previousCounts.get(value.firstElementChild.textContent);
  if(before!==undefined&&before!==value.lastElementChild.textContent)value.lastElementChild.classList.add('is-changed');
 }
}

// Follow-up items: hold the empty middle of a row for 1 second, then drag it up or down to reorder.
// While held, a bar fills along the row's bottom edge; once it is full the row lifts and follows the pointer,
// the other rows slide aside to show where it will land, and on release it settles into place.
const FOLLOW_UP_HOLD_MS=1000;
document.addEventListener('pointerdown',event=>{
 if(event.button!==0||(window.Cloud&&!followUpPersonal()&&!Cloud.isAdmin()))return;
 const row=event.target.closest('.dashboard-follow-up .dashboard-task-row');
 if(!row||event.target.closest('button,input,label,a,.todo-edit-actions'))return;
 const list=row.parentElement,rows=[...list.children];
 if(rows.length<2)return;
 const startY=event.clientY,startX=event.clientX,pointerId=event.pointerId;
 let dragging=false,from=rows.indexOf(row),to=from,steps=[],minShift=0,maxShift=0;
 row.classList.add('is-holding');
 const timer=setTimeout(begin,FOLLOW_UP_HOLD_MS);
 function begin(){
  dragging=true;row.classList.remove('is-holding');
  const gap=parseFloat(getComputedStyle(list).rowGap)||0;
  steps=rows.map(item=>item.uiRect().height+gap);
  // Travel limits, measured once before anything moves: from the top of the first row to the bottom of the last.
  // All in layout pixels (uiRect), since the page is zoomed and --drag-y is applied in layout pixels.
  const own=row.uiRect();
  minShift=rows[0].uiRect().top-own.top;maxShift=rows.at(-1).uiRect().bottom-own.bottom;
  try{row.setPointerCapture(pointerId)}catch{}
  list.classList.add('is-reordering');row.classList.add('is-dragging');
  navigator.vibrate?.(10);
 }
 function move(e){
  if(e.pointerId!==pointerId)return;
  if(!dragging){if(Math.hypot(e.clientX-startX,e.clientY-startY)>6)cancel();return}
  e.preventDefault();
  const raw=(e.clientY-startY)/uiZoom;
  // Past the first or last row the row gives way softly instead of stopping dead.
  const over=raw<minShift?raw-minShift:raw>maxShift?raw-maxShift:0,y=Math.max(minShift,Math.min(maxShift,raw))+Math.sign(over)*Math.min(24,Math.sqrt(Math.abs(over))*3);
  row.style.setProperty('--drag-y',y+'px');
  // Work out the landing index from how far the row has travelled past its neighbours' midpoints.
  let target=from,travelled=0;
  const reach=Math.max(minShift,Math.min(maxShift,y));
  if(reach>0){for(let i=from+1;i<rows.length&&reach>travelled+steps[i]/2;i++){travelled+=steps[i];target=i}}
  else{for(let i=from-1;i>=0&&-reach>travelled+steps[i]/2;i--){travelled+=steps[i];target=i}}
  to=target;
  rows.forEach((item,i)=>{if(item===row)return;
   const offset=to>from&&i>from&&i<=to?-steps[from]:to<from&&i<from&&i>=to?steps[from]:0;
   item.style.setProperty('--shift-y',offset+'px')});
 }
 function end(e){
  if(e.pointerId!==pointerId)return;
  if(!dragging)return cancel();
  cleanupListeners();
  // Drop: reorder the page itself first (transitions off, so the other rows don't move), then let the
  // dropped row glide the last few pixels into its slot. Saving waits until that is done, so the
  // redraw and storage write never land in the middle of the motion.
  const ids=rows.map(item=>item.querySelector('input[data-event-id]')?.dataset.eventId);
  const [moved]=ids.splice(from,1);ids.splice(to,0,moved);
  const store=followUpPersonal()?followUpItems():db.manual;
  const slots=ids.map(id=>store.findIndex(item=>item.id===id)).filter(i=>i>=0).sort((a,b)=>a-b);
  const items=ids.map(id=>store.find(item=>item.id===id)).filter(Boolean);
  const before=row.uiRect().top;
  list.classList.add('is-reordered');
  rows.forEach(item=>{item.style.removeProperty('--shift-y');item.style.removeProperty('--drag-y')});
  row.classList.remove('is-dragging');list.classList.remove('is-reordering');
  if(to!==from)list.insertBefore(row,to>from?rows[to].nextSibling:rows[to]);
  const offset=before-row.uiRect().top;
  row.style.setProperty('--shift-y',offset+'px');
  list.offsetHeight;list.classList.remove('is-reordered');
  requestAnimationFrame(()=>row.style.setProperty('--shift-y','0px'));
  setTimeout(()=>{
   rows.forEach(item=>{item.style.removeProperty('--shift-y');if(!item.getAttribute('style'))item.removeAttribute('style')});
   if(to!==from&&slots.length===items.length){slots.forEach((slot,i)=>store[slot]=items[i]);followUpCommit()}
  },Math.abs(offset)>1?220:0);
 }
 function cancel(){
  clearTimeout(timer);cleanupListeners();row.classList.remove('is-holding');
 }
 function cleanupListeners(){
  clearTimeout(timer);
  document.removeEventListener('pointermove',move);document.removeEventListener('pointerup',end);document.removeEventListener('pointercancel',cancel);
 }
 document.addEventListener('pointermove',move,{passive:false});document.addEventListener('pointerup',end);document.addEventListener('pointercancel',cancel);
});

const registryActionIcons={
 edit:'<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m16 3 5 5M3 21l5-1 13-13a2.1 2.1 0 0 0-5-5L3 15z"/><path d="m3 15 5 5"/></svg>',
 delete:'<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg>'
};
const equipmentSiteCategories=[
 ['main','本廠設備'],['main-cleanroom','本廠無塵室'],['jingke-cleanroom','精科無塵室'],['unassigned','尚未分類']
];
const equipmentSiteKey=row=>row.id?'id:'+row.id:'row:'+row.key;
const equipmentSite=row=>db.settings.equipmentSites?.[equipmentSiteKey(row)]||'unassigned';
let equipmentSiteSearch='';
const openEquipmentSiteGroups=new Set();
function equipmentTypeCode(row){
 return String(row.id??'').trim().toUpperCase().match(/^([A-Z]+-\d{2})/)?.[1]||'';
}
function equipmentManagementGroups(){
 const equipment=new Map(),groups=new Map();
 for(const row of db.rows){
  const key=equipmentSiteKey(row),previous=equipment.get(key);
  if(!previous||row.month>=previous.month)equipment.set(key,row);
 }
 const records=[...equipment.values()].sort((a,b)=>String(a.id??'').localeCompare(String(b.id??''),'zh-Hant',{numeric:true}));
 for(const row of records){
  const code=equipmentTypeCode(row);
  if(!groups.has(code))groups.set(code,[]);
  groups.get(code).push(row);
 }
 return groups;
}
function equipmentSiteOptions(category){
 return equipmentSiteCategories.map(([value,label])=>`<option value="${value}" ${category===value?'selected':''}>${label}</option>`).join('');
}
function equipmentManagementPanels(){
 const needle=equipmentSiteSearch.trim().toLocaleLowerCase(),canEdit=!window.Cloud||Cloud.isAdmin();
 const groups=[...equipmentManagementGroups()].sort(([a],[b])=>a&&b?a.localeCompare(b,'en',{numeric:true}):Number(!a)-Number(!b));
 return equipmentSiteCategories.map(([site,title])=>{
  const assigned=site!=='unassigned';
  const sections=groups.map(([code,records])=>{
   const inSite=records.filter(row=>equipmentSite(row)===site);
   const visible=inSite.filter(row=>[row.id,row.name].some(value=>String(value??'').toLocaleLowerCase().includes(needle)));
   if(!visible.length)return '';
   const groupControl=canEdit&&!assigned&&code?`<select aria-label="整組設定 ${esc(code)}（${inSite.length} 台）" data-equipment-type="${esc(code)}"><option value="">整組設定（${inSite.length} 台）</option>${equipmentSiteOptions('')}</select>`:'';
   const groupKey=site+':'+code;
   const rows=visible.map(row=>{
    const key=esc(equipmentSiteKey(row)),label=esc([row.id,row.name].filter(Boolean).join(' '));
    let control='';
    if(canEdit){
     control=assigned
      ?`<button type="button" class="registry-edit equipment-site-edit" aria-label="編輯分類 ${label}" title="編輯分類" data-edit-equipment-site="${key}">${registryActionIcons.edit}</button>`
      :`<select aria-label="分類 ${label}" data-equipment-key="${key}">${equipmentSiteOptions(site)}</select>`;
    }
    return `<li class="equipment-site-item"><span>${esc(row.id)||'—'} · ${esc(row.name)||'—'}</span>${control}</li>`;
   }).join('');
   return `<details class="equipment-site-group" data-site-group="${esc(groupKey)}" ${needle||openEquipmentSiteGroups.has(groupKey)?'open':''}><summary>${esc(code)||'未識別設備種類'}</summary>${groupControl}<ul>${rows}</ul></details>`;
  }).join('');
  return `<section class="equipment-site-panel"><h2 id="equipment-site-${site}">${assigned?title:'尚未設定'}</h2><div class="equipment-site-groups" role="region" aria-labelledby="equipment-site-${site}" tabindex="0">${sections}</div></section>`;
 }).join('');
}
function updateEquipmentSites(keys,category){
 if((window.Cloud&&!Cloud.isAdmin())||!equipmentSiteCategories.some(([value])=>value===category))return;
 const settings=db.settings.equipmentSites??={};
 for(const key of keys){
  if(category==='unassigned')delete settings[key];
  else settings[key]=category;
 }
 persist();
 $('equipmentSiteRows').innerHTML=equipmentManagementPanels();
}
const legacyCleanroomItemSize=80;
const cleanroomPlans=cleanroomFloorData.map(plan=>({...plan,gridRows:new Map(plan.gridRows)}));
const cleanroomItemTypes=[['machine','機台'],['rack','料架'],['workbench','工作桌']];
const cleanroomMachineTypes=[
 ['lbt','LBT','var(--machine-lbt)'],['cleave','劈裂','var(--machine-cleave)'],['scribe','畫線','var(--machine-scribe)'],
 ['avi','AVI','var(--machine-avi)'],['probe','點測','var(--machine-probe)'],['sort','分選','var(--machine-sort)'],
 ['aoi','AOI','var(--machine-aoi)'],['atp','ATP','var(--machine-atp)'],
 ['aps','APS','var(--machine-aps)'],['adt','ADT','var(--machine-adt)'],['counter','counter','var(--machine-counter)'],['split','分片','var(--machine-split)']
];
const cleanroomOtherSwatches=[['rack','料架','var(--machine-rack)'],['workbench','工作桌','var(--machine-workbench)']];
// [key, label, colour] used for both the marker fill and the legend.
function cleanroomSwatch(item){
 return item.type==='machine'?cleanroomMachineTypes.find(([key])=>key===item.machineType):cleanroomOtherSwatches.find(([key])=>key===item.type);
}
function cleanroomItemShown(item){return !(cleanroomTool==='equipment'&&item.type!==selectedCleanroomItemType)}
function cleanroomLegend(items){
 const present=new Set(items.filter(cleanroomItemShown).map(cleanroomSwatch).filter(Boolean));
 const entries=[...cleanroomMachineTypes,...cleanroomOtherSwatches].filter(swatch=>present.has(swatch));
 if(!entries.length)return '';
 return `<figcaption class="cleanroom-legend" aria-label="設備顏色">${entries.map(([,label,color])=>`<span><i style="background:${color}" aria-hidden="true"></i>${esc(label)}</span>`).join('')}</figcaption>`;
}
const cleanroomAreaTypes=[['none','無'],['dust','落塵監控'],['grounding','機台接地']];
let selectedCleanroomAreaType='none',cleanroomTool='equipment';
const legacyCleanroomStructureTypes=new Set(['column','elevator']);
let selectedCleanroomPlan=0,selectedCleanroomItemType='machine',cleanroomDraft=null;
function canEditCleanroom(){return !window.Cloud||Cloud.canWrite('cleanroom')}
function validCleanroomSize(size){
 return !!size&&[size.width,size.height].every(value=>Number.isInteger(value)&&value>=1&&value<=50);
}
function cleanroomItems(){return db.settings.cleanroomItems||[]}
function cleanroomItemKey(item){
 return JSON.stringify([item.floor,item.type,item.equipmentId,item.x,item.y,item.width??legacyCleanroomItemSize,item.height??legacyCleanroomItemSize]);
}
function cleanroomPointKey(point){return JSON.stringify([point.floor,point.id,point.x,point.y])}
function cleanroomAreaKey(area){return JSON.stringify([area.floor,area.type,area.id,area.x,area.y,area.width,area.height])}
// Boxes with the same ID that overlap or touch are drawn as one outline (their union), labelled once at the lowest-right box.
function cleanroomAreaShapes(areas){
 const touches=(a,b)=>a.x<=b.x+b.width&&b.x<=a.x+a.width&&a.y<=b.y+b.height&&b.y<=a.y+a.height;
 const shapes=[],seen=new Set();
 for(const start of areas){
  if(seen.has(start))continue;
  const members=[start];seen.add(start);
  for(let i=0;i<members.length;i++)for(const other of areas)
   if(!seen.has(other)&&other.floor===start.floor&&other.type===start.type&&other.id===start.id&&touches(members[i],other)){seen.add(other);members.push(other)}
  const x=Math.min(...members.map(a=>a.x)),y=Math.min(...members.map(a=>a.y));
  const width=Math.max(...members.map(a=>a.x+a.width))-x,height=Math.max(...members.map(a=>a.y+a.height))-y;
  const filled=(cx,cy)=>members.some(a=>cx>=a.x&&cx<a.x+a.width&&cy>=a.y&&cy<a.y+a.height);
  const segments=[];
  // Horizontal edges where a cell and the one above differ; vertical edges likewise, joined into runs.
  for(let row=y;row<=y+height;row++){let from=null;
   for(let col=x;col<=x+width;col++){const edge=col<x+width&&filled(col,row)!==filled(col,row-1);
    if(edge&&from===null)from=col;if(!edge&&from!==null){segments.push(`M${from} ${row}H${col}`);from=null}}}
  for(let col=x;col<=x+width;col++){let from=null;
   for(let row=y;row<=y+height;row++){const edge=row<y+height&&filled(col,row)!==filled(col-1,row);
    if(edge&&from===null)from=row;if(!edge&&from!==null){segments.push(`M${col} ${from}V${row}`);from=null}}}
  const label=members.reduce((best,a)=>a.y+a.height>best.y+best.height||a.y+a.height===best.y+best.height&&a.x+a.width>best.x+best.width?a:best);
  shapes.push({floor:start.floor,type:start.type,id:start.id,x,y,width,height,members,label,path:segments.join('')});
 }
 return shapes;
}
// Labels are drawn at this fraction of the size that fills a typical block.
const CLEANROOM_LABEL_SCALE=.85;
// Splits a machine code into its letters and its trailing number (LBT28 → LBT / 28), for two-line labels.
function cleanroomLabelLines(id){const match=/^(.*\D)(\d+)$/.exec(String(id));return match?[match[1].replace(/[-_\s]+$/,'')||match[1],match[2]]:null}
function cleanroomMarkers(items,deleting,scaleX,scaleY,moving=false,shown=cleanroomItemShown,wrap=true){
 // Every label on the floor uses one size, taken from the typical (median) block so a single
 // cramped block cannot shrink them all; a label too long for its own block is narrowed to fit (fitCleanroomLabels).
 const labelFit=item=>{
  const width=item.width??legacyCleanroomItemSize,height=item.height??legacyCleanroomItemSize;
  const single=Math.min((height-6)*scaleY*.65,(width-6)*scaleX/Math.max(1,[...item.equipmentId].length)*1.4);
  // With wrap on, a code that splits into letters and number may use two lines when that allows a bigger size.
  const lines=wrap&&cleanroomLabelLines(item.equipmentId);
  if(!lines)return single;
  const double=Math.min((height-6)*scaleY*.85/2.3,(width-6)*scaleX/Math.max(...lines.map(line=>[...line].length))*1.4);
  return Math.max(single,double);
 };
 const fits=items.filter(shown).map(labelFit).sort((a,b)=>a-b);
 const fontSize=CLEANROOM_LABEL_SCALE*Math.min(9,fits.length?fits[Math.floor((fits.length-1)/2)]:9);
 const markers=items.map((item,index)=>{
  if(!shown(item))return '';
  const machine=cleanroomMachineTypes.find(([key])=>item.type==='machine'&&key===item.machineType),swatch=cleanroomSwatch(item);
  const type=machine?.[1]??cleanroomItemTypes.find(([value])=>value===item.type)?.[1];
  const width=item.width??legacyCleanroomItemSize,height=item.height??legacyCleanroomItemSize;
  const color=swatch?` style="--machine-color:${swatch[2]}"`:'';
  const textPosition=`translate(${item.x+width/2} ${item.y+height/2}) scale(${1/scaleX} ${1/scaleY})`;
  const deleteControl=deleting?` data-delete-item="${index}" role="button" tabindex="0" aria-label="刪除 ${esc(item.equipmentId)}"`:'';
  const moveControl=moving?` data-move-item="${index}" aria-label="移動 ${esc(item.equipmentId)}"`:'';
  return `<g class="cleanroom-marker" data-kind="${esc(item.type)}"${color}${deleteControl}${moveControl}><title>${esc(type)} · ${esc(item.equipmentId)}</title><rect x="${item.x+3}" y="${item.y+3}" width="${width-6}" height="${height-6}" rx="5"/>${(()=>{
   const available=(width-6)*scaleX*.88,lines=wrap&&cleanroomLabelLines(item.equipmentId);
   // Two lines only when one line would run past the block edge and two lines fit its height.
   if(lines&&[...item.equipmentId].length*fontSize/1.4>available&&fontSize*2.3<=(height-6)*scaleY*.9)
    return `<text transform="${textPosition}" style="font-size:${fontSize}px" data-fit-lines="${available.toFixed(2)}"><tspan x="0" dy="-0.55em">${esc(lines[0])}</tspan><tspan x="0" dy="1.1em">${esc(lines[1])}</tspan></text>`;
   return `<text transform="${textPosition}" style="font-size:${fontSize}px" data-fit-width="${available.toFixed(2)}">${esc(item.equipmentId)}</text>`;
  })()}</g>`;
 });
 return markers.join('');
}
let cleanroomView={x:0,y:0,zoom:1};
// Equipment codes smaller than this on screen are unreadable, so only the colour block is shown.
const CLEANROOM_MIN_LABEL_PX=14;
let cleanroomLabelObserver;
// Labels wider than their block are squeezed horizontally to the block's width, keeping the shared letter height;
// past CLEANROOM_LABEL_MIN_SQUEEZE the font is made smaller as well, so no label has to be hidden.
const CLEANROOM_LABEL_MIN_SQUEEZE=.6;
function fitCleanroomLabels(map){
 for(const text of map.querySelectorAll('.cleanroom-marker text[data-fit-width]:not([data-fitted])')){
  const available=parseFloat(text.dataset.fitWidth);let length=text.getComputedTextLength();
  if(!length)continue;
  text.dataset.fitted='';
  if(length<=available)continue;
  if(available/length<CLEANROOM_LABEL_MIN_SQUEEZE){text.style.fontSize=parseFloat(text.style.fontSize)*available/length/CLEANROOM_LABEL_MIN_SQUEEZE+'px';length=text.getComputedTextLength()}
  if(length>available){text.setAttribute('textLength',available);text.setAttribute('lengthAdjust','spacingAndGlyphs')}
 }
 // Two-line labels (LBT / 28): narrow any line that is still wider than its block.
 for(const text of map.querySelectorAll('.cleanroom-marker text[data-fit-lines]')){
  const available=parseFloat(text.dataset.fitLines);
  for(const line of text.querySelectorAll('tspan')){const length=line.getComputedTextLength();if(length>available){line.setAttribute('textLength',available);line.setAttribute('lengthAdjust','spacingAndGlyphs')}}
  text.removeAttribute('data-fit-lines');
 }
}
function syncCleanroomLabels(map){
 const box=map.viewBox.baseVal,pixelsPerUnit=box?.width?map.getBoundingClientRect().width/box.width:0;
 if(!pixelsPerUnit)return;
 const hide=()=>{for(const text of map.querySelectorAll('.cleanroom-marker text'))
  text.closest('.cleanroom-marker').classList.toggle('is-label-hidden',parseFloat(text.style.fontSize)*pixelsPerUnit<CLEANROOM_MIN_LABEL_PX)};
 // Fit the labels on show, hide the unreadable ones, then fit any label that has just become visible.
 fitCleanroomLabels(map);hide();fitCleanroomLabels(map);hide();
}
function cleanroomViewBox(plan,view){
 return `${plan.origin[0]-16+view.x} ${plan.origin[1]-16+view.y} ${(plan.span[0]+32)/view.zoom} ${(plan.span[1]+32)/view.zoom}`;
}
function bindCleanroomViewport(map,plan,view,hasPlacementId){
 const surface=map.closest('.cleanroom-plan');
 let pan=null,suppressClick=false;
 function update(x,y,zoom){
  const width=(plan.span[0]+32)/zoom,height=(plan.span[1]+32)/zoom;
  view.x=Math.max(-width*.8,Math.min(plan.imageWidth-width*.2,x));
  view.y=Math.max(-height*.8,Math.min(plan.imageHeight-height*.2,y));
  view.zoom=zoom;
  map.setAttribute('viewBox',cleanroomViewBox(plan,view));
  syncCleanroomLabels(map);
 }
 cleanroomLabelObserver?.disconnect();
 cleanroomLabelObserver=new ResizeObserver(()=>syncCleanroomLabels(map));
 cleanroomLabelObserver.observe(map);
 syncCleanroomLabels(map);
 surface.addEventListener('wheel',event=>{
  if(pan||!event.deltaY)return;
  event.preventDefault();
  const step=event.deltaMode===1?16:event.deltaMode===2?map.clientHeight:1;
  const delta=Math.max(-240,Math.min(240,event.deltaY*step));
  const zoom=Math.max(.65,Math.min(6,view.zoom*Math.exp(-delta*.002)));
  if(zoom===view.zoom)return;
  const cursor=new DOMPoint(event.clientX,event.clientY).matrixTransform(map.getScreenCTM().inverse());
  const ratio=view.zoom/zoom;
  const x=cursor.x-plan.origin[0]+16,y=cursor.y-plan.origin[1]+16;
  update(x+(view.x-x)*ratio,y+(view.y-y)*ratio,zoom);
 },{passive:false});
 surface.addEventListener('pointerdown',event=>{
  suppressClick=false;
  if(event.button!==0||!event.isPrimary)return;
  if(event.target.closest('.cleanroom-cell')&&hasPlacementId())return;
  const inverse=map.getScreenCTM().inverse();
  pan={id:event.pointerId,inverse,clientX:event.clientX,clientY:event.clientY,x:view.x,y:view.y,active:false};
 });
 surface.addEventListener('pointermove',event=>{
  if(pan?.id!==event.pointerId)return;
  const dx=event.clientX-pan.clientX,dy=event.clientY-pan.clientY;
  if(!pan.active){
   if(Math.hypot(dx,dy)<4)return;
   pan.active=true;
   suppressClick=true;
   surface.setPointerCapture(event.pointerId);
   surface.classList.add('is-panning');
  }
  const {a,b,c,d}=pan.inverse;
  update(pan.x-(a*dx+c*dy),pan.y-(b*dx+d*dy),view.zoom);
 });
 function endPan(event){
  if(pan?.id!==event.pointerId)return;
  pan=null;
  surface.classList.remove('is-panning');
 }
 for(const type of ['pointerup','pointercancel','lostpointercapture'])surface.addEventListener(type,endPan);
 surface.addEventListener('pointerleave',event=>{if(!pan?.active)endPan(event)});
 surface.addEventListener('click',event=>{
  if(!suppressClick||!event.detail)return;
  event.preventDefault();
  event.stopPropagation();
  suppressClick=false;
 },true);
 surface.addEventListener('dragstart',event=>event.preventDefault());
}
function renderCleanroomPlans(){
 const plan=cleanroomPlans[selectedCleanroomPlan];
 const view=cleanroomView,viewBox=cleanroomViewBox(plan,view);
 const scaleX=plan.span[0]/plan.width,scaleY=plan.span[1]/plan.height;
 const transform=`translate(${plan.origin.join(' ')}) scale(${scaleX} ${scaleY})`;
 const gridTransform=`translate(${plan.gridOrigin.join(' ')}) scale(${plan.gridStep})`;
 // One draft covers both targets; the sidebar switches between equipment and areas.
 const drafting=canEditCleanroom()&&cleanroomDraft!==null;
 const areaEditing=drafting&&cleanroomDraft.target==='area';
 const pointEditing=drafting&&cleanroomDraft.target==='point';
 const editing=drafting&&cleanroomDraft.target==='equipment';
 const pointDeleting=pointEditing&&!!cleanroomDraft.pointDeleting;
 const pointMoving=pointEditing&&!pointDeleting&&!!cleanroomDraft.pointMoving;
 const pointPlacing=pointEditing&&!pointDeleting&&!pointMoving&&!!cleanroomDraft.pointPlacing;
 const areaDeleting=areaEditing&&!!cleanroomDraft.areaDeleting;
 const areaDrawing=areaEditing&&!areaDeleting&&!!cleanroomDraft.areaDrawing;
 // Racks and workbenches are shown without areas: the area select is fixed to 無.
 const areaLocked=['rack','workbench'].includes(selectedCleanroomItemType)&&!areaEditing&&!pointEditing;
 if(areaLocked&&selectedCleanroomAreaType!=='none'){selectedCleanroomAreaType='none';cleanroomTool='equipment'}
 const areaType=selectedCleanroomAreaType;
 // Areas can span gaps between usable cells, including columns.
 const gridRows=areaEditing
  ? new Map([...plan.gridRows].map(([row,runs])=>[row,[[runs[0][0],runs.at(-1)[1]]]]))
  : plan.gridRows;
 const areaInput=()=>$('cleanroomAreaId').value.trim();
 const visibleAreas=[...(db.settings.cleanroomAreas??[]).filter(area=>!(drafting&&cleanroomDraft.removedAreas.has(cleanroomAreaKey(area)))),...(drafting?cleanroomDraft.areas:[])]
  .filter(area=>area.floor===plan.title&&area.type===areaType);
 const areaShapes=cleanroomAreaShapes(visibleAreas);
 // Dust sampling points: one grid cell each, shown with the dust-monitoring areas.
 const visiblePoints=areaType==='dust'?[...(db.settings.cleanroomPoints??[]).filter(point=>!(drafting&&cleanroomDraft.removedPoints.has(cleanroomPointKey(point)))),...(drafting?cleanroomDraft.points:[])]
  .filter(point=>point.floor===plan.title):[];
 const deleting=editing&&cleanroomDraft.deleting;
 const moving=editing&&!!cleanroomDraft.moving;
 // Rotate is an orientation for the next placements: it swaps the preset width and height.
 const rotated=editing&&!!cleanroomDraft.rotated;
 const canPlace=editing&&!deleting&&!moving&&cleanroomDraft.placing;
 const machine=selectedCleanroomItemType==='machine';
 const machineType=cleanroomDraft?.machineType??cleanroomMachineTypes[0][0];
 const sizeKey=machine?machineType:selectedCleanroomItemType;
 const savedSize=cleanroomDraft?.sizes?.[sizeKey]??db.settings.cleanroomSizes?.[sizeKey];
 const preset=validCleanroomSize(savedSize)?savedSize:null;
 const baseSize=preset??{width:1,height:1};
 const size=rotated?{width:baseSize.height,height:baseSize.width}:baseSize;
 const equipmentId=()=>machine
  // The serial is optional: blank uses the code alone; filled in, it must be digits and steps up after each placement.
  ? (cleanroomDraft.suffix===''?cleanroomDraft.prefix.trim():/^\d+$/.test(cleanroomDraft.suffix)?cleanroomDraft.prefix.trim()+cleanroomDraft.suffix:'')
  : $('cleanroomEquipmentId').value.trim();
 const saved=cleanroomItems().filter(item=>!drafting||!cleanroomDraft.removed.has(cleanroomItemKey(item)));
 const items=[...saved,...(drafting?cleanroomDraft.added:[])].filter(item=>item.floor===plan.title&&!legacyCleanroomStructureTypes.has(item.type));
 $('content').innerHTML=`<div class="cleanroom-workspace">
 <div class="cleanroom-toolbar">
  <label class="field">廠區/樓層<select id="cleanroomFloor">${cleanroomPlans.map(({title},index)=>`<option value="${index}" ${index===selectedCleanroomPlan?'selected':''}>精科廠-${title}</option>`).join('')}</select></label>
  <label class="field">機台/設備<select id="cleanroomItemType" ${areaEditing||pointEditing?'disabled':''}>${cleanroomItemTypes.map(([value,label])=>`<option value="${value}" ${value===selectedCleanroomItemType?'selected':''}>${label}</option>`).join('')}</select></label>
  <label class="field">區域<select id="cleanroomAreaType" ${editing||pointEditing||areaLocked?'disabled':''}>${cleanroomAreaTypes.map(([key,label])=>`<option value="${key}" ${areaType===key?'selected':''}>${label}</option>`).join('')}</select></label>
  ${canEditCleanroom()&&!drafting?`<button id="cleanroomEdit" type="button" class="primary cleanroom-edit-start">編輯</button>`:''}
  <div class="cleanroom-toolbar-actions">
   ${!drafting?'<button id="cleanroomExport" type="button" class="cleanroom-export excel-export" title="匯出 Excel" aria-label="匯出 Excel">'+EXCEL_EXPORT_ICON+'</button>':''}${!drafting&&canEditCleanroom()?'<button type="button" class="cleanroom-size-settings" onclick="renderCleanroomSizeSettings()">尺寸設定</button>':''}
  </div>
 </div>
 <div class="cleanroom-layout">
  ${drafting?`<section class="cleanroom-sidebar cleanroom-tools" aria-label="編輯">
   <div class="tabs cleanroom-targets" role="group" aria-label="編輯對象">
    <button id="cleanroomTargetEquipment" type="button" class="${editing?'active':''}" aria-pressed="${editing}">設備</button>
    <button id="cleanroomTargetArea" type="button" class="${areaEditing?'active':''}" aria-pressed="${areaEditing}">區域</button>
    <button id="cleanroomTargetPoint" type="button" class="${pointEditing?'active':''}" aria-pressed="${pointEditing}">點位</button>
   </div>
      ${editing?`
    ${machine?`
     <label class="field">機台種類<select id="cleanroomMachineType">${cleanroomMachineTypes.map(([key,label])=>`<option value="${key}" ${key===machineType?'selected':''}>${label}</option>`).join('')}</select></label>
     <div class="cleanroom-fields">
      <label class="field">編號<input id="cleanroomPrefix" maxlength="28" value="${esc(cleanroomDraft.prefix)}"></label>
      <label class="field">序號<input id="cleanroomSuffix" inputmode="numeric" maxlength="12" pattern="[0-9]+" value="${esc(cleanroomDraft.suffix)}"></label>
     </div>`:`<label class="field">編號<input id="cleanroomEquipmentId" maxlength="40"></label>`}
    <div class="cleanroom-modes" role="group" aria-label="編輯動作">
     <button id="cleanroomPlacementMode" type="button" aria-pressed="${canPlace}">放置</button>
     <button id="cleanroomMove" type="button" aria-pressed="${moving}">移動</button>
     <button id="cleanroomRotate" type="button" aria-pressed="${rotated}">旋轉</button>
     <button id="cleanroomDelete" type="button" aria-pressed="${deleting}">刪除</button>
    </div>`:''}
   ${areaEditing?`<label class="field">區域編號<input id="cleanroomAreaId" maxlength="40" value="${esc(cleanroomDraft.areaId??'')}"></label>
    <div class="cleanroom-modes cleanroom-area-modes" role="group" aria-label="區域動作">
     <button id="cleanroomAreaDraw" type="button" aria-pressed="${areaDrawing}">框選</button>
     <button id="cleanroomAreaDelete" type="button" aria-pressed="${areaDeleting}">刪除</button>
    </div>`:''}
   ${pointEditing?`<label class="field">點位編號<input id="cleanroomPointId" maxlength="40" value="${esc(cleanroomDraft.pointId??'')}"></label>
    <div class="cleanroom-modes cleanroom-point-modes" role="group" aria-label="點位動作">
     <button id="cleanroomPointPlace" type="button" aria-pressed="${pointPlacing}">放置</button>
     <button id="cleanroomPointMove" type="button" aria-pressed="${pointMoving}">移動</button>
     <button id="cleanroomPointDelete" type="button" aria-pressed="${pointDeleting}">刪除</button>
    </div>`:''}
   <button id="cleanroomSave" type="button" class="primary cleanroom-save">儲存</button>
  </section>`:''}
  <figure class="cleanroom-plan"><svg id="cleanroomMap" viewBox="${viewBox}" role="${canPlace||deleting||moving||areaEditing||pointEditing?'group':'img'}" aria-label="${plan.title} 平面外框">
   <image href="${plan.src}" width="${plan.imageWidth}" height="${plan.imageHeight}"/>
   <g transform="${transform}">${cleanroomMarkers(items,deleting,scaleX,scaleY,moving)}</g>
   <g class="cleanroom-areas${areaDeleting?' is-deleting':''}" data-area-type="${areaType}" transform="${gridTransform}">
    <g class="cleanroom-area-edges" aria-hidden="true">${areaShapes.map(({path})=>`<path class="cleanroom-area-outline" d="${path}"/>`).join('')}</g>
    ${areaShapes.map(({id,path,label:{x,y,width,height}},index)=>{
     const fontSize=Math.min(5,height*.6,width/(Math.max(1,[...id].length)*.75+.4));
     const deleteControl=areaDeleting?` data-delete-area="${index}" role="button" tabindex="0" aria-label="刪除區域 ${esc(id)}"`:'';
     const hit=areaDeleting?`<path class="cleanroom-area-hit" d="${path}"/>`:'';
     return `<g${deleteControl}><title>${esc(id)}</title><path d="${path}"/>${hit}<text x="${x+width-.5}" y="${y+height-.45}" font-size="${fontSize}">${esc(id)}</text></g>`;
    }).join('')}
   </g>
   <g class="cleanroom-points${pointDeleting?' is-deleting':''}${pointMoving?' is-moving':''}" transform="${gridTransform}">
    ${visiblePoints.map(({x,y,id},index)=>`<g${pointDeleting?` data-delete-point="${index}" role="button" tabindex="0" aria-label="刪除點位 ${esc(id)}"`:pointMoving?` data-move-point="${index}" aria-label="移動點位 ${esc(id)}"`:''}><title>${esc(id)}</title><rect x="${x}" y="${y}" width="1" height="1"/><text x="${x+1.3}" y="${y+.5}" font-size="2.4">${esc(id)}</text></g>`).join('')}
   </g>
   ${canPlace||areaDrawing||pointPlacing?`<g id="cleanroomGridLayer" transform="${gridTransform}" tabindex="0" role="button" aria-label="選取格子，使用方向鍵移動">
    ${[...gridRows].flatMap(([y,runs])=>runs.map(([left,right])=>`<rect class="cleanroom-cell" x="${left}" y="${y}" width="${right-left}" height="1" aria-hidden="true"/>`)).join('')}
    <rect id="cleanroomSelection" class="cleanroom-selection" visibility="hidden"/>
   </g>`:''}
  </svg>${cleanroomLegend(items)}</figure>
 </div></div>`;
 if($('cleanroomExport'))$('cleanroomExport').onclick=()=>openCleanroomExport();
 const select=$('cleanroomItemType'),map=$('cleanroomMap');
 const placementId=areaEditing?areaInput:pointEditing?()=>$('cleanroomPointId').value.trim():equipmentId;
 bindCleanroomViewport(map,plan,view,()=>areaDrawing||canPlace||pointPlacing);
 $('cleanroomAreaType').onchange=event=>{
  selectedCleanroomAreaType=event.target.value;
  if(areaEditing&&selectedCleanroomAreaType==='none')Object.assign(cleanroomDraft,{target:'equipment',areaDeleting:false});
  cleanroomTool=selectedCleanroomAreaType==='none'?'equipment':'area';
  renderCleanroomPlans();
  $('cleanroomAreaType').focus();
 };
 const setTarget=target=>{
  if(!canEditCleanroom()||!drafting)return;
  Object.assign(cleanroomDraft,{target,placing:false,moving:false,deleting:false,areaDeleting:false,areaDrawing:false,pointPlacing:false,pointMoving:false,pointDeleting:false});
  if(target==='area'&&selectedCleanroomAreaType==='none')selectedCleanroomAreaType=cleanroomAreaTypes[1][0];
  // Points are always placed on the machine plan with the dust-monitoring areas.
  if(target==='point'){selectedCleanroomItemType='machine';selectedCleanroomAreaType='dust'}
  cleanroomTool=target==='area'?'area':'equipment';
  renderCleanroomPlans();
  $({area:'cleanroomTargetArea',point:'cleanroomTargetPoint'}[target]??'cleanroomTargetEquipment').focus();
 };
 if($('cleanroomTargetPoint'))$('cleanroomTargetPoint').onclick=()=>setTarget('point');
 const pointInputField=$('cleanroomPointId');
 if(pointInputField)pointInputField.oninput=()=>{cleanroomDraft.pointId=pointInputField.value};
 const pointModes={cleanroomPointPlace:['pointPlacing',pointPlacing],cleanroomPointMove:['pointMoving',pointMoving],cleanroomPointDelete:['pointDeleting',pointDeleting]};
 for(const [id,[flag,on]] of Object.entries(pointModes)){
  if(!$(id))continue;
  $(id).onclick=()=>{
   for(const [other] of Object.values(pointModes))cleanroomDraft[other]=false;
   cleanroomDraft[flag]=!on;
   renderCleanroomPlans();
   $(id).focus();
  };
 }
 if($('cleanroomTargetEquipment'))$('cleanroomTargetEquipment').onclick=()=>setTarget('equipment');
 if($('cleanroomTargetArea'))$('cleanroomTargetArea').onclick=()=>setTarget('area');
 const areaInputField=$('cleanroomAreaId');
 if(areaInputField)areaInputField.oninput=()=>{cleanroomDraft.areaId=areaInputField.value};
 const areaDeleteMode=$('cleanroomAreaDelete');
 const areaDrawMode=$('cleanroomAreaDraw');
 if(areaDrawMode)areaDrawMode.onclick=()=>{
  cleanroomDraft.areaDrawing=!areaDrawing;
  cleanroomDraft.areaDeleting=false;
  renderCleanroomPlans();
  $('cleanroomAreaDraw').focus();
 };
 if(areaDeleteMode)areaDeleteMode.onclick=()=>{
  cleanroomDraft.areaDeleting=!areaDeleting;
  cleanroomDraft.areaDrawing=false;
  renderCleanroomPlans();
  $('cleanroomAreaDelete').focus();
 };
 select.onchange=()=>{
  selectedCleanroomItemType=select.value;
  cleanroomTool='equipment';
  renderCleanroomPlans();
  $('cleanroomItemType').focus();
 };
 $('cleanroomFloor').onchange=event=>{
  cleanroomView={x:0,y:0,zoom:1};
  selectedCleanroomPlan=Number(event.target.value);
  renderCleanroomPlans();
  $('cleanroomFloor').focus();
 };
 function collides(item,existing){
  const tolerance=1e-6;
  return existing.floor===item.floor&&
   item.x<existing.x+(existing.width??legacyCleanroomItemSize)-tolerance&&existing.x<item.x+(item.width??legacyCleanroomItemSize)-tolerance&&
   item.y<existing.y+(existing.height??legacyCleanroomItemSize)-tolerance&&existing.y<item.y+(item.height??legacyCleanroomItemSize)-tolerance;
 }
 const input=$('cleanroomEquipmentId');
 const startEquipmentDraft=()=>({target:'equipment',added:[],removed:new Set(),areas:[],removedAreas:new Set(),areaId:'',points:[],removedPoints:new Set(),pointId:'',deleting:false,areaDeleting:false,placing:false,prefix:'',suffix:'',sizes:{}});
 const toggleEdit=()=>{
  if(!canEditCleanroom())return;
  if(!drafting){
   cleanroomDraft=startEquipmentDraft();
   if(cleanroomTool==='area'&&selectedCleanroomAreaType!=='none')cleanroomDraft.target='area';
  }
  else{
   const latest=cleanroomItems().filter(item=>!cleanroomDraft.removed.has(cleanroomItemKey(item)));
   const available=cleanroomDraft.added.filter(item=>!latest.some(existing=>!legacyCleanroomStructureTypes.has(existing.type)&&collides(item,existing)));
   if(available.length!==cleanroomDraft.added.length){
    cleanroomDraft.added=available;
    renderCleanroomPlans();
    toast('部分方格已有人使用。請重新放置這些物件，其餘新增項目仍在草稿中。');
    return;
   }
   const sizes=cleanroomDraft.sizes;
   if(Object.keys(sizes).length)db.settings.cleanroomSizes={...db.settings.cleanroomSizes,...sizes};
   const removedAreas=cleanroomDraft.removedAreas,newAreas=cleanroomDraft.areas;
   if(removedAreas.size||newAreas.length)db.settings.cleanroomAreas=[...(db.settings.cleanroomAreas??[]).filter(area=>!removedAreas.has(cleanroomAreaKey(area))),...newAreas];
   const removedPoints=cleanroomDraft.removedPoints,newPoints=cleanroomDraft.points;
   if(removedPoints.size||newPoints.length)db.settings.cleanroomPoints=[...(db.settings.cleanroomPoints??[]).filter(point=>!removedPoints.has(cleanroomPointKey(point))),...newPoints];
   if(cleanroomDraft.added.length||cleanroomDraft.removed.size||removedAreas.size||newAreas.length||removedPoints.size||newPoints.length||Object.keys(sizes).length){
    db.settings.cleanroomItems=[...latest,...cleanroomDraft.added];
    persist();
   }
   cleanroomDraft=null;
  }
  renderCleanroomPlans();
  (drafting?$('cleanroomEdit'):$('cleanroomPlacementMode'))?.focus();
 };
 if($('cleanroomEdit'))$('cleanroomEdit').onclick=toggleEdit;
 if($('cleanroomSave'))$('cleanroomSave').onclick=toggleEdit;
 const deleteMode=$('cleanroomDelete');
 if(deleteMode)deleteMode.onclick=()=>{
  if(!canEditCleanroom()||areaEditing)return;
  cleanroomTool='equipment';
  cleanroomDraft??=startEquipmentDraft();
  cleanroomDraft.deleting=!deleting;
  cleanroomDraft.moving=false;
  cleanroomDraft.placing=false;
  renderCleanroomPlans();
  $('cleanroomDelete').focus();
 };
 const moveMode=$('cleanroomMove');
 if(moveMode)moveMode.onclick=()=>{
  if(!canEditCleanroom()||areaEditing)return;
  cleanroomTool='equipment';
  cleanroomDraft??=startEquipmentDraft();
  cleanroomDraft.moving=!moving;
  cleanroomDraft.deleting=false;
  cleanroomDraft.placing=false;
  renderCleanroomPlans();
  $('cleanroomMove').focus();
 };
 const rotateMode=$('cleanroomRotate');
 if(rotateMode)rotateMode.onclick=()=>{
  if(!canEditCleanroom()||!editing)return;
  cleanroomDraft.rotated=!rotated;
  renderCleanroomPlans();
  $('cleanroomRotate').focus();
 };
 if(pointMoving){
  // Drag a point onto another plan cell; it snaps to the cell under the pointer and lands on release.
  const cellAt=event=>{
   const point=new DOMPoint(event.clientX,event.clientY).matrixTransform(map.getScreenCTM().inverse());
   return {x:Math.floor((point.x-plan.gridOrigin[0])/plan.gridStep),y:Math.floor((point.y-plan.gridOrigin[1])/plan.gridStep)};
  };
  let drag=null;
  const free=(cell,point)=>isInside({...cell,width:1,height:1})&&!visiblePoints.some(other=>other!==point&&other.x===cell.x&&other.y===cell.y);
  map.onpointerdown=event=>{
   const marker=event.target.closest('[data-move-point]');
   if(!marker||event.button!==0||!event.isPrimary||!canEditCleanroom())return;
   const point=visiblePoints[Number(marker.dataset.movePoint)];
   if(!point)return;
   event.stopPropagation();
   event.preventDefault();
   drag={id:event.pointerId,point,marker,cell:{x:point.x,y:point.y}};
   marker.classList.add('is-dragging');
   map.setPointerCapture(event.pointerId);
  };
  map.onpointermove=event=>{
   if(drag?.id!==event.pointerId)return;
   const cell=cellAt(event);
   if(cell.x===drag.cell.x&&cell.y===drag.cell.y)return;
   drag.cell=cell;
   drag.marker.setAttribute('transform',`translate(${cell.x-drag.point.x} ${cell.y-drag.point.y})`);
   drag.marker.classList.toggle('is-move-invalid',!free(cell,drag.point));
  };
  map.onpointerup=event=>{
   if(drag?.id!==event.pointerId)return;
   const {point,cell}=drag;drag=null;
   if(cell.x===point.x&&cell.y===point.y){renderCleanroomPlans();return}
   if(!free(cell,point)){toast('這個位置超出平面圖或已有點位，已放回原位');renderCleanroomPlans();return}
   const draftIndex=cleanroomDraft.points.indexOf(point);
   if(draftIndex>=0)cleanroomDraft.points.splice(draftIndex,1);
   else cleanroomDraft.removedPoints.add(cleanroomPointKey(point));
   cleanroomDraft.points.push({...point,...cell});
   renderCleanroomPlans();
  };
  map.onpointercancel=event=>{if(drag?.id===event.pointerId){drag=null;renderCleanroomPlans()}};
 }
 if(moving){
  // Drag a marker with the left button; it snaps to whole grid cells and is placed on release.
  const toGrid=event=>{
   const point=new DOMPoint(event.clientX,event.clientY).matrixTransform(map.getScreenCTM().inverse());
   return {x:(point.x-plan.gridOrigin[0])/plan.gridStep,y:(point.y-plan.gridOrigin[1])/plan.gridStep};
  };
  const itemCells=item=>({
   x:Math.round((plan.origin[0]+item.x*scaleX-plan.gridOrigin[0])/plan.gridStep),
   y:Math.round((plan.origin[1]+item.y*scaleY-plan.gridOrigin[1])/plan.gridStep),
   width:Math.max(1,Math.round((item.width??legacyCleanroomItemSize)*scaleX/plan.gridStep)),
   height:Math.max(1,Math.round((item.height??legacyCleanroomItemSize)*scaleY/plan.gridStep))});
  let move=null;
  const target=area=>({...move.cells,x:area.x,y:area.y});
  const fits=(area,item)=>isInside(area)&&!items.some(other=>other!==item&&collides(storedArea(area),other));
  map.onpointerdown=event=>{
   const marker=event.target.closest('[data-move-item]');
   if(!marker||event.button!==0||!event.isPrimary||!canEditCleanroom())return;
   const item=items[Number(marker.dataset.moveItem)];
   if(!item)return;
   event.stopPropagation();
   event.preventDefault();
   const cells=itemCells(item);
   move={id:event.pointerId,item,marker,cells,start:toGrid(event),area:{...cells}};
   marker.classList.add('is-dragging');
   map.setPointerCapture(event.pointerId);
  };
  map.onpointermove=event=>{
   if(move?.id!==event.pointerId)return;
   const point=toGrid(event);
   const area=target({x:move.cells.x+Math.round(point.x-move.start.x),y:move.cells.y+Math.round(point.y-move.start.y)});
   if(area.x===move.area.x&&area.y===move.area.y)return;
   move.area=area;
   const dx=(area.x-move.cells.x)*plan.gridStep/scaleX,dy=(area.y-move.cells.y)*plan.gridStep/scaleY;
   move.marker.setAttribute('transform',`translate(${dx} ${dy})`);
   move.marker.classList.toggle('is-move-invalid',!fits(area,move.item));
  };
  const finish=event=>{
   if(move?.id!==event.pointerId)return;
   const {item,area,cells}=move;move=null;
   if(area.x===cells.x&&area.y===cells.y){renderCleanroomPlans();return}
   if(!fits(area,item)){toast('這個位置超出平面圖或已有物件，已放回原位');renderCleanroomPlans();return}
   const moved={...item,...storedArea(area)};
   const draftIndex=cleanroomDraft.added.indexOf(item);
   if(draftIndex>=0)cleanroomDraft.added[draftIndex]=moved;
   else{cleanroomDraft.removed.add(cleanroomItemKey(item));cleanroomDraft.added.push(moved)}
   renderCleanroomPlans();
  };
  map.onpointerup=finish;
  map.onpointercancel=event=>{if(move?.id===event.pointerId){move=null;renderCleanroomPlans()}};
 }
 if(deleting||areaDeleting||pointDeleting){
  const removeItem=target=>{
   const pointControl=target.closest('[data-delete-point]');
   if(pointControl&&canEditCleanroom()){
    const point=visiblePoints[Number(pointControl.dataset.deletePoint)];
    if(!point)return;
    const draftIndex=cleanroomDraft.points.indexOf(point);
    if(draftIndex>=0)cleanroomDraft.points.splice(draftIndex,1);
    else cleanroomDraft.removedPoints.add(cleanroomPointKey(point));
    renderCleanroomPlans();
    $('cleanroomPointDelete').focus();
    return;
   }
   const areaControl=target.closest('[data-delete-area]');
   if(areaControl&&canEditCleanroom()){
    const shape=areaShapes[Number(areaControl.dataset.deleteArea)];
    if(!shape)return;
    for(const area of shape.members){
     const draftIndex=cleanroomDraft.areas.indexOf(area);
     if(draftIndex>=0)cleanroomDraft.areas.splice(draftIndex,1);
     else cleanroomDraft.removedAreas.add(cleanroomAreaKey(area));
    }
    renderCleanroomPlans();
    $('cleanroomAreaDelete').focus();
    return;
   }
   const marker=target.closest('[data-delete-item]');
   if(!marker||!canEditCleanroom())return;
   const item=items[Number(marker.dataset.deleteItem)];
   if(!item)return;
   const draftIndex=cleanroomDraft.added.indexOf(item);
   if(draftIndex>=0)cleanroomDraft.added.splice(draftIndex,1);
   else cleanroomDraft.removed.add(cleanroomItemKey(item));
   renderCleanroomPlans();
   $('cleanroomDelete').focus();
  };
  map.onclick=event=>removeItem(event.target);
  map.onkeydown=event=>{
   if(!event.target.closest('[data-delete-item],[data-delete-area],[data-delete-point]')||!['Enter',' '].includes(event.key))return;
   event.preventDefault();
   removeItem(event.target);
  };
 }
 const placementMode=$('cleanroomPlacementMode');
 if(placementMode)placementMode.onclick=()=>{
  if(!canEditCleanroom())return;
  cleanroomDraft.placing=!canPlace;
  cleanroomDraft.moving=false;
  cleanroomDraft.deleting=false;
  renderCleanroomPlans();
  if(input)$('cleanroomEquipmentId').value=input.value;
  $('cleanroomPlacementMode').focus();
 };
 if(editing&&machine){
  const kind=$('cleanroomMachineType'),prefix=$('cleanroomPrefix'),suffix=$('cleanroomSuffix');
  kind.onchange=()=>{
   cleanroomDraft.machineType=kind.value;
   renderCleanroomPlans();
   $('cleanroomMachineType').focus();
  };
  prefix.oninput=()=>{cleanroomDraft.prefix=prefix.value};
  suffix.oninput=()=>{cleanroomDraft.suffix=suffix.value};
 }
 if(!canPlace&&!areaDrawing&&!pointPlacing)return;
 const selection=$('cleanroomSelection'),grid=$('cleanroomGridLayer');
 const [firstRow,firstRuns]=gridRows.entries().next().value;
 let activeCell={x:firstRuns[0][0],y:firstRow},drag=null;
 function areaBetween(start,end){
  if(pointEditing)return {...end,width:1,height:1};
  if(preset&&!areaEditing)return {...start,...size};
  return {x:Math.min(start.x,end.x),y:Math.min(start.y,end.y),
   width:Math.abs(end.x-start.x)+1,height:Math.abs(end.y-start.y)+1};
 }
 function isInside(area){
  for(let y=area.y;y<area.y+area.height;y++){
   if(!gridRows.get(y)?.some(([left,right])=>area.x>=left&&area.x+area.width<=right))return false;
  }
  return true;
 }
 function storedArea(area){
  return {floor:plan.title,
   x:(plan.gridOrigin[0]+area.x*plan.gridStep-plan.origin[0])/scaleX,
   y:(plan.gridOrigin[1]+area.y*plan.gridStep-plan.origin[1])/scaleY,
   width:area.width*plan.gridStep/scaleX,height:area.height*plan.gridStep/scaleY};
 }
 function fitArea(area){
  // Bounding box of the plan cells covered by a box that may reach past the plan.
  let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity;
  for(let y=area.y;y<area.y+area.height;y++)for(const [start,end] of gridRows.get(y)||[]){
   const from=Math.max(start,area.x),to=Math.min(end,area.x+area.width);
   if(from>=to)continue;
   left=Math.min(left,from);right=Math.max(right,to);top=Math.min(top,y);bottom=Math.max(bottom,y+1);
  }
  return left<right?{x:left,y:top,width:right-left,height:bottom-top}:null;
 }
 function occupied(area){return !areaEditing&&items.some(item=>collides(storedArea(area),item))}
 const pointAt=area=>visiblePoints.some(point=>point.x===area.x&&point.y===area.y);
 function paintSelection(area){
  for(const [key,value] of Object.entries(area))selection.setAttribute(key,value);
  selection.classList.toggle('is-invalid',areaEditing?!fitArea(area):pointEditing?!isInside(area)||pointAt(area):!isInside(area)||occupied(area));
  selection.setAttribute('visibility','visible');
 }
 function place(area){
  const id=placementId();
  if(pointEditing){
   if(!id){toast('請先輸入點位編號');$('cleanroomPointId').focus();return}
   if(!isInside(area)||pointAt(area))return;
   cleanroomDraft.points.push({floor:plan.title,id,x:area.x,y:area.y});
   // The last run of digits steps up by one and keeps its width (P09 → P10).
   cleanroomDraft.pointId=id.replace(/(\d+)(?!.*\d)/,digits=>String(BigInt(digits)+1n).padStart(digits.length,'0'));
   renderCleanroomPlans();
   $('cleanroomPointId').focus();
   return;
  }
  if(areaEditing){
   if(!id){toast('請先輸入區域編號');$('cleanroomAreaId').focus();return}
   area=fitArea(area);
   if(!area)return;
   const box={floor:plan.title,type:areaType,id,...area};
   // Overlapping boxes with the same ID are kept as separate boxes and drawn as one outline.
   if(!visibleAreas.some(other=>other.id===id&&other.x<=box.x&&other.y<=box.y&&other.x+other.width>=box.x+box.width&&other.y+other.height>=box.y+box.height))cleanroomDraft.areas.push(box);
   renderCleanroomPlans();
   $('cleanroomAreaId').focus();
   return;
  }
  if(!id){const badSerial=machine&&cleanroomDraft.suffix!=='';toast(badSerial?'序號只能是數字':'請先輸入編號');flagInvalid($(badSerial?'cleanroomSuffix':machine?'cleanroomPrefix':'cleanroomEquipmentId'));return}
  if(!isInside(area)){toast('選取範圍須在平面圖內');return}
  if(occupied(area)){toast('選取範圍已有物件，請選其他方格');return}
  cleanroomDraft.added.push({type:selectedCleanroomItemType,equipmentId:id,...(machine?{machineType}:{}),...storedArea(area)});
  if(machine&&cleanroomDraft.suffix){
   const next=String(BigInt(cleanroomDraft.suffix)+1n).padStart(cleanroomDraft.suffix.length,'0');
   cleanroomDraft.suffix=next.length<=12?next:'';
  }
  renderCleanroomPlans();
  $(machine?(cleanroomDraft.suffix?'cleanroomSuffix':'cleanroomPrefix'):'cleanroomEquipmentId').focus();
 }
 function pointerPosition(event){
  const point=new DOMPoint(event.clientX,event.clientY).matrixTransform(grid.getScreenCTM().inverse());
  return {x:Math.floor(point.x),y:Math.floor(point.y)};
 }
 map.onpointerdown=event=>{
  if(!event.target.closest('.cleanroom-cell')||event.button!==0||!event.isPrimary)return;
  drag={id:event.pointerId,start:pointerPosition(event)};
  map.setPointerCapture(event.pointerId);
 };
 map.onpointermove=event=>{
  const point=pointerPosition(event);
  if(drag?.id===event.pointerId)paintSelection(areaBetween(drag.start,point));
  else if(event.target.closest('.cleanroom-cell'))paintSelection(areaBetween(point,point));
  else selection.setAttribute('visibility','hidden');
 };
 map.onpointerup=event=>{
  if(drag?.id!==event.pointerId)return;
  const area=areaBetween(drag.start,pointerPosition(event));
  drag=null;
  selection.setAttribute('visibility','hidden');
  place(area);
 };
 map.onpointerleave=()=>{if(!drag)selection.setAttribute('visibility','hidden')};
 map.onlostpointercapture=()=>{
  drag=null;
  selection.setAttribute('visibility','hidden');
 };
 grid.onfocus=()=>paintSelection(areaBetween(activeCell,activeCell));
 grid.onblur=()=>selection.setAttribute('visibility','hidden');
 grid.onkeydown=event=>{
  if(event.key==='Enter'||event.key===' '){event.preventDefault();place(areaBetween(activeCell,activeCell));return}
  const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
  if(!delta)return;
  event.preventDefault();
  const point={x:activeCell.x+delta[0],y:activeCell.y+delta[1]},area=areaBetween(point,point);
  if(!isInside({ ...point,width:1,height:1 }))return;
  activeCell=point;
  grid.setAttribute('aria-label',`第 ${point.y+1} 列，第 ${point.x+1} 欄`);
  paintSelection(area);
 };
}
function renderEquipmentManagement(){
 $('content').innerHTML=`<div class="equipment-site-workspace"><div class="toolbar">
  <input id="equipmentSiteSearch" class="search vendor-info-search" aria-label="搜尋設備" placeholder="搜尋" value="${esc(equipmentSiteSearch)}">
 </div><div id="equipmentSiteRows" class="equipment-site-columns">${equipmentManagementPanels()}</div></div>`;
 const search=$('equipmentSiteSearch'),body=$('equipmentSiteRows');
 body.addEventListener('toggle',event=>{
  const group=event.target;
  if(!group.matches('details[data-site-group]')||equipmentSiteSearch.trim())return;
  if(group.open)openEquipmentSiteGroups.add(group.dataset.siteGroup);
  else openEquipmentSiteGroups.delete(group.dataset.siteGroup);
 },true);
 search.oninput=event=>{
  if(event.isComposing)return;
  equipmentSiteSearch=search.value;
  body.innerHTML=equipmentManagementPanels();
 };
 search.oncompositionend=search.oninput;
 body.onchange=event=>{
  const {equipmentKey,equipmentType}=event.target.dataset;
  if(!equipmentKey&&!equipmentType)return;
  const keys=equipmentType?(equipmentManagementGroups().get(equipmentType)||[])
   .filter(row=>equipmentSite(row)==='unassigned').map(equipmentSiteKey):[equipmentKey];
  updateEquipmentSites(keys,event.target.value);
 };
 body.onclick=event=>{
  const button=event.target.closest('[data-edit-equipment-site]');
  if(!button||(window.Cloud&&!Cloud.isAdmin()))return;
  const key=button.dataset.editEquipmentSite;
  const row=db.rows.find(row=>equipmentSiteKey(row)===key);
  if(!row)return;
  modal('編輯廠區分類',`<label class="field">${esc([row.id,row.name].filter(Boolean).join(' '))}<select id="editEquipmentSite">${equipmentSiteOptions(equipmentSite(row))}</select></label>`,()=>{
   updateEquipmentSites([key],$('editEquipmentSite').value);
   closeModal();
  });
 };
}
function renderUserManagement(){
 const content=$('content');
 content.innerHTML=`<section class="panel"><div class="toolbar"><span class="spacer"></span><button id="addCalibrationUser" class="primary" type="button">新增使用者</button></div><p id="calibrationUsersStatus" role="status"></p><div id="calibrationUsersTable" class="tablewrap"></div></section>`;
 const status=$('calibrationUsersStatus'),table=$('calibrationUsersTable'),add=$('addCalibrationUser');
 add.onclick=()=>editCalibrationAccount();
 const loadingUsers=Cloud.users();
 // The ring spins on the settings entry until the account list arrives.
 queueMicrotask(()=>withButtonBusy(()=>loadingUsers.catch(()=>{}),document.querySelector('[data-settings-section="users"]')));
 loadingUsers.then(users=>{
  if(!table.isConnected||!canManageUsers())return;
  status.textContent=users.length?'':'目前沒有帳號';
  if(!users.length)return;
  table.innerHTML=`<table><thead><tr><th>姓名</th><th>角色</th><th>帳號</th><th aria-label="操作"></th></tr></thead><tbody>${users.map((user,index)=>`<tr><td>${esc(user.display_name)}</td><td>${user.role==='admin'?'管理者':'使用者'}</td><td>${esc(user.account)}</td><td class="calibration-user-actions"><div class="registry-actions"><button type="button" class="registry-edit" data-user-edit="${index}" aria-label="編輯" title="編輯">${registryActionIcons.edit}</button>${user.role!=='admin'&&/^[a-z0-9][a-z0-9_-]{0,39}$/.test(user.account)?`<button type="button" class="registry-delete" data-user-delete="${index}" aria-label="刪除帳號" title="刪除帳號">${registryActionIcons.delete}</button>`:''}</div></td></tr>`).join('')}</tbody></table>`;
  table.querySelectorAll('[data-user-edit]').forEach(button=>{button.onclick=()=>editCalibrationUser(users[button.dataset.userEdit])});
  table.querySelectorAll('[data-user-delete]').forEach(button=>{button.onclick=()=>deleteCalibrationAccount(users[button.dataset.userDelete])});
 }).catch(error=>{if(status.isConnected)status.textContent=Cloud.userManagementError(error)});
}
function deleteCalibrationAccount(user){
 modal('刪除帳號',`<div id="calibrationUserDelete"><p>確定刪除 <strong>${esc(user.display_name)}（${esc(user.account)}）</strong>？刪除後此帳號無法登入。</p><p data-user-error role="alert"></p></div>`,async()=>{
  await submitCalibrationUser($('calibrationUserDelete'),()=>Cloud.manageAccount({action:'delete',userId:user.user_id}));
 },'確認刪除');
}
function editCalibrationAccount(user){
 const create=!user;
 modal(create?'新增使用者':'重設密碼',`<form id="calibrationAccountForm" class="formgrid">${create?'<label class="field">帳號<input name="account" required maxlength="40" pattern="[A-Za-z0-9][A-Za-z0-9_\\-]{0,39}" autocomplete="off"></label><label class="field">姓名<input name="name" required maxlength="80"></label>':`<p class="full">${esc(user.display_name)}（${esc(user.account)}）</p>`}<label class="field full">${create?'初始密碼':'新密碼'}<input name="password" type="password" minlength="6" maxlength="72" required autocomplete="new-password"></label><p class="full" data-user-error role="alert"></p></form>`,async()=>{
  const form=$('calibrationAccountForm');if(!form.reportValidity())return;
  const values=Object.fromEntries(new FormData(form));
  await submitCalibrationUser(form,()=>Cloud.manageAccount(create?{action:'create',...values}:{action:'reset',userId:user.user_id,password:values.password}));
 });
 $('calibrationAccountForm').onsubmit=event=>{event.preventDefault();$('modalSave').click()};
}
function editCalibrationUser(user){
 const isAdmin=user.role==='admin',hiddenFor=pageHiddenList(user.user_id);
 modal('編輯使用者',`<form id="calibrationUserEditForm">
  <label class="field">姓名<input name="name" required maxlength="80" value="${esc(user.display_name)}"></label>
  <div class="calibration-login-fields">
   <label class="field">帳號<input name="account" required maxlength="254" value="${esc(user.account)}" autocomplete="off" autocapitalize="none"></label>
   <label class="field">密碼<input name="password" type="text" minlength="6" maxlength="72"  autocomplete="new-password" autocapitalize="none" spellcheck="false"></label>
  </div>
  ${isAdmin?'':`<div class="calibration-permissions"><div class="permission-head"><span>權限</span><span class="permission-bulk"><button type="button" onclick="setAllPermissions(this,'read')">全部唯讀</button><button type="button" onclick="setAllPermissions(this,'edit')">全部編輯</button></span></div>${PERMISSION_GROUPS.map(([group,keys])=>`<div class="permission-group"><h4>${group}</h4>${keys.filter(key=>Cloud.features[key]).map(key=>`<div class="permission-row" role="radiogroup" aria-label="${esc(Cloud.features[key])}"><span>${esc(Cloud.features[key])}</span><span class="permission-switch"><label><input type="radio" name="permission-${key}" value="hidden" ${hiddenFor.includes(key)?'checked':''}><span>隱藏</span></label><label><input type="radio" name="permission-${key}" value="read" ${!hiddenFor.includes(key)&&!user.permissions.includes(key)?'checked':''}><span>唯讀</span></label><label><input type="radio" name="permission-${key}" value="edit" ${!hiddenFor.includes(key)&&user.permissions.includes(key)?'checked':''}><span>編輯</span></label></span></div>`).join('')}</div>`).join('')}</div>`}
  <p data-user-error role="alert"></p></form>`,async()=>{
  const form=$('calibrationUserEditForm');if(!form.reportValidity())return;
  const values=new FormData(form);
  const name=values.get('name').trim();
  const account=values.get('account').trim().toLowerCase();
  const password=values.get('password');
  const accountChanged=account!==user.account.toLowerCase();
  const error=form.querySelector('[data-user-error]');
  if(!name){error.textContent='請輸入姓名。';return}
  if(accountChanged&&!/^[a-z0-9][a-z0-9_-]{0,39}$/.test(account)){error.textContent='新帳號請使用 1 至 40 個英文字母、數字、底線或連字號。';return}
  const permissions=isAdmin?null:Object.keys(Cloud.features).filter(key=>values.get('permission-'+key)==='edit');
  await submitCalibrationUser(form,async()=>{
   await Cloud.saveUserProfile(user.user_id,name,permissions);
   if(!isAdmin){const hidden=Object.keys(Cloud.features).filter(key=>values.get('permission-'+key)==='hidden');db.settings.hiddenPages??={};if(hidden.length)db.settings.hiddenPages[user.user_id]=hidden;else delete db.settings.hiddenPages[user.user_id];persist()}
   if(accountChanged||password){
    try{
     await Cloud.manageAccount({action:'credentials',userId:user.user_id,...(accountChanged?{account}:{}),...(password?{password}:{})});
    }catch(error){
     throw Error('PROFILE_SAVED:'+Cloud.userManagementError(error));
    }
   }
  });
 });
 const form=$('calibrationUserEditForm');
 $('dialog').addEventListener('close',()=>{form.elements.password.value=''}, {once:true});
 form.onsubmit=event=>{event.preventDefault();$('modalSave').click()};
}
async function submitCalibrationUser(form,action){
 const button=$('modalSave');setButtonBusy(button,true);
 try{
  await action();
  if(form.isConnected){closeModal();render();toast('已儲存')}
 }catch(error){if(form.isConnected)form.querySelector('[data-user-error]').textContent=Cloud.userManagementError(error)}
 finally{setButtonBusy(button,false)}
}
const PERMISSION_GROUPS=[['量測設備校驗管理',['registry','report']],['外校管理',['external','vendors','reminders']],['內校管理',['internal','internalPaper','cleanroom']]];
function setAllPermissions(button,value){button.closest('form').querySelectorAll(`.permission-switch input[value="${value}"]`).forEach(input=>input.checked=true)}
function renderPage(){const showUserManagement=canManageUsers();if(page==='settings'&&!showUserManagement)page='dashboard';if(pageHidden(page))page='dashboard';document.body.dataset.page=page;closeRegistryFilter();let ms=months();if(!['report','dashboard','vendors','reminders','users','equipment','cleanroom','settings','internalPaper'].includes(page)&&!ms.includes(month))month=ms.includes(today().slice(0,7))?today().slice(0,7):ms.at(-1)||'';if(filterMemoryMonth!==month){saveMonthlyFilters();loadMonthlyFilters()}$('nav').innerHTML=nav.map(([g,items])=>[g,items.filter(([id])=>(id!=='settings'||showUserManagement)&&!pageHidden(id))]).filter(([,items])=>items.length).map(([g,items])=>`<div class="navgroup">${g?`<label>${g}</label>`:''}${items.filter(([id])=>id!=='settings'||showUserManagement).map(([id,t])=>`<button class="${page===id?'active':''} ${id==='registry'?'registry-nav-button':''}" aria-label="${esc(t)}" data-tooltip="${esc(t)}" ${page===id?'aria-current="page"':''} onclick="go('${id}')">${sidebarIcon(id)}<span class="sidebar-label">${t}</span>${id==='registry'&&hasMissingExternalVendor()?`<span class="registry-warning-badge" role="img" aria-label="${esc(missingExternalVendorNotice())}" title="${esc(missingExternalVendorNotice())}">!!!</span>`:''}</button>`).join('')}</div>`).join('');$('title').textContent=nav.flatMap(n=>n[1]).find(n=>n[0]===page)[1];if(page==='registry'&&hasMissingRegistryData())$('title').insertAdjacentHTML('beforeend',titleWarning('本月外校設備未填寫廠商'));$('monthbox').innerHTML=page==='dashboard'?'':!['calendar','import','registry','report','external','internal','vendors','reminders','users','equipment','cleanroom','settings','internalPaper'].includes(page)?`<select onchange="month=this.value;render()" ${ms.length?'':'disabled'}>${[...new Set([...ms,month])].filter(Boolean).sort().map(m=>`<option ${m===month?'selected':''}>${m}</option>`).join('')}</select>`:'';({dashboard:renderDashboard,calendar:renderCalendar,registry:renderRegistry,external:renderProgress,internal:renderProgress,vendors:renderVendorInfo,reminders:renderCalibrationReminders,users:renderUserManagement,equipment:renderEquipmentManagement,cleanroom:renderCleanroomPlans,internalPaper:renderInternalPaperReport,report:renderReport,import:renderImport,settings:renderSettings}[page])();
 // Measure the sidebar only after the page is in place, so the old page (a long registry, say) is never restyled just to be thrown away.
 updateSidebarIndicator()}
// Fixed monthly tasks start in the month this feature is first enabled.
function taiwanCalendarDay(date){
 const calendar=window.TAIWAN_OFFICE_CALENDAR,covered=!!calendar?.years.includes(Number(date.slice(0,4))),record=calendar?.days[date],weekday=new Date(date+'T12:00:00').getDay();
 if(covered)return {holiday:record?record[0]:false,label:record?.[1]||'',covered:true};
 return {holiday:weekday===0||weekday===6,label:'',covered:false};
}
function shortHolidayLabel(label){
 const names={'開國紀念日':'元旦','和平紀念日':'228','兒童節及民族掃墓節':'兒童／清明','兒童節':'兒童節','清明節':'清明','勞動節':'勞動節','孔子誕辰紀念日':'教師節','孔子誕辰紀念日/教師節':'教師節','臺灣光復暨金門古寧頭大捷紀念日':'光復節','行憲紀念日':'行憲日','農曆除夕':'除夕','補行上班':'補班','調整上班':'補班','國慶日':'國慶','中秋節':'中秋','端午節':'端午'};
 return names[label]||label;
}
function secondWeekLastWorkingDay(key){
 // Use the Monday–Sunday week containing the month's second Friday.
 const [year,month]=key.split('-').map(Number),first=new Date(year,month-1,1,12),friday=iso(new Date(year,month-1,1+(5-first.getDay()+7)%7+7,12));
 for(let offset=2;offset>=-4;offset--){const date=add(friday,offset);if(!taiwanCalendarDay(date).holiday)return date}
 return '';
}
function managedScheduleEvents(through){
 const entries=window.Cloud?.calendarSchedules?.()||[];
 return entries.flatMap(entry=>{
  const first=entry.start_date;
  const duration=Math.round((Date.parse(entry.end_date)-Date.parse(first))/86400000);
  const anchor=new Date(first+'T12:00:00');
  const events=[];
  let start=first;
  for(let index=1;start<=through;index++){
   const done=entry.completions[start]||'';
   events.push({id:entry.id+':'+start,name:entry.name,note:entry.note,start,end:add(start,duration),
    type:entry.category,done,actionDate:done,auto:false,schedule:entry});
   if(entry.recurrence==='none')break;
   if(entry.recurrence==='weekly'||entry.recurrence==='biweekly')start=add(first,index*(entry.recurrence==='weekly'?7:14));
   else{
    const next=new Date(anchor.getFullYear(),anchor.getMonth()+index,1,12);
    const last=new Date(next.getFullYear(),next.getMonth()+1,0).getDate();
    next.setDate(Math.min(anchor.getDate(),last));
    start=iso(next);
   }
   if(start<=events.at(-1).start)break;
  }
  return events;
 });
}
async function changeManagedSchedule(action,id,fields,dialog,legacyId){
 const button=$('modalSave');
 if(button&&dialog)setButtonBusy(button,true);
 try{
  if(legacyId)await Cloud.convertSchedule(legacyId,id,fields);
  else await Cloud.changeSchedule(action,id,fields);
  if(dialog&&$('modal').firstElementChild===dialog)closeModal();
 }catch(error){
  toast(error.message==='REVISION_CONFLICT'?'共用資料已變更，請重新載入後再編輯':'行程更新失敗，請稍後再試');
  if(button&&dialog)setButtonBusy(button,false);
  render();
 }
}
function syncScheduleVisibility(){
 const visibility=$('scheduleVisibility');
 const requiresSharing=$('scheduleCategory').value!=='manual';
 if(requiresSharing&&!visibility.disabled)visibility.dataset.manualChoice=visibility.value;
 if(!requiresSharing&&visibility.disabled)visibility.value=visibility.dataset.manualChoice||'private';
 visibility.disabled=requiresSharing;
 if(requiresSharing)visibility.value='shared';
}
function editCalendarSchedule(id,date){
 const entry=Cloud.calendarSchedules().find(item=>item.id===id);
 const legacy=id&&!entry&&Cloud.isAdmin()?db.manual.find(item=>item.id===id&&item.start):null;
 if(id&&!entry?.editable&&!legacy)return;
 const scheduleId=entry?.id||uid();
 const type=entry?.category||'manual',visibility=entry?.visibility||(legacy?'shared':'private');
 const start=entry?.start_date||legacy?.start||date,end=entry?.end_date||legacy?.end||start;
 const options=(items,value)=>items.map(([key,label])=>`<option value="${key}" ${key===value?'selected':''}>${label}</option>`).join('');
 modal(id?'編輯行程':'新增行程',`<div class="formgrid">
  <label class="field full">行程名稱<input id="en" required maxlength="300" value="${esc(entry?.name||legacy?.name||'')}"></label>
  <label class="field">類別<select id="scheduleCategory" onchange="syncScheduleVisibility()">${options([['manual','其他'],['internal','內校'],['external','外校']],type)}</select></label>
  <label class="field">可見對象<select id="scheduleVisibility" ${type==='manual'?'':'disabled'}>${options([['private','自己'],['shared','所有人']],visibility)}</select></label>
  <label class="field">開始日期（必填）<input id="es" type="date" required value="${esc(start)}" onchange="syncEventDates()"></label>
  <label class="field">結束日期（必填）<input id="ee" type="date" required value="${esc(end)}"></label>
  <label class="field full">固定行程<select id="scheduleRecurrence">${options([['none','不重複'],['weekly','每週'],['biweekly','每兩週'],['monthly','每月']],entry?.recurrence||'none')}</select></label>
  <label class="field full">備註<textarea id="note" maxlength="10000">${esc(entry?.note||legacy?.note||'')}</textarea></label>
 </div>`,()=>{
  const name=$('en').value.trim(),start_date=$('es').value,end_date=$('ee').value;
  if(!name){flagInvalid($('en'));return toast('請填寫行程名稱')}
  if(!start_date||!end_date||end_date<start_date)return toast('請填寫有效的起訖日期');
  const category=$('scheduleCategory').value;
  changeManagedSchedule(id?'update':'create',scheduleId,{name,start_date,end_date,category,
   visibility:category==='manual'?$('scheduleVisibility').value:'shared',recurrence:$('scheduleRecurrence').value,
   note:$('note').value},$('modal').firstElementChild,legacy?.id);
 });
 syncScheduleVisibility();
}
function deleteCalendarSchedule(id){
 const entry=Cloud.calendarSchedules().find(item=>item.id===id);
 if(entry?.editable&&confirm(entry.recurrence==='none'?'確定刪除行程？':'確定刪除整個固定行程系列？')){
  changeManagedSchedule('delete',id,{},$('modal').firstElementChild);
 }
}
function allEvents(through=today()){
 const groups=new Map();
 for(const row of db.rows){
  if(!row.date||(row.type==='內校'&&inactiveEquipment(row)))continue;
  const type=row.type==='內校'?'internal':'external';
  const name=type==='internal'?row.id.replace(/-[^-]+$/,''):row.type==='遊校'?'遊校_'+(row.vendor||'未指定廠商'):'外校'+row.mode+'_'+(row.vendor||'未指定廠商');
  const end=tourDateEnd(row);
  const id=[row.month,row.date,name].concat(end!==row.date?[end]:[]).join('|');
  if(!groups.has(id))groups.set(id,{id,name,start:row.date,end,type,rows:[],auto:true});
  groups.get(id).rows.push(row);
 }
 const scheduled=[];
 for(const event of groups.values()){
  const signature=event.rows.map(row=>row.key).sort().join(',');
  const saved=db.events[event.id];
  const state=saved?.signature===signature?saved:{};
  const sent=event.name.startsWith('外校寄出_')&&event.start<=today();
  scheduled.push({...event,signature,done:state.done||(sent?event.start:''),actionDate:state.actionDate||'',note:''});
 }
 return [...scheduled,...db.manual.filter(e=>e.start||!followUpPersonal()).map(e=>({...e,type:'manual',auto:false,followUp:!e.start})),...(followUpPersonal()?followUpItems().map(e=>({...e,start:'',end:'',type:'manual',auto:false,followUp:true})):[]),...managedScheduleEvents(through)];
}
function eventVisualType(e){return e.type==='external'&&(e.rows?.some(r=>r.type==='遊校')||e.name?.startsWith('遊校_'))?'tour':e.type}
function eventClass(e){return(!e.done&&e.end&&e.end<today()?'late':eventVisualType(e))+(e.done?' done':'')}
function eventAt(e,d){
 // Completed overdue items leave every original date, including multi-day schedules.
 if(e.done&&e.end&&e.done>e.end)return d===e.done;
 return !!e.start&&d>=e.start&&d<=e.end;
}
function eventsForDay(events,date){
 const groups=new Map(),result=[];
 for(const event of events.filter(e=>eventAt(e,date))){
  // Group equipment schedules for display; keep their original completion records independent.
  if(!event.auto||!event.rows){result.push(event);continue}
  const key=JSON.stringify([event.type,event.name]);
  if(!groups.has(key))groups.set(key,[]);
  groups.get(key).push(event);
 }
 for(const members of groups.values()){
  const representative=members.find(e=>!e.done)||members[0];
  const rows=members.flatMap(e=>e.rows.map(r=>({...r,calendarDone:!!e.done||e.type==='internal'&&complete(r)})));
  rows.sort((a,b)=>Number(a.calendarDone)-Number(b.calendarDone));
  const allDone=rows.every(row=>row.calendarDone);
  result.push({...representative,rows,firstEquipmentName:members[0].rows[0]?.name,
   done:allDone?representative.done||date:''});
 }
 // 外校 → 遊校 → 其他事項 → 內校
 const rank=e=>e.type==='external'?(String(e.name).startsWith('遊校_')?1:0):e.type==='internal'?3:2;
 return result.sort((a,b)=>rank(a)-rank(b));
}
function moveCalendarWeek(direction){calendarMonth='';offset+=direction;selectedWeek=true;render()}
function resetCalendarToday(){offset=0;calendarMonth='';selectedWeek=false;render()}
function toggleEvent(id,source=''){
 const e=allEvents().find(e=>e.id===id);if(!e)return;
 if(e.schedule){
  if(e.schedule.editable)return changeManagedSchedule('complete',e.schedule.id,{occurrence:e.start,done:!e.done});
  return toast('此功能僅供檢視');
 }
 if(e.followUp){const item=followUpFind(id);if(!item)return;Object.assign(item,e.done?{done:'',actionDate:''}:{done:today(),actionDate:today()});return followUpCommit()}
 if(window.Cloud&&!Cloud.isAdmin())return toast('此功能僅供檢視');
 if(e.done){
  const previous=db.events[id];
  for(const snapshot of previous?.internalProgressBefore||[]){
   const row=db.rows.find(r=>r.key===snapshot.key);
   if(row&&row.completed===previous.done&&row.p.slice(0,stages(row).length).every(Boolean)){row.p=snapshot.p;row.completed=snapshot.completed}
  }
  if(e.auto)delete db.events[id];
  else Object.assign(db.manual.find(x=>x.id===id),{done:'',actionDate:''});
 }else{
  const completion={done:today(),actionDate:today()};
  if(source==='today'&&e.auto&&e.type==='internal'&&e.start<=today()&&e.end>=today()){
   completion.internalProgressBefore=[];
   for(const equipment of e.rows||[]){
    const row=db.rows.find(r=>r.key===equipment.key);if(!row||inactiveEquipment(row))continue;
    completion.internalProgressBefore.push({key:row.key,p:[...row.p],completed:row.completed||''});
    row.p=stages(row).map(()=>true);row.completed=today();
   }
  }
  if(e.auto)db.events[id]={...completion,signature:e.signature};
  else Object.assign(db.manual.find(x=>x.id===id),completion);
 }
 save();
}
// 待追蹤事項: with the cloud, each account's own list; without it, the undated items in the shared data.
function followUpPersonal(){return !!window.Cloud?.personalFollowUps}
function followUpItems(){return followUpPersonal()?Cloud.personalFollowUps()||[]:db.manual.filter(e=>!e.start)}
function followUpFind(id){return followUpItems().find(e=>e.id===id)}
function followUpCommit(){if(followUpPersonal()){Cloud.saveFollowUps();render()}else save()}
function undatedTaskActions(e){return !e.auto&&!e.start?`<span class="todo-edit-actions"><button type="button" aria-label="編輯其他事項 ${esc(e.name)}" title="編輯" onclick="editManual('${esc(e.id)}','')"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m16 3 5 5M3 21l5-1 13-13a2.1 2.1 0 0 0-5-5L3 15z"/><path d="m3 15 5 5"/></svg></button><button type="button" aria-label="刪除其他事項 ${esc(e.name)}" title="刪除" onclick="deleteManual('${esc(e.id)}')"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg></button></span>`:''}

function renderCalendarContent(){let d=new Date(today()+'T12:00:00'),start=add(today(),-d.getDay()-7+Math.floor((offset+1)/5)*35),count=35;if(calendarMonth){let first=calendarMonth+'-01',f=new Date(first+'T12:00:00'),last=new Date(f.getFullYear(),f.getMonth()+1,0).getDate();start=add(first,-f.getDay());count=Math.ceil((f.getDay()+last)/7)*7}let focusStart=add(today(),-d.getDay()+offset*7),focusEnd=add(focusStart,6),displayMonth=calendarMonth||today().slice(0,7);let events=allEvents([today(),add(start,count-1)].sort().at(-1));$('content').innerHTML=`<div class="calendar-workspace"><div class="toolbar calendar-toolbar"><button class="arrow-icon-button" aria-label="上一週" onclick="moveCalendarWeek(-1)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 6-6 6 6 6"/></svg></button><input aria-label="月曆年月" type="month" value="${displayMonth}" onchange="calendarMonth=this.value;selectedWeek=false;offset=0;render()"><button class="arrow-icon-button" aria-label="下一週" onclick="moveCalendarWeek(1)"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg></button><button onclick="resetCalendarToday()">今日</button><span class="spacer"></span>${!window.Cloud||Cloud.canWrite()?`<button class="primary" onclick="editCalendarSchedule(null,today())">＋ 新增行程</button>`:''}</div><div class="calendar" style="--calendar-weeks:${count/7}">${['日','一','二','三','四','五','六'].map(s=>`<div class="weekday">${s}</div>`).join('')}${Array.from({length:count},(_,i)=>{let date=add(start,i),holiday=taiwanCalendarDay(date),n=new Date(date+'T12:00:00').getDate(),inSelectedWeek=selectedWeek&&date>=focusStart&&date<=focusEnd;return `<div data-date="${date}" class="day ${holiday.holiday?'weekend is-holiday':''} ${!selectedWeek&&date===today()?'today':''} ${date.slice(0,7)!==displayMonth?'other-month':''} ${inSelectedWeek?'selected-week':''} ${inSelectedWeek&&date===focusStart?'week-start':''} ${inSelectedWeek&&date===focusEnd?'week-end':''}" title="${esc(date+(holiday.label?' · '+holiday.label:'')+(!holiday.covered?'（該年國定假日資料尚未載入）':''))}" onclick="showDay('${date}')"><div class="daynum"><span>${n}</span>${holiday.label?`<span class="holiday-label">${esc(shortHolidayLabel(holiday.label))}</span>`:''}</div>${eventsForDay(events,date).map(e=>{
 const label=[e.name,e.type==='internal'?e.firstEquipmentName:''].filter(Boolean).join(' ');
 return `<div class="event ${e.schedule?`managed-schedule ${e.type}${e.done?' done':''}`:eventClass(e)}" title="${esc(label)}">${esc(label)}</div>`;
}).join('')}</div>`}).join('')}</div></div>`}
let calendarFrameObserver;
function renderCalendar(){
 const oldFrame=document.querySelector('.calendar-focus-frame')?.uiRect();
 const position={x:window.scrollX,y:window.scrollY};
 const days=new Map([...document.querySelectorAll('.day[data-date]')].map(el=>[el.dataset.date,{top:el.scrollTop,left:el.scrollLeft}]));
 renderCalendarContent();
 document.querySelectorAll('.day[data-date]').forEach(el=>{const pos=days.get(el.dataset.date);if(pos){el.scrollTop=pos.top;el.scrollLeft=pos.left}});
 window.scrollTo({left:position.x,top:position.y,behavior:'instant'});
 const reduceMotion=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 const calendar=document.querySelector('.calendar');
 const cells=[...calendar.querySelectorAll('.day.today,.day.selected-week')];
 calendarFrameObserver?.disconnect();
 if(cells.length){
  const frame=document.createElement('div');frame.className='calendar-focus-frame';frame.setAttribute('aria-hidden','true');calendar.append(frame);
  const place=()=>{
   const first=cells[0].uiRect(),last=cells.at(-1).uiRect(),base=calendar.uiRect();
   Object.assign(frame.style,{left:(first.left-base.left-calendar.clientLeft)+'px',top:(first.top-base.top-calendar.clientTop)+'px',width:(last.right-first.left)+'px',height:first.height+'px'});
  };
  place();
  if(oldFrame&&!reduceMotion){
   const base=calendar.uiRect();
   frame.animate([{left:(oldFrame.left-base.left-calendar.clientLeft)+'px',top:(oldFrame.top-base.top-calendar.clientTop)+'px',width:oldFrame.width+'px',height:oldFrame.height+'px'},{left:frame.style.left,top:frame.style.top,width:frame.style.width,height:frame.style.height}],{duration:200,easing:'ease'});
  }
  calendarFrameObserver=new ResizeObserver(place);calendarFrameObserver.observe(calendar);
 }
}
function modal(title,body,onsave,label='儲存',showFooter=true){ $('dialog').classList.remove('registry-columns-dialog','vendor-history-dialog','vendor-edit-dialog','settings-dialog');$('modal').innerHTML=`<div class="modal-head"><h2>${esc(title)}</h2><button class="link" onclick="closeModal()">✕</button></div>${body}${showFooter?`<div class="modal-actions"><button onclick="closeModal()">關閉</button>${onsave?`<button id="modalSave" class="primary">${label}</button>`:''}</div>`:''}`;if(onsave)$('modalSave').onclick=onsave;if(!$('dialog').open){$('dialog').showModal()}}
function closeModal(){$('dialog').close()}
function showDay(date){
 const ev=date?eventsForDay(allEvents(date>today()?date:today()),date):allEvents().filter(e=>!e.start&&(!e.done||e.actionDate===today()));
 modal(date?date.replaceAll('-','/'):'其他事項',`<div class="day-detail-list">${[['external','外校'],['manual','其他事項'],['internal','內校']].filter(([type])=>ev.some(e=>e.type===type)).map(([type,label])=>`<section class="day-detail-group"><h3>${label}</h3>${ev.filter(e=>e.type===type).map(e=>`<details class="event-detail"><summary tabindex="0" onclick="toggleDetail(event)" onkeydown="if(event.target===this&amp;&amp;['Enter',' '].includes(event.key))toggleDetail(event)"><span class="${e.done?'done':''}">${esc([e.name,e.type==='internal'?e.firstEquipmentName:''].filter(Boolean).join(' '))}</span>${e.auto||(e.followUp&&followUpPersonal()?false:!Cloud.canWrite()||(e.schedule?!e.schedule.editable:!Cloud.isAdmin()))?'':`<div class="detail-actions"${e.followUp&&followUpPersonal()?' data-follow-up':''}><button class="detail-icon" aria-label="編輯行程" title="編輯" onclick="event.preventDefault();event.stopPropagation();${e.schedule||e.start?`editCalendarSchedule('${e.schedule?.id||esc(e.id)}','${date}')`:`editManual('${e.id}','${date}')`}"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m16 3 5 5M3 21l5-1 13-13a2.1 2.1 0 0 0-5-5L3 15z"/><path d="m3 15 5 5"/></svg></button><button class="detail-icon danger" aria-label="刪除行程" title="刪除" onclick="event.preventDefault();event.stopPropagation();${e.schedule?`deleteCalendarSchedule('${e.schedule.id}')`:`deleteManual('${e.id}')`}"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg></button></div>`}</summary><div class="equipment-list">${(e.rows||[]).map(r=>`<div class="${r.calendarDone?'done':''}">${esc(r.id)}${r.name?` · ${esc(r.name)}`:''}</div>`).join('')}${e.note?`<div>${esc(e.note)}</div>`:''}</div></details>`).join('')}</section>`).join('')||'<p>當天沒有行程</p>'}</div>`,null,'',false);
}
const detailAnimations=new WeakMap();
function toggleDetail(event){
 event.preventDefault();
 const details=event.currentTarget.parentElement,previous=detailAnimations.get(details);
 const opening=previous?!previous.opening:!details.open;
 const start=details.uiRect().height;
 if(previous){previous.animation.onfinish=null;previous.animation.cancel()}
 details.classList.toggle('is-closing',!opening);
 if(window.matchMedia('(prefers-reduced-motion: reduce)').matches){details.open=opening;details.classList.remove('is-closing');detailAnimations.delete(details);return}
 details.open=true;
 const end=opening?details.uiRect().height:event.currentTarget.uiRect().height+parseFloat(getComputedStyle(details).borderBottomWidth||0);
 details.style.overflow='hidden';
 const animation=details.animate([{height:start+'px'},{height:end+'px'}],{duration:200,easing:'ease'});
 detailAnimations.set(details,{animation,opening});
 animation.onfinish=()=>{details.open=opening;details.style.overflow='';details.classList.remove('is-closing');detailAnimations.delete(details)};
}
async function deleteManual(id){
 const own=followUpPersonal()&&followUpFind(id);if(!confirm(own?'確定刪除這筆待追蹤事項？':'確定刪除整筆行程？'))return;closeModal();await animateRowOut(followUpRow(id));
 if(own){const list=followUpItems();list.splice(list.indexOf(own),1);return followUpCommit()}
 db.manual=db.manual.filter(e=>e.id!==id);save()}
function syncTourDates(){const start=$('schedule').value,end=$('scheduleEnd');if(start&&end.value<start)end.value=start}
function syncEventDates(){const start=$('es').value,end=$('ee');if(start&&end.value<start)end.value=start}
function editManual(id,date,dialogTitle){
 const personal=followUpPersonal()&&!date&&(!id||!!followUpFind(id));
 if(personal&&!Cloud.personalFollowUps())return toast('暫時無法讀取待追蹤事項，請稍後再試');
 const existing=personal?followUpFind(id):db.manual.find(x=>x.id===id);
 const isTodo=existing?!existing.start:!date;
 const e=existing||{name:'',start:date||'',end:date||'',note:''};
 const title=dialogTitle||((id?'編輯':'新增')+(isTodo?'待辦事項':'行程'));
 modal(title,`<div class="formgrid"><label class="field full">${isTodo?'項目':'行程名稱'}<input id="en" required value="${esc(e.name)}"></label>${isTodo?'':`<label class="field">開始日期（必填）<input id="es" type="date" required value="${e.start}" oninput="syncEventDates()" onchange="syncEventDates()"></label><label class="field">結束日期（必填）<input id="ee" type="date" required value="${e.end}"></label>`}<label class="field full">備註<textarea id="note">${esc(e.note)}</textarea></label></div>`,()=>{
  const name=$('en').value.trim(),start=isTodo?'':$('es').value,end=isTodo?'':$('ee').value;
  if(!name){flagInvalid($('en'));return toast(isTodo?'請填寫項目':'請填寫行程名稱')}
  if(!isTodo&&(!start||!end)){flagInvalid(!start?$('es'):$('ee'));return toast('行程必須填寫開始與結束日期')}
  if(!isTodo&&end<start)return toast('結束日期不可早於開始日期');
  const reset=start!==e.start||end!==e.end;
  Object.assign(e,{name,start,end,note:$('note').value,done:reset?'':e.done||'',actionDate:reset?'':e.actionDate||''});
  if(personal){if(!id){e.id=uid();followUpItems().push(e)}closeModal();followUpCommit();if(!id)animateRowIn(e.id);return}
  if(!id){e.id=uid();db.manual.push(e)}closeModal();save();if(!id)animateRowIn(e.id);
 });
}

let cols=[['id','設備編號'],['name','設備名稱'],['asset','資產編號'],['unit','保管單位'],['owner','保管人'],['type','校驗方式'],['vendor','實驗室及廠商'],['instrumentStatus','儀器狀態'],['due','有效日期']];let sortKey=monthlyFilterMemory().registrySortKey,sortDir=monthlyFilterMemory().registrySortDir;
function instrumentStatus(r){return String(r.instrumentStatus??r.extra?.['儀器狀態']??'').trim()}
function extraColumnKey(header){return 'extra:'+Array.from(header,c=>c.codePointAt(0).toString(16)).join('-')}
function extraColumnLabel(key){return String.fromCodePoint(...key.slice(6).split('-').map(c=>parseInt(c,16)))}
const REGISTRY_PREFERRED_COLUMNS=[
 ['id','設備編號'],['name','設備名稱'],['asset','資產編號'],
 ...['廠牌','型號','序號'].map(h=>[extraColumnKey(h),h]),
 ['type','校驗方式'],[extraColumnKey('允收標準'),'允收標準'],['vendor','實驗室及廠商'],['vendorCycleDays','預計外送天數'],['unit','保管單位'],['owner','保管人'],['due','有效日期'],
 [extraColumnKey('校驗週期'),'校驗週期'],['instrumentStatus','儀器狀態'],
 ...['使用量測範圍','使用最小公差','儀器精度'].map(h=>[extraColumnKey(h),h])
];
function registryColumns(){
 if(!db.settings.registryVendorCycleAdded){const selected=db.settings.registryColumnsV3?.['外校／遊校'];if(selected&&!selected.includes('vendorCycleDays'))selected.splice(Math.max(0,selected.indexOf('vendor')+1),0,'vendorCycleDays');db.settings.registryVendorCycleAdded=true}
 const aliases=new Set(['量測/監控設備編號','量測／監控設備編號','名稱','實驗室/廠商','實驗室','實驗室／廠商',...cols.map(c=>c[1])]);
 const headers=new Set(db.settings.importColumns||[]);
 if(db.imports.some(i=>i.file==='量測監控設備清冊 (1).xlsx'))CALIBRATION_SAMPLE_COLUMNS.forEach(h=>headers.add(h));
 db.rows.forEach(r=>Object.keys(r.extra||{}).forEach(h=>headers.add(h)));
 const ordered=new Map(REGISTRY_PREFERRED_COLUMNS);
 for(const [key,label]of [...cols,...[...headers].filter(h=>!aliases.has(h)).map(h=>[extraColumnKey(h),h])])if(!ordered.has(key))ordered.set(key,label);
 return [...ordered];
}
function registryDefaultKeys(type=tab){return type==='內校'?['id','name','asset','unit','owner','due',extraColumnKey('校驗週期'),'instrumentStatus']:REGISTRY_PREFERRED_COLUMNS.slice(0,15).map(c=>c[0])}
function columnVisible(key,type=tab){return (db.settings.registryColumnsV3?.[type]||registryDefaultKeys(type)).includes(key)}
function equipmentVendor(r){return (db.externalVendors||[]).find(v=>v.id===r.vendorInfoId)||(db.externalVendors||[]).find(v=>v.name.trim().toLocaleLowerCase()===String(r.vendor||'').trim().toLocaleLowerCase())}
function equipmentVendorCycleText(r){const vendor=equipmentVendor(r),days=vendor?vendorCycleStats(vendor).days:null;return days==null?'':days+' 天'}
function equipmentValue(r,key){if(key==='vendorCycleDays'){const vendor=equipmentVendor(r),days=vendor?vendorSendStats(vendor).days:null;return days==null?'':days+' 天'}return key.startsWith('extra:')?r.extra?.[extraColumnLabel(key)]??'':key==='instrumentStatus'?instrumentStatus(r):r[key]}
function inactiveEquipment(r){return ['停用','報廢'].includes(instrumentStatus(r))}
function equipmentMonthSelect(scope){return `<select class="registry-month" aria-label="${esc(scope)}年月" onchange="month=this.value;render()">${months().map(m=>`<option ${m===month?'selected':''}>${m}</option>`).join('')}</select>`}
function registrySearch(scope,action=''){return `<div class="registry-lookup">${equipmentMonthSelect(scope)}<div class="registry-search"><input class="search" name="search" aria-label="搜尋${esc(scope)}" placeholder="搜尋" value="${esc(query)}"></div>${action}</div>`}
function searchEquipment(input){
 const next=input.value.trim();
 if(query===next)return;
 query=next;
 closeRegistryFilter();
 const workspace=input.closest('.registry-workspace,.internal-progress-workspace');
 if(page==='registry'){
  monthlyFilterMemory().registrySearches[tab]=query;
  workspace.querySelector('tbody').innerHTML=registryTableRows();
 }else{
  monthlyFilterMemory().internalSearch=query;
  for(const body of workspace.querySelectorAll('tbody[data-internal-site]')){
   body.innerHTML=internalProgressTableRows(internalProgressList(body.dataset.internalSite));
  }
 }
 persist();
}
for(const eventType of ['input','compositionend']){
 $('content').addEventListener(eventType,event=>{
  if(!event.isComposing&&event.target.matches('.registry-search input'))searchEquipment(event.target);
 });
}
const REGISTRY_FILTER_FIELDS=new Set(['name','vendor','unit','owner']);
let registryFilters=monthlyFilterMemory().registryFilters,registryFilterMenu;
function registryMatches(r,exceptKey,type=tab){return Object.entries((r.month===filterMemoryMonth?registryFilters:monthlyFilterMemory(r.month).registryFilters)[type]||{}).every(([key,values])=>key===exceptKey||values.includes(String(equipmentValue(r,key)??'')))}
function closeRegistryFilter(){
 if(!registryFilterMenu)return;
 const {element}=registryFilterMenu;registryFilterMenu=null;
 if(element.matches(':popover-open'))element.hidePopover();removeAfterExit(element);
}
// Let a closing popover finish its 150ms exit before it leaves the page.
function removeAfterExit(element){setTimeout(()=>element.remove(),reducedMotion()?0:150)}
function openRegistryFilter(event,key){
 event.stopPropagation();closeRegistryFilter();
 const internal=page==='internal',scope=registryFilterScope();
 const label=(internal?INTERNAL_COLUMNS:registryColumns()).find(c=>c[0]===key)?.[1];
 const values=[...new Set((internal?internalSiteRows():rows().filter(r=>tab==='內校'?r.type==='內校':r.type!=='內校')).map(r=>String(equipmentValue(r,key)??'')))].sort((a,b)=>a.localeCompare(b,'zh-Hant'));
 const selected=new Set(registryFilters[scope]?.[key]??values),element=document.createElement('div');
 element.id='registry-filter-menu';element.setAttribute('popover','auto');element.setAttribute('role','dialog');element.setAttribute('aria-label',label+'篩選');
 element.innerHTML=`<div class="filter-menu-title">${esc(label)}</div><div class="filter-sort"><button type="button" onclick="sortRegistryFilter(1)">A → Z 升冪</button><button type="button" onclick="sortRegistryFilter(-1)">Z → A 降冪</button></div><button type="button" class="filter-clear" onclick="clearRegistryFilter()">清除這個欄位的篩選</button><input aria-label="搜尋篩選選項" placeholder="搜尋" oninput="searchRegistryFilter(this.value)"><label class="filter-option filter-all"><input type="checkbox" id="registry-filter-all" onchange="selectRegistryFilterAll(this.checked)">全選</label><div class="filter-options">${values.map((value,i)=>`<label class="filter-option" data-option="${i}"><input type="checkbox" data-value-index="${i}" ${selected.has(value)?'checked':''} onchange="selectRegistryFilterValue(${i},this.checked)"><span>${esc(value||'(空白)')}</span></label>`).join('')}</div><div class="filter-no-results" hidden>沒有符合的選項</div><div class="filter-actions"><button type="button" onclick="closeRegistryFilter()">取消</button><button type="button" class="primary" onclick="applyRegistryFilter()">確定</button></div>`;
 registryFilterMenu={key,values,selected,element};
 element.addEventListener('toggle',e=>{if(e.newState==='closed'&&registryFilterMenu?.element===element){registryFilterMenu=null;removeAfterExit(element)}});
 document.body.append(element);element.showPopover();
 const rect=event.currentTarget.uiRect(),bounds=element.uiRect();
 element.style.left=Math.max(8,Math.min(rect.right-bounds.width,uiViewW()-bounds.width-8))+'px';
 element.style.top=Math.max(8,Math.min(rect.bottom+6,uiViewH()-bounds.height-8))+'px';
 updateRegistryFilterAll();element.querySelector('input[placeholder]').focus({preventScroll:true});
}
function updateRegistryFilterAll(){
 if(!registryFilterMenu)return;
 const visible=[...registryFilterMenu.element.querySelectorAll('[data-option]')].filter(el=>!el.hidden);
 const checked=visible.filter(el=>el.querySelector('input').checked).length,all=$('registry-filter-all');
 all.checked=visible.length>0&&checked===visible.length;all.indeterminate=checked>0&&checked<visible.length;all.disabled=!visible.length;
 registryFilterMenu.element.querySelector('.filter-no-results').hidden=visible.length>0;
}
function searchRegistryFilter(text){
 if(!registryFilterMenu)return;
 registryFilterMenu.element.querySelectorAll('[data-option]').forEach(el=>{el.hidden=!el.textContent.toLocaleLowerCase().includes(text.toLocaleLowerCase())});updateRegistryFilterAll();
}
function selectRegistryFilterValue(index,checked){const state=registryFilterMenu;if(!state)return;if(checked)state.selected.add(state.values[index]);else state.selected.delete(state.values[index]);updateRegistryFilterAll()}
function selectRegistryFilterAll(checked){
 const state=registryFilterMenu;if(!state)return;
 state.element.querySelectorAll('[data-option]').forEach(el=>{if(!el.hidden){const input=el.querySelector('input');input.checked=checked;const value=state.values[Number(input.dataset.valueIndex)];if(checked)state.selected.add(value);else state.selected.delete(value)}});updateRegistryFilterAll();
}
function applyRegistryFilter(){
 const state=registryFilterMenu;if(!state)return;
 const scope=registryFilterScope();registryFilters[scope]??={};const target=registryFilters[scope];
 if(state.selected.size===state.values.length)delete target[state.key];else target[state.key]=[...state.selected];
 closeRegistryFilter();render();
}
function registryFilterScope(){return page==='internal'?internalFilterScope():tab}
function clearRegistryFilter(){const key=registryFilterMenu?.key;if(!key)return;delete (registryFilters[registryFilterScope()]||{})[key];closeRegistryFilter();render()}
function sortRegistryFilter(direction){const key=registryFilterMenu?.key;if(!key)return;closeRegistryFilter();if(page==='internal')return sortInternalProgress(key,direction);sortKey=key;sortDir=direction;render()}
function equipmentMatchesQuery(row,search=query){
 const needle=search.trim().toLowerCase();
 if(!needle)return true;
 // Equipment-code prefixes should match the equipment ID, even if a note contains the same text.
 if(/^[a-z]-(?:\d+-)*\d*$/.test(needle))return String(row.id??'').toLowerCase().startsWith(needle);
 return [...Object.values(row),...Object.values(row.extra||{}),instrumentStatus(row)].some(value=>typeof value==='string'&&value.toLowerCase().includes(needle));
}
function filtered(type){return rows().filter(r=>(type==='內校'?r.type==='內校':r.type!=='內校')&&(page==='external'||equipmentMatchesQuery(r))&&(page==='registry'?registryMatches(r):(page==='external'||status==='all'||(status==='done'?complete(r):!complete(r))))).sort((a,b)=>(page==='registry'?Number(inactiveEquipment(a))-Number(inactiveEquipment(b)):0)||String(equipmentValue(a,sortKey)||'\uffff').localeCompare(String(equipmentValue(b,sortKey)||'\uffff'),'zh-Hant')*sortDir)}
function visibleCols(){return registryColumns().filter(([k])=>columnVisible(k))}
function showAcceptanceStandard(key){
 const r=db.rows.find(r=>r.key===key);if(!r)return;
 modal('允收標準',`<div class="acceptance-equipment">${[['設備編號',r.id],['設備名稱',r.name],['資產編號',r.asset]].map(([label,value])=>`<div><span class="muted">${label}</span><div>${esc(value)||'—'}</div></div>`).join('')}</div><div class="acceptance-standard"><h3>允收標準</h3><div>${esc(equipmentValue(r,extraColumnKey('允收標準')))||'—'}</div></div>`);
}
// The registry paints the rows in view first (enough to cover where it is scrolled) and adds the rest in small idle batches,
// so opening, sorting and searching a long list respond at once. Until the rest arrive, a few collapsed copies of the widest
// rows hold the columns at their final widths, so nothing shifts when the remaining rows land.
const REGISTRY_FIRST_ROWS=60,REGISTRY_BATCH_ROWS=80;let registryFillToken=0,registryRowsHint=REGISTRY_FIRST_ROWS;
function registryRowsInView(){
 const body=$('content').querySelector('.registry-workspace tbody');
 if(!body?.rows.length)return REGISTRY_FIRST_ROWS;
 const rowHeight=body.offsetHeight/body.rows.length||40;
 return Math.max(REGISTRY_FIRST_ROWS,Math.ceil((uiViewH()-body.uiRect().top)/rowHeight)+20);
}
function registryTableRows(vc=visibleCols(),first=REGISTRY_FIRST_ROWS){
 const list=filtered(tab),canEdit=!window.Cloud||Cloud.canWrite('registry');
 const row=r=>`<tr class="${inactiveEquipment(r)?'inactive-equipment':''}">${vc.map(([k])=>`<td>${k===extraColumnKey('允收標準')?`<button type="button" aria-label="展開 ${esc(r.id)} 允收標準" onclick="showAcceptanceStandard('${r.key}')">展開</button>`:esc(equipmentValue(r,k))||'—'}</td>`).join('')}${canEdit?`<td><div class="registry-actions"><button class="registry-edit" aria-label="編輯設備 ${esc(r.id)}" title="編輯" onclick="editEquipment('${r.key}')">${registryActionIcons.edit}</button><button class="registry-delete" aria-label="刪除設備 ${esc(r.id)}" title="刪除" onclick="deleteEquipment('${r.key}')">${registryActionIcons.delete}</button></div></td>`:''}</tr>`;
 const token=++registryFillToken;
 if(!list.length)return `<tr><td colspan="${vc.length+Number(canEdit)}" class="registry-empty">沒有符合條件的設備</td></tr>`;
 const rest=list.slice(first);
 if(!rest.length)return list.map(row).join('');
 const weight=text=>[...String(text)].reduce((sum,c)=>sum+(c.charCodeAt(0)>255?2:1),0);
 const widest=new Set(vc.flatMap(([k])=>rest.map(r=>[r,weight(equipmentValue(r,k))]).sort((a,b)=>b[1]-a[1]).slice(0,2).map(([r])=>r)));
 const sizers=[...widest].map(r=>row(r).replace('<tr class="','<tr inert aria-hidden="true" class="registry-sizer ')).join('');
 const idle=window.requestIdleCallback?callback=>requestIdleCallback(callback,{timeout:300}):callback=>setTimeout(callback,30);
 const fill=()=>{
  if(token!==registryFillToken||page!=='registry')return;
  const body=$('content').querySelector('.registry-workspace tbody');if(!body)return;
  const html=rest.splice(0,REGISTRY_BATCH_ROWS).map(row).join(''),sizer=body.querySelector('.registry-sizer');
  if(sizer)sizer.insertAdjacentHTML('beforebegin',html);else body.insertAdjacentHTML('beforeend',html);
  if(rest.length)idle(fill);else body.querySelectorAll('.registry-sizer').forEach(r=>r.remove());
 };
 idle(fill);
 return list.slice(0,first).map(row).join('')+sizers;
}
let registryPinnedObserver;
// One icon for every "export to Excel" button (registry and cleanroom plan).
const EXCEL_EXPORT_ICON='<svg viewBox="0 0 32 32" width="27" height="27" aria-hidden="true"><path d="M13 5h15a2 2 0 0 1 2 2v18a2 2 0 0 1-2 2H13z" fill="none" stroke="currentColor" stroke-width="2"/><path d="M19 10h7m-7 6h7m-7 6h7" stroke="currentColor" stroke-width="2"/><path d="M2 5 18 2v28L2 27z" fill="currentColor"/><path d="m6 10 7 12m0-12L6 22" stroke="white" stroke-width="2.5"/></svg>';
function renderRegistry(){const exportButton=`<button type="button" class="registry-export excel-export" aria-label="匯出 Excel" title="匯出 Excel" onclick="withButtonBusy(exportExcel)">${EXCEL_EXPORT_ICON}</button>`;const vc=visibleCols(),canEdit=!window.Cloud||Cloud.canWrite('registry');const pinName=tab!=='內校'&&vc[0]?.[0]==='id'&&vc[1]?.[0]==='name';$('content').innerHTML=`<div class="registry-workspace"><div class="tabs">${['內校','外校／遊校'].map(t=>`<button class="${tab===t?'active':''}" onclick="tab='${t}';render()">${t}_${rows().filter(r=>!inactiveEquipment(r)&&(t==='內校'?r.type==='內校':r.type!=='內校')).length}</button>`).join('')}</div><div class="toolbar">${registrySearch('清冊',exportButton)}${hasMissingExternalVendor()?`<span class="registry-vendor-warning" role="status">!!! ${esc(missingExternalVendorNotice())} !!!</span>`:''}<span class="spacer"></span><button type="button" onclick="openColumnSettings()">清冊欄位</button>${canEdit?`<button class="primary" onclick="editEquipment()">＋ 新增設備</button>`:''}</div><div class="tablewrap"><table ${pinName?'class="registry-pinned-name"':''}><thead><tr>${vc.map(([k,t])=>`<th><div class="registry-column-head"><button type="button" class="registry-column-sort" onclick="sortDir=sortKey==='${k}'?-sortDir:1;sortKey='${k}';render()">${esc(t)} <span aria-hidden="true">${sortKey===k?(sortDir===1?'↑':'↓'):'↕'}</span></button>${REGISTRY_FILTER_FIELDS.has(k)?`<button type="button" class="registry-filter-trigger ${registryFilters[tab]?.[k]?'is-filtered':''}" aria-label="篩選${esc(t)}" aria-haspopup="dialog" onclick="openRegistryFilter(event,'${k}')"><svg viewBox="0 0 20 20" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" aria-hidden="true"><path d="M3 4h14l-5.5 6v5l-3-1.5V10z"/></svg></button>`:''}</div></th>`).join('')}${canEdit?'<th aria-label="操作"></th>':''}</tr></thead><tbody>${registryTableRows(vc,registryRowsHint)}</tbody></table></div></div>`
 registryPinnedObserver?.disconnect();
 if(pinName){
  const table=$('content').querySelector('.registry-pinned-name');
  const idHeader=table.tHead.rows[0].cells[0];
  const positionName=()=>table.style.setProperty('--registry-id-width',idHeader.uiRect().width+'px');
  positionName();
  registryPinnedObserver=new ResizeObserver(positionName);
  registryPinnedObserver.observe(idHeader);
 }
}
function hasEquipmentActivity(r){return (r.p||[]).some(Boolean)||!!r.date||!!r.completed||!!r.calibrationDate||!!r.receiptDate||Object.values(db.events).some(state=>state.done&&state.signature?.split(',').includes(r.key))}
function equipmentVendorControl(r){
 const list=vendorInfoList(''),selected=list.find(v=>v.id===r.vendorInfoId)||list.find(v=>v.name.trim().toLocaleLowerCase()===String(r.vendor||'').trim().toLocaleLowerCase()),other=!selected&&!!r.vendor;
 return `<select id="f_vendor" onchange="toggleEquipmentVendorOther()"><option value="">請選擇廠商</option>${list.map(v=>`<option value="${esc(v.id)}" ${selected?.id===v.id?'selected':''}>${esc(v.name)}</option>`).join('')}<option value="__other__" ${other?'selected':''}>其他</option></select><input id="f_vendorOther" aria-label="其他廠商名稱" placeholder="輸入其他廠商" value="${esc(other?r.vendor:'')}" ${other?'':'hidden'}>`;
}
function toggleEquipmentVendorOther(){const input=$('f_vendorOther');input.hidden=$('f_vendor').value!=='__other__';if(!input.hidden)input.focus()}
// A tour (遊校) visit can last several days: date is the first day, dateEnd the last.
function tourDateEnd(r){return r.type==='遊校'&&r.date&&r.dateEnd>r.date?r.dateEnd:r.date||''}
function tourDateText(r){const end=tourDateEnd(r);return end&&end!==r.date?`${r.date}~${end}`:r.date||''}
function externalReceiptDate(r){if(r.type==='遊校')return r.date||'';return (r.mode||'收件')==='收件'?r.date||'':r.receiptDate||''}
function externalCalibrationReferenceDate(r){return r.date||(r.mode==='寄出'?r.shippedDate:r.receiptDate)||''}
function vendorEquipmentRows(v){return db.rows.filter(r=>['外校','遊校'].includes(r.type)&&(r.vendorInfoId&&(db.externalVendors||[]).some(x=>x.id===r.vendorInfoId)?r.vendorInfoId===v.id:String(r.vendor||'').trim().toLocaleLowerCase()===v.name.trim().toLocaleLowerCase()))}
function vendorCalibrationItemCount(v){return vendorEquipmentRows(v).filter(r=>!inactiveEquipment(r)).length}
function vendorCalibrationHistory(v){
 return vendorEquipmentRows(v).filter(r=>r.type==='外校').map(r=>{
  const dateType=r.mode==='寄出'?'寄出':'收件',start=externalCalibrationReferenceDate(r),end=r.calibrationDate;
  if(!/^\d{4}-\d{2}-\d{2}$/.test(end)||!Number.isFinite(Date.parse(end+'T00:00:00Z')))return null;
  const duration=(Date.parse(end+'T00:00:00Z')-Date.parse(start+'T00:00:00Z'))/86400000;const days=Number.isFinite(duration)&&duration>=0?duration:null;
  return{key:r.key,id:r.id,name:r.name,days,month:end.slice(0,7),start,dateType,receipt:externalReceiptDate(r),date:end};
 }).filter(Boolean).sort((a,b)=>b.date.localeCompare(a.date)||String(a.id).localeCompare(String(b.id),'zh-Hant',{numeric:true}));
}
function vendorSendStats(v){const days=vendorEquipmentRows(v).filter(r=>r.type==='外校'&&r.returnDate).map(r=>{const start=[r.shippedDate,r.receiptDate,r.date].filter(Boolean).sort()[0];return start?Math.round((new Date(r.returnDate)-new Date(start))/864e5):null}).filter(d=>d!==null&&d>=0);return{count:days.length,days:days.length?Math.round(days.reduce((s,d)=>s+d,0)/days.length):null}}
function vendorCycleStats(v){const entries=vendorCalibrationHistory(v).filter(e=>e.days!==null);return{count:entries.length,days:entries.length?Math.round(entries.reduce((sum,e)=>sum+e.days,0)/entries.length*10)/10:v.cycleDays??null}}

function externalModeLabel(mode){return mode==='收件'?'取件':mode}
function setExternalReturnDate(key){setExternalReturnDates([key])}
function setExternalReturnDates(keys){
 if(window.Cloud&&!Cloud.canWrite('external'))return toast('此帳號僅供檢視');
 const list=db.rows.filter(r=>keys.includes(r.key)&&r.type==='外校');if(!list.length)return;
 const earliestOf=r=>[r.shippedDate,r.receiptDate,r.date].filter(Boolean).sort().at(-1)||'',earliest=list.map(earliestOf).sort().at(-1)||'';
 const same=list.every(r=>(r.returnDate||'')===(list[0].returnDate||''));
 modal('設備收回日期',`<p>${list.length===1?esc(list[0].id)+' · '+esc(list[0].name):esc(list[0].vendor||'')+' · 全部 '+list.length+' 台設備'}</p><label class="field">設備收回日期<input id="externalReturnDate" type="date" min="${esc(earliest)}" value="${esc(same&&list[0].returnDate||today())}"></label>`,()=>{
  const date=$('externalReturnDate').value,early=list.filter(r=>date&&earliestOf(r)&&date<earliestOf(r));
  if(early.length)return toast('設備收回日期不可早於寄出／取件日期（'+early.map(r=>r.id).join('、')+'）');
  for(const r of list)r.returnDate=date;closeModal();save();
 });
}
function stepAll(keys,i,checked){
 if(window.Cloud&&!Cloud.canWrite('external'))return toast('此帳號僅供檢視');
 for(const r of db.rows)if(keys.includes(r.key)&&r.type==='外校'&&i<stages(r).length-2)r.p[i]=checked;
 save();
}
function externalAllRow(list,displayMode){
 const items=list.filter(r=>r.type==='外校');if(items.length<2||list[0].type!=='外校')return '';
 const keys=esc(JSON.stringify(items.map(r=>r.key))),n=stages(items[0]).length;
 const common=values=>values.every(v=>v===values[0])&&values[0]||'';
 return `<tr class="progress-all-row"><td class="progress-all-label">ALL</td><td></td><td></td><td class="progress-due-cell"></td>${stages(items[0]).map((s,i)=>{
  if(i===n-1)return `<td class="progress-calibration-cell"><button aria-label="全部設備校驗日期" onclick='externalCalibrationDateDialog(db.rows.filter(r=>${keys}.includes(r.key)))'>${esc(common(items.map(r=>r.calibrationDate||'')))||'全部設定'}</button></td>`;
  if(i===n-2)return `<td><div class="progress-date-controls"><button aria-label="全部設備${externalModeLabel(displayMode)}日期" onclick='scheduleExternalDates(${keys},"${displayMode}")'>${esc(common(items.map(r=>externalDateForMode(r,displayMode))))||'全部設定'}</button></div></td><td class="progress-return-cell"><div class="progress-date-controls"><button aria-label="全部設備收回日期" onclick='setExternalReturnDates(${keys})'>${esc(common(items.map(r=>r.returnDate||'')))||'全部設定'}</button></div></td>`;
  const done=items.filter(r=>r.p[i]).length;
  return `<td class="progress-checkbox-cell"><label class="step"><input aria-label="全部設備 ${esc(s)}" type="checkbox" ${done===items.length?'checked':''} ${done&&done<items.length?'data-indeterminate':''} ${!window.Cloud||Cloud.canWrite('external')?'':'disabled'} onchange='stepAll(${keys},${i},this.checked)'></label></td>`;
 }).join('')}</tr>`;
}
function setExternalCalibrationDate(key){const r=db.rows.find(r=>r.key===key&&['外校','遊校'].includes(r.type));if(r)externalCalibrationDateDialog([r])}
function externalCalibrationDateDialog(list){
 if(window.Cloud&&!Cloud.canWrite('external'))return toast('此帳號僅供檢視');
 if(!list.length)return;
 const earliest=list.flatMap(r=>[externalCalibrationReferenceDate(r),r.receiptDate,r.shippedDate]).filter(Boolean).sort().at(-1)||'',same=list.every(r=>r.calibrationDate===list[0].calibrationDate);
 modal('校驗日期',`<p>${list.length===1?esc(list[0].id)+' · '+esc(list[0].name):esc(list[0].vendor)+' · '+list.length+' 台設備'}</p><p>${list[0].type==='遊校'?'遊校日期':list[0].mode==='寄出'?'寄出日期':'收件日期'}：${list.length===1?esc(list[0].type==='遊校'?tourDateText(list[0]):earliest)||'未設定':'依各設備的收件日期計算'}</p><label class="field">校驗日期<input id="externalCalibrationDate" type="date" min="${esc(earliest)}" max="${today()}" value="${esc(same&&list[0].calibrationDate||today())}"></label>`,()=>{
  const date=$('externalCalibrationDate').value;if(date&&date<earliest)return toast('校驗日期不可早於寄出／取件／遊校日期');if(date&&date>today())return toast('校驗日期不可為未來日期');
  for(const r of list){r.receiptDate=externalReceiptDate(r);r.calibrationDate=date;r.p[stages(r).length-1]=!!date;r.completed=date}closeModal();save();
 });
}

function editEquipment(key){if(window.Cloud&&!Cloud.canWrite('registry'))return toast('此功能僅供檢視');let r=db.rows.find(r=>r.key===key)||{id:'',name:'',asset:'',unit:'',owner:'',type:tab==='內校'?'內校':'外校',vendor:'',due:''};modal(key?'編輯設備':'新增設備',`${key?'':`<div class="equipment-batch-add"><button type="button" onclick="$('equipmentExcelFile').click()">上傳 Excel 批次新增</button><input id="equipmentExcelFile" type="file" accept=".xlsx" hidden onchange="addEquipmentExcel(this.files[0])"></div>`}<div class="formgrid">${cols.map(([k,t])=>`<label class="field">${t}${k==='vendor'?equipmentVendorControl(r):k==='type'?`<select id="f_type">${['內校','外校','遊校'].map(x=>`<option ${r.type===x?'selected':''}>${x}</option>`).join('')}</select>`:`<input id="f_${k}" value="${esc(equipmentValue(r,k))}" ${key&&['id','name','due'].includes(k)?'disabled':''} type="${k==='due'?'date':'text'}">`}</label>`).join('')}</div>`,()=>{let next=Object.fromEntries(cols.map(([k])=>[k,$('f_'+k).value.trim()]));const chosen=$('f_vendor').value;let pendingVendor=null;const match=(db.externalVendors||[]).find(v=>v.id===chosen);next.vendor=chosen==='__other__'?$('f_vendorOther').value.trim():match?.name||'';if(chosen==='__other__'&&!next.vendor)return toast('請填寫其他廠商名稱');let linked=match||(db.externalVendors||[]).find(v=>v.name.trim().toLocaleLowerCase()===next.vendor.toLocaleLowerCase());if(next.vendor&&!linked){if(window.Cloud&&!Cloud.canWrite('vendors'))return toast('新增廠商需要外校廠商資訊編輯權限');pendingVendor={id:uid(),name:next.vendor,cycleDays:null,contact:'',contactMethod:'',email:''};linked=pendingVendor}next.vendor=linked?.name||next.vendor;next.vendorInfoId=linked?.id||'';if(!next.id||!next.name)return toast('設備編號與名稱必填');if(rows().some(x=>x.id===next.id&&x.key!==key))return toast('同月份設備編號重複');let reset=key&&(r.type!==next.type||(r.vendorInfoId&&r.vendorInfoId===next.vendorInfoId?false:(r.vendor||'')!==next.vendor));if(reset&&hasEquipmentActivity(r)&&!confirm('校驗方式或廠商改變，將清除該設備進度與排程。繼續？'))return;for(let k of ['asset','unit','owner'])db.rows.filter(x=>x.id===next.id).forEach(x=>x[k]=next[k]);if(!key){r.key=uid();r.month=month;r.p=[];r.date='';r.mode='收件';r.extra={};db.rows.push(r)}if(reset){r.p=[];r.date='';r.dateEnd='';r.completed='';r.receiptDate='';r.calibrationDate=''}if(pendingVendor){db.externalVendors??=[];db.externalVendors.push(pendingVendor)}Object.assign(r,next);closeModal();save()})}
function deleteEquipment(key){
 if(window.Cloud&&!Cloud.canWrite('registry'))return toast('此功能僅供檢視');
 const equipment=db.rows.find(r=>r.key===key);if(!equipment)return;
 if(!confirm('確定刪除設備「'+equipment.id+' · '+equipment.name+'」及其進度與排程？'))return;
 db.rows=db.rows.filter(r=>r.key!==key);save();
}
function renderProgress(){return page==='external'?renderExternalProgress():renderInternalProgress()}
function matchesInternalProgressScope(r){return r.type==='內校'&&!inactiveEquipment(r)}
const INTERNAL_SITES=[['main','本廠設備'],['jingke-cleanroom','精科無塵室']];
const INTERNAL_COLUMNS=[['id','設備編號',16],['name','設備名稱',26],['unit','保管單位',14],['owner','保管人',12],['due','有效日期',15],['date','預計校驗日',17]];
function internalSite(){return INTERNAL_SITES.some(([site])=>site===db.settings.internalSite)?db.settings.internalSite:'main'}
function setInternalSite(site){if(!INTERNAL_SITES.some(([s])=>s===site))return;closeRegistryFilter();db.settings.internalSite=site;render()}
function internalFilterScope(site=internalSite()){return '內校排程:'+site}
function internalProgressSite(row){
 return equipmentSite(row)==='jingke-cleanroom'?'jingke-cleanroom':'main';
}
function internalSiteRows(site=internalSite()){return rows().filter(row=>matchesInternalProgressScope(row)&&internalProgressSite(row)===site)}
function internalProgressList(site=internalSite()){
 const memory=monthlyFilterMemory(),key=memory.internalSortKey,dir=memory.internalSortDir||1;
 return internalSiteRows(site).filter(row=>equipmentMatchesQuery(row)&&registryMatches(row,null,internalFilterScope(site)))
  .sort((a,b)=>Number(complete(a))-Number(complete(b))||
   (key?String(equipmentValue(a,key)||'￿').localeCompare(String(equipmentValue(b,key)||'￿'),'zh-Hant',{numeric:true})*dir:0)||
   String(a.date||a.due||'9999-12-31').localeCompare(String(b.date||b.due||'9999-12-31'))||
   String(a.id??'').localeCompare(String(b.id??''),'zh-Hant'));
}
function sortInternalProgress(key,direction){
 const memory=monthlyFilterMemory();
 memory.internalSortDir=direction??(memory.internalSortKey===key?-(memory.internalSortDir||1):1);
 memory.internalSortKey=key;render();
}
function internalProgressTableRows(list){
 return list.map(r=>`<tr class="${complete(r)?'finished':''}"><td>${esc(r.id)}${equipmentSite(r)==='unassigned'?'<small class="internal-site-unassigned">尚未設定廠區</small>':''}</td><td class="progress-equipment-name">${esc(r.name)}</td><td>${esc(r.unit)||'—'}</td><td>${esc(r.owner)||'—'}</td><td>${esc(r.due)||'—'}</td><td><button onclick="schedule('${r.key}',0)">${esc(r.date)||'設定日期'}</button></td></tr>`).join('')||`<tr><td colspan="${INTERNAL_COLUMNS.length}" class="empty">沒有符合條件的設備</td></tr>`;
}
function renderInternalProgress(){
 let initialized=false;
 const calendarStart=internalCalendarStart(),calendarMonths=new Set([calendarStart.slice(0,7),add(calendarStart,INTERNAL_CALENDAR_WEEKS*7-1).slice(0,7),month]);
 for(const r of db.rows)if(calendarMonths.has(r.month)&&matchesInternalProgressScope(r)&&!r.internalDateInitialized&&(!window.Cloud||Cloud.canWrite('internal'))){
  if(!r.date&&r.due){r.date=r.due;r.p[0]=true}
  r.internalDateInitialized=true;initialized=true;
 }
 if(initialized)persist();
 if(!window.Cloud||Cloud.canWrite('internal')){
  let moved=false;
  for(const r of internalCalendarRows()){
   if(!r.date||complete(r)||!isWeekend(r.date))continue;
   let d=previousWorkday(r.date);if(d<today())d=nextWorkday(r.date);
   r.date=d;moved=true;
  }
  if(moved)persist();
 }
 const oldEl=document.querySelector('.internal-calendar .calendar-focus-frame'),oldFrame=oldEl&&{left:oldEl.style.left,top:oldEl.style.top,width:oldEl.style.width,height:oldEl.style.height};
 const start=internalCalendarStart(),count=INTERNAL_CALENDAR_WEEKS*7,end=add(start,count-1),now=today();
 const canMove=!window.Cloud||Cloud.canWrite('internal');
 const selected=internalSelectedDate||now;
 const byDate=new Map();
 for(const r of internalCalendarRows()){
  if(!r.date||(r.date<start||r.date>end)&&r.date!==selected||inactiveEquipment(r))continue;
  const k=internalGroupKey(r);
  if(!byDate.has(r.date))byDate.set(r.date,new Map());
  const day=byDate.get(r.date);if(!day.has(k))day.set(k,[]);day.get(k).push(r);
 }
 const groupsOn=date=>[...(byDate.get(date)||new Map()).entries()].map(([k,list])=>{
  list.sort((a,b)=>Number(complete(a))-Number(complete(b))||String(a.id).localeCompare(String(b.id),'zh-Hant',{numeric:true}));
  const site=internalProgressSite(list[0]);
  return {k,list,site,siteClass:site==='jingke-cleanroom'?'is-cleanroom':'is-main',label:internalGroupPrefix(list[0])+' '+(list[0].name||''),done:list.every(complete)};
 }).sort((a,b)=>(a.site==='main'?0:1)-(b.site==='main'?0:1)||a.k.localeCompare(b.k,'zh-Hant',{numeric:true}));
 const arrow=d=>`<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
 const days=Array.from({length:count},(_,i)=>add(start,i)).filter(date=>!isWeekend(date)).map((date,i)=>{
  const holiday=taiwanCalendarDay(date),n=new Date(date+'T12:00:00').getDate();
  return `<div data-date="${date}" class="day ${holiday.holiday?'weekend is-holiday':''} ${date===now?'today':''} ${date<now?'is-past':''} ${date===selected?'is-selected':''}"><div class="daynum"><span>${n===1||i===0?(new Date(date+'T12:00:00').getMonth()+1)+'/'+n:n}</span>${holiday.label?`<span class="holiday-label">${esc(shortHolidayLabel(holiday.label))}</span>`:''}</div>${groupsOn(date).map(g=>{
   const movable=canMove&&!g.done&&date>now;
   return `<div class="event internal ${g.siteClass} ${g.done?'done':''} ${movable?'is-movable':''}" data-group="${esc(g.k)}" data-date="${date}"><span class="internal-calendar-label">${esc(g.label)}</span>${g.list.length>1?`<span class="internal-calendar-count">${g.list.length}</span>`:''}</div>`;
  }).join('')}</div>`;
 }).join('');
 const sd=new Date(selected+'T12:00:00'),selectedHoliday=taiwanCalendarDay(selected);
 const panelGroups=groupsOn(selected);
 const panel=`<section class="internal-day-panel" aria-label="${esc(selected)} 內校項目"><div class="internal-day-head"><h2>${selected.replaceAll('-','/')}（${'日一二三四五六'[sd.getDay()]}）</h2>${selectedHoliday.label?`<span class="holiday-label">${esc(selectedHoliday.label)}</span>`:''}</div>${panelGroups.length?panelGroups.map(g=>`<details class="internal-day-group ${g.siteClass}" data-group="${esc(g.k)}" ${internalPanelOpen.has(g.k)?'open':''} ontoggle="toggleInternalPanelGroup(this)"><summary>${esc(g.label)}</summary>${g.list.map(r=>`<div class="internal-calendar-item ${g.siteClass} ${complete(r)?'done':''} ${canMove&&!complete(r)&&selected>now?'is-movable':''}" data-key="${esc(r.key)}" data-date="${selected}"><b>${esc(r.id)}</b><span>${esc(r.name||'')}</span><small>有效日期 ${esc(r.due||'—')}</small></div>`).join('')}</details>`).join(''):''}</section>`;
 $('content').innerHTML=`<div class="calendar-workspace internal-calendar-workspace"><div class="toolbar calendar-toolbar"><button class="arrow-icon-button" aria-label="上一週" onclick="moveInternalWeek(-1)">${arrow('m15 6-6 6 6 6')}</button><input aria-label="月曆年月" type="month" value="${add(start,3).slice(0,7)}" onchange="setInternalCalendarMonth(this.value)"><button class="arrow-icon-button" aria-label="下一週" onclick="moveInternalWeek(1)">${arrow('m9 6 6 6-6 6')}</button><button onclick="resetInternalCalendar()">今日</button></div><div class="calendar internal-calendar" style="--calendar-weeks:${INTERNAL_CALENDAR_WEEKS}">${['一','二','三','四','五'].map(s=>`<div class="weekday">${s}</div>`).join('')}${days}</div>${panel}</div>`;
 bindInternalCalendar();placeInternalFocusFrame(oldFrame);runInternalMotion();
}
const INTERNAL_CALENDAR_WEEKS=4,INTERNAL_LONG_PRESS_MS=600;
let internalCalendarAnchor='',internalWeekSelected=false,internalSelectedDate='';
const internalPanelOpen=new Set();
function toggleInternalPanelGroup(el){el.open?internalPanelOpen.add(el.dataset.group):internalPanelOpen.delete(el.dataset.group)}
function internalCalendarRows(){return db.rows.filter(matchesInternalProgressScope)}
function isWeekend(date){const d=new Date(date+'T12:00:00').getDay();return d===0||d===6}
function isOffDay(date){return isWeekend(date)||!!taiwanCalendarDay(date).holiday}
function previousWorkday(date){let d=add(date,-1);while(isOffDay(d))d=add(d,-1);return d}
function nextWorkday(date){let d=add(date,1);while(isOffDay(d))d=add(d,1);return d}
function placeInternalFocusFrame(oldFrame){
 const calendar=document.querySelector('.internal-calendar');
 calendarFrameObserver?.disconnect();if(!calendar)return;
 const days=[...calendar.querySelectorAll('.day')],cells=internalWeekSelected?days.slice(0,5):days.filter(d=>d.classList.contains('today'));
 if(!cells.length)return;
 const frame=document.createElement('div');frame.className='calendar-focus-frame';frame.setAttribute('aria-hidden','true');calendar.append(frame);
 // Layout offsets ignore transforms, so cells mid-animation never shift the frame.
 const rect=()=>{const first=cells[0],last=cells.at(-1);return {left:first.offsetLeft+'px',top:first.offsetTop+'px',width:(last.offsetLeft+last.offsetWidth-first.offsetLeft)+'px',height:first.offsetHeight+'px'}};
 const place=()=>Object.assign(frame.style,rect());
 place();
 if(oldFrame&&!reducedMotion()&&JSON.stringify(oldFrame)!==JSON.stringify(rect()))frame.animate([oldFrame,rect()],{duration:200,easing:'ease'});
 calendarFrameObserver=new ResizeObserver(place);calendarFrameObserver.observe(calendar);
}
function internalGroupKey(r){return r.date+'|'+internalProgressSite(r)+'|'+internalGroupPrefix(r)}
function internalGroupPrefix(r){return String(r.id??'').replace(/-[^-]+$/,'')}
function weekStart(date){return add(date,-new Date(date+'T12:00:00').getDay())}
function internalCalendarStart(){return internalCalendarAnchor||weekStart(today())}
function moveInternalWeek(direction){internalCalendarAnchor=add(internalCalendarStart(),direction*7);internalWeekSelected=true;internalMotion={type:'week',dir:direction};render()}
function resetInternalCalendar(){internalCalendarAnchor='';internalWeekSelected=false;internalSelectedDate='';render()}
function setInternalCalendarMonth(month){if(!/^\d{4}-\d{2}$/.test(month))return;internalCalendarAnchor=month===today().slice(0,7)?'':weekStart(month+'-01');internalWeekSelected=false;render()}
function internalRowsForDrag(el){
 if(el.dataset.key)return db.rows.filter(r=>r.key===el.dataset.key);
 const [date,site,prefix]=el.dataset.group.split('|');
 return internalCalendarRows().filter(r=>r.date===date&&internalProgressSite(r)===site&&internalGroupPrefix(r)===prefix&&!inactiveEquipment(r)&&!complete(r));
}
function moveInternalRows(list,target){
 if(!list.length)return;
 const from=list[0].date;
 if(!(target>=today()&&target<from))return toast('只能往前移動，最早到今天');
 for(const r of list){
  if(complete(r)||r.date!==from)continue;
  r.date=target;r.p[0]=true;r.p[stages(r).length-1]=false;r.completed='';
 }
 save();toast('已移到 '+target.replaceAll('-','/'));
}
let internalMotion=null;
function internalAnimate(el,frames,duration,extra={}){if(!el||reducedMotion())return null;return el.animate(frames,{duration,easing:MOTION_EASE,fill:'backwards',...extra})}
function runInternalMotion(){
 const m=internalMotion;internalMotion=null;if(!m||reducedMotion())return;
 if(m.type==='week'){
  document.querySelectorAll('.internal-calendar .day').forEach(d=>internalAnimate(d,[{opacity:0,transform:`translateY(${m.dir*16}px)`},{opacity:1,transform:'none'}],250));
 }else if(m.type==='day'){
  // Every card animates; the stagger stops growing after 8, so a long day still settles quickly.
  [...document.querySelectorAll('.internal-day-panel>*')].forEach((el,i)=>internalAnimate(el,[{opacity:0,transform:'translateY(8px)'},{opacity:1,transform:'none'}],250,{delay:Math.min(i,8)*30}));
 }else if(m.type==='drop'){
  const target=document.querySelector(`.internal-calendar .event[data-group="${CSS.escape(m.group)}"]`);if(!target)return;
  const to=target.uiRect();
  internalAnimate(target,[{transform:`translate(${m.from.left-to.left}px,${m.from.top-to.top}px)`,boxShadow:'6px 8px 0 var(--color-primary)'},{transform:'none',boxShadow:'none'}],250);
 }
}
function animateInternalGroup(details,open){
 const items=[...details.querySelectorAll('.internal-calendar-item')];
 if(open){details.open=true;items.forEach((el,i)=>internalAnimate(el,[{opacity:0,transform:'translateY(-4px)'},{opacity:1,transform:'none'}],250,{delay:Math.min(i,12)*20}));return}
 if(reducedMotion()||!items.length){details.open=false;return}
 const run=items.map(el=>el.animate([{opacity:1,transform:'none'},{opacity:0,transform:'translateY(-4px)'}],{duration:150,easing:MOTION_EASE,fill:'forwards'}));
 Promise.all(run.map(x=>x.finished.catch(()=>{}))).then(()=>{details.open=false;run.forEach(x=>x.cancel())});
}
function bindInternalCalendar(){
 const grid=document.querySelector('.internal-calendar'),area=document.querySelector('.internal-calendar-workspace');if(!grid)return;
 let press=null,suppressClick=false;
 const reset=p=>{
  clearTimeout(p.timer);p.fill?.cancel();p.el.classList.remove('is-pressing','is-lifted');
  grid.classList.remove('is-dragging');grid.querySelectorAll('.is-drop-allowed,.is-drop-target').forEach(d=>d.classList.remove('is-drop-allowed','is-drop-target'));
 };
 const clear=()=>{if(!press)return;press.ghost?.remove();reset(press);press=null};
 const place=event=>{press.ghost.style.left=Math.round((event.clientX-press.dx)/uiZoom)+'px';press.ghost.style.top=Math.round((event.clientY-press.dy)/uiZoom)+'px'};
 const dayAt=event=>document.elementFromPoint(event.clientX,event.clientY)?.closest('.internal-calendar .day');
 const flyBack=p=>{
  const ghost=p.ghost,home=p.el.uiRect(),now=ghost.uiRect();
  if(reducedMotion()){ghost.remove();reset(p);return}
  ghost.animate([{transform:'translate(-2px,-4px)'},{transform:`translate(${home.left-now.left}px,${home.top-now.top}px)`,boxShadow:'none'}],{duration:200,easing:MOTION_EASE,fill:'forwards'}).finished.catch(()=>{}).then(()=>{ghost.remove();reset(p)});
 };
 area.onpointerdown=event=>{
  if(event.button!==0)return;
  const el=event.target.closest('.internal-calendar-item,.internal-calendar .event');if(!el)return;event.preventDefault();
  clear();
  press={el,x:event.clientX,y:event.clientY,lifted:false,id:event.pointerId};
  if(!el.classList.contains('is-movable'))return;
  el.classList.add('is-pressing');
  press.fill=el.animate([{backgroundSize:'0% 100%'},{backgroundSize:'100% 100%'}],{duration:reducedMotion()?1:INTERNAL_LONG_PRESS_MS,easing:'linear',fill:'forwards'});
  press.timer=setTimeout(()=>{
   if(!press)return;press.lifted=true;press.fill.cancel();el.classList.remove('is-pressing');
   try{area.setPointerCapture(press.id)}catch{}
   const from=el.dataset.date||'',now=today();
   const box=el.getBoundingClientRect();press.dx=press.x-box.left;press.dy=press.y-box.top;
   press.ghost=el.cloneNode(true);press.ghost.classList.remove('is-pressing');press.ghost.classList.add('internal-calendar-ghost');
   press.ghost.style.width=Math.round(box.width/uiZoom)+'px';
   el.parentElement.append(press.ghost);place({clientX:press.x,clientY:press.y});
   el.classList.add('is-lifted');grid.classList.add('is-dragging');
   grid.querySelectorAll('.day').forEach(d=>{if(d.dataset.date>=now&&d.dataset.date<from)d.classList.add('is-drop-allowed')});
   internalAnimate(press.ghost,[{transform:'none',boxShadow:'0 0 0 var(--color-primary)'},{transform:'translate(-2px,-4px)',boxShadow:'6px 8px 0 var(--color-primary)'}],150);
  },INTERNAL_LONG_PRESS_MS);
 };
 area.onpointermove=event=>{
  if(!press)return;
  if(!press.lifted){if(Math.hypot(event.clientX-press.x,event.clientY-press.y)>8){clearTimeout(press.timer);press.fill?.cancel();press.el.classList.remove('is-pressing');press.moved=true}return}
  event.preventDefault();place(event);
  const day=dayAt(event),old=grid.querySelector('.is-drop-target');
  if(old!==day){old?.classList.remove('is-drop-target');if(day?.classList.contains('is-drop-allowed')){day.classList.add('is-drop-target');internalAnimate(day,[{outlineColor:'transparent'},{outlineColor:'var(--color-internal-strong)'}],120)}}
 };
 area.onpointerup=event=>{
  if(!press)return;const p=press;press=null;
  if(!p.lifted){reset(p);return}
  suppressClick=true;setTimeout(()=>suppressClick=false);
  const day=dayAt(event),rows=internalRowsForDrag(p.el),target=day?.dataset.date;
  if(target&&day.classList.contains('is-drop-allowed')&&rows.length){
   const r=rows[0];internalMotion={type:'drop',from:p.ghost.uiRect(),group:target+'|'+internalProgressSite(r)+'|'+internalGroupPrefix(r)};
   p.ghost.remove();reset(p);moveInternalRows(rows,target);return;
  }
  if(target&&target!==rows[0]?.date)toast('只能往前移動，最早到今天');
  flyBack(p);
 };
 grid.onclick=event=>{const day=event.target.closest('.day');if(!day||suppressClick||day.dataset.date===(internalSelectedDate||today()))return;internalSelectedDate=day.dataset.date;internalMotion={type:'day'};render()};
 area.onclick=event=>{const summary=event.target.closest('.internal-day-group>summary');if(!summary)return;event.preventDefault();animateInternalGroup(summary.parentElement,!summary.parentElement.open)};
 area.onpointercancel=()=>{if(press?.lifted){const p=press;press=null;flyBack(p)}else clear()};
 area.oncontextmenu=event=>{if(event.target.closest('.is-movable'))event.preventDefault()};
}
const externalProgressOpen=new Set();
const externalDateViews=new Map();
function externalDateView(list){return externalDateViews.get(String(list[0].vendor||'').trim())||(list.every(r=>(r.mode||'收件')===(list[0].mode||'收件'))?list[0].mode||'收件':'收件')}
function externalDateForMode(r,mode){return (r.mode||'收件')===mode?r.date||'':mode==='收件'?r.receiptDate||'':r.shippedDate||''}
function changeExternalDateView(control){if(!['收件','寄出'].includes(control.value))return;const keys=new Set(JSON.parse(control.closest('table').dataset.equipmentKeys)),row=db.rows.find(r=>keys.has(r.key));if(!row)return;externalDateViews.set(String(row.vendor||'').trim(),control.value);render()}
function scheduleExternalDate(key,mode){scheduleExternalDates([key],mode)}
function scheduleExternalDates(keys,mode){
 if(window.Cloud&&!Cloud.canWrite('external'))return toast('此帳號僅供檢視');
 const list=db.rows.filter(r=>keys.includes(r.key)&&r.type==='外校');if(!list.length||!['收件','寄出'].includes(mode))return;
 const values=list.map(r=>externalDateForMode(r,mode)),same=values.every(v=>v===values[0]);
 modal('設定'+externalModeLabel(mode)+'日期',`<p>${list.length===1?esc(list[0].id)+' · '+esc(list[0].name):esc(list[0].vendor||'')+' · 全部 '+list.length+' 台設備'}</p><label class="field">${externalModeLabel(mode)}日期<input type="date" id="externalModeDate" value="${esc(same&&values[0]||today())}"></label>`,()=>{
  const date=$('externalModeDate').value,late=list.filter(r=>date&&r.calibrationDate&&date>r.calibrationDate);
  if(late.length)return toast(externalModeLabel(mode)+'日期不可晚於校驗日期（'+late.map(r=>r.id).join('、')+'）');
  for(const r of list){
   const current=externalDateForMode(r,mode);if(current===date)continue;
   if((r.mode||'收件')==='收件')r.receiptDate=r.date||'';else r.shippedDate=r.date||'';
   r[mode==='收件'?'receiptDate':'shippedDate']=date;
   const other=mode==='收件'?'寄出':'收件',otherDate=externalDateForMode(r,other);
   r.mode=date||!otherDate?mode:other;r.date=date||otherDate||'';
   r.p[stages(r).length-2]=!!r.date;
  }
  closeModal();save();
 });
}

function externalProgressTable(list){
 const displayMode=externalDateView(list),hasReturn=list.some(r=>r.type==='外校');
 return `<div class="tablewrap progress-table" onscroll="syncVendorHorizontal(this)"><table class="external-equipment-table" data-equipment-keys="${esc(JSON.stringify(list.map(r=>r.key)))}"><colgroup><col class="progress-col-equipment-id"><col class="progress-col-equipment-name"><col class="progress-col-asset"><col class="progress-col-due">${stages(list[0]).map((s,i)=>`${list[0].type==='遊校'&&i===2?'<col class="progress-col-step"><col class="progress-col-step">':''}<col class="${i===stages(list[0]).length-2?'progress-col-date':'progress-col-step'}">${hasReturn&&i===stages(list[0]).length-2?'<col class="progress-col-return">':''}`).join('')}</colgroup><thead><tr><th>設備編號</th><th>設備名稱</th><th>資產編號</th><th class="progress-due-cell">有效日期</th>${stages(list[0]).map((s,i)=>`${list[0].type==='遊校'&&i===2?'<th aria-label="不適用外送單"></th><th aria-label="不適用設備確認"></th>':''}<th class="${i===stages(list[0]).length-2?'':'progress-checkbox-cell'}">${i===stages(list[0]).length-2?(list[0].type==='外校'?`<select class="external-date-heading" aria-label="${esc(list[0].vendor)}寄出取件日期" onchange="changeExternalDateView(this)">${['寄出','收件'].map(mode=>`<option value="${mode}" ${displayMode===mode?'selected':''}>${externalModeLabel(mode)}日期</option>`).join('')}</select>`:`<span class="tour-date-heading">${s}</span>`):s}</th>${hasReturn&&i===stages(list[0]).length-2?'<th class="progress-return-cell">設備收回日期</th>':''}`).join('')}</tr></thead><tbody>${externalAllRow(list,displayMode)}${list.map(r=>`<tr class="${complete(r)?'finished':''}"><td>${esc(r.id)}</td><td class="progress-equipment-name">${esc(r.name)}</td><td class="muted">${esc(r.asset)}</td><td class="progress-due-cell">${esc(r.due)||'—'}</td>${stages(r).map((s,i)=>{
  const dateStage=i===stages(r).length-2;if(i===stages(r).length-1)return `<td class="progress-calibration-cell"><button aria-label="${esc(r.id)}校驗日期" onclick="setExternalCalibrationDate('${r.key}')">${esc(r.calibrationDate)||'設定日期'}</button></td>`;
  return `${r.type==='遊校'&&i===2?'<td></td><td></td>':''}<td class="${dateStage?'':'progress-checkbox-cell'}">${dateStage?`<div class="progress-date-controls ${r.type==='遊校'?'tour-date-controls':''}"><button aria-label="${esc(r.id)}${r.type==='外校'?externalModeLabel(displayMode):'遊校'}日期" onclick="${r.type==='外校'?`scheduleExternalDate('${r.key}','${displayMode}')`:`schedule('${r.key}',${i})`}">${(r.type==='外校'?externalDateForMode(r,displayMode):r.type==='遊校'&&tourDateEnd(r)!==r.date?`<span class="tour-date-range">${esc(r.date)}~${esc(tourDateEnd(r))}</span>`:r.date)||'設定日期'}</button></div>`:`<label class="step"><input aria-label="${esc(r.id)} ${esc(s)}" type="checkbox" ${r.p[i]?'checked':''} onchange="window.step('${r.key}',${i},this.checked)"></label>`}</td>${hasReturn&&dateStage?`<td class="progress-return-cell">${r.type==='外校'?`<div class="progress-date-controls"><button aria-label="${esc(r.id)}設備收回日期" onclick="setExternalReturnDate('${r.key}')">${esc(r.returnDate)||'設定日期'}</button></div>`:''}</td>`:''}`;
 }).join('')}</tr>`).join('')}</tbody></table></div>`;
}
function syncVendorHorizontal(source){
 const vendor=source.closest('.vendor-progress');if(!vendor)return;
 vendor.querySelectorAll('.vendor-progress-title,.progress-table').forEach(element=>{if(element!==source&&Math.abs(element.scrollLeft-source.scrollLeft)>1)element.scrollLeft=source.scrollLeft});
}
function toggleVendorProgress(event,summary){
 event.preventDefault();
 const details=summary.parentElement,body=details.querySelector('.vendor-progress-body');
 if(details._progressAnimation)details._progressAnimation.cancel();
 const expand=details._progressTarget===undefined?!details.open:!details._progressTarget;
 details._progressTarget=expand;
 const start=details.open?body.uiRect().height:0;
 details.open=true;
 const finish=()=>{details.open=expand;expand?externalProgressOpen.add(details.dataset.progressGroup):externalProgressOpen.delete(details.dataset.progressGroup);delete details._progressTarget;delete details._progressAnimation};
 if(matchMedia('(prefers-reduced-motion: reduce)').matches){finish();return}
 const animation=body.animate([{height:start+'px',paddingTop:(expand?0:16)+'px',opacity:expand?0:1},{height:(expand?body.scrollHeight:0)+'px',paddingTop:(expand?16:0)+'px',opacity:expand?1:0}],{duration:200,easing:'ease-in-out'});
 details._progressAnimation=animation;animation.onfinish=finish;
}
function vendorProgressStages(equipment){
 const external=equipment.some(r=>r.type==='外校'),tour=equipment.some(r=>r.type==='遊校');
 const definitions=external?
  [['報價單',0],['請購單',1],['外送單',2],['設備確認',3],[tour?'寄出／取件／遊校日期':'寄出／取件日期','date'],['設備收回日期','return'],['校驗日期','calibration']]:
  [['報價單',0],['請購單',1],['遊校日期','date'],['校驗日期','calibration']];
 return definitions.map(([label,key])=>{
  const applicable=equipment.filter(r=>!(r.type==='遊校'&&(key===2||key===3||key==='return')));
  const count=applicable.filter(r=>key==='date'?!!r.date:key==='calibration'?!!r.calibrationDate:key==='return'?!!r.returnDate:!!r.p[key]).length;
  return {label,done:applicable.length>0&&count===applicable.length,count,total:applicable.length};
 });
}
// Steps are a checklist without order: one square chip per step on a fixed seven-column grid, so every
// vendor lines up (tour-only vendors leave the two shipping columns empty), with the done count at the end.
function vendorProgressBar(equipment){
 const nodes=vendorProgressStages(equipment),completed=nodes.filter(node=>node.done).length;
 const slots=nodes.length===4?[nodes[0],nodes[1],null,null,nodes[2],null,nodes[3]]:nodes;
 return `<div class="vendor-stage-progress ${completed===nodes.length?'is-complete':''}" role="group" aria-label="廠商進度：已完成 ${completed}／${nodes.length} 項">${slots.map(node=>node?(node.done||!node.count?`<span class="vendor-stage-chip ${node.done?'is-done':''}" aria-label="${node.label}${node.done?' 已完成':' 未完成'}"><span>${node.label}</span></span>`
  :`<span class="vendor-stage-chip is-partial" style="--partial:${Math.round(100*node.count/node.total)}%" aria-label="${node.label} 已完成 ${node.count}／${node.total}"><span>${node.label}</span><span class="vendor-stage-fraction">${node.count}/${node.total}</span></span>`):'<span class="vendor-stage-chip is-empty" aria-hidden="true"></span>').join('')}<span class="vendor-stage-count">${completed}/${nodes.length}</span></div>`;
}
function renderExternalProgress(){
 const list=filtered('外校／遊校').filter(r=>!inactiveEquipment(r)),vendors=new Map();
 for(const row of list){const vendor=String(row.vendor??'').trim();if(!vendor)continue;if(!vendors.has(vendor))vendors.set(vendor,[]);vendors.get(vendor).push(row)}
 const groups=[...vendors].sort(([a],[b])=>a.localeCompare(b,'zh-Hant'));
 $('content').innerHTML=`<div class="external-progress-workspace"><div class="toolbar">${equipmentMonthSelect('外校進度')}</div>${groups.map(([vendor,equipment])=>`<details class="panel vendor-progress" data-progress-group="${esc(vendor)}" ontoggle="this.open?externalProgressOpen.add(this.dataset.progressGroup):externalProgressOpen.delete(this.dataset.progressGroup)" ${externalProgressOpen.has(vendor)?'open':''}><summary class="vendor-progress-title" onscroll="syncVendorHorizontal(this)" onclick="toggleVendorProgress(event,this)"><span class="vendor-name">${esc(vendor)}</span>${vendorProgressBar(equipment)}</summary><div class="vendor-progress-body">${['外校','遊校'].map(type=>{
  const items=equipment.filter(r=>r.type===type);if(!items.length)return '';
  return `<section class="group progress-type-${type==='外校'?'external':'tour'}">${externalProgressTable(items)}</section>`;
 }).join('')}</div></details>`).join('')||'<div class="empty">沒有符合條件的設備</div>'}</div>`;
 document.querySelectorAll('.progress-all-row input[data-indeterminate]').forEach(input=>input.indeterminate=true);
}
function changeMode(key,mode){let r=db.rows.find(x=>x.key===key);if(r.date&&!confirm('切換寄出／收件將清除原日期與完成紀錄，確定？'))return render();r.mode=mode;r.date='';r.calibrationDate='';r.p[stages(r).length-2]=r.p[stages(r).length-1]=false;r.completed='';save()}
function step(key,i,checked){let r=db.rows.find(x=>x.key===key);if(!r)return;
 if(r.type!=='內校'){
  if(i>=stages(r).length-2)return;
  r.p[i]=checked;save();return;
 }
 if(checked&&i>0&&!r.p[i-1])return;
 if(!checked){for(let j=i;j<stages(r).length;j++)r.p[j]=false;let di=r.type==='內校'?0:stages(r).length-2;if(i<=di){r.date='';r.dateEnd=''}if(r.type!=='內校')r.calibrationDate='';r.completed='';save();return}if(i===stages(r).length-1){modal('校驗完成',`<p>${esc(r.id)} · ${esc(r.name)}</p><label class="field">完成日期<input type="date" id="finish" value="${today()}" max="${today()}"></label>`,()=>{let d=$('finish').value;if(!d||d>today())return toast('完成日期不可為未來');r.p[i]=true;r.completed=d;closeModal();save()});render()}else{r.p[i]=true;save()}}
function schedule(key,i){let r=db.rows.find(x=>x.key===key);modal('設定日期',`<p>${esc(r.id)} · ${esc(r.name)}</p>${r.type==='遊校'?`<div class="formgrid"><label class="field">開始日期<input type="date" id="schedule" value="${r.date||today()}" oninput="syncTourDates()" onchange="syncTourDates()"></label><label class="field">結束日期<input type="date" id="scheduleEnd" value="${tourDateEnd(r)||r.date||today()}"></label></div>`:`<label class="field">${r.type==='內校'?'預計校驗日':r.mode+'日期'}<input type="date" id="schedule" value="${r.date||r.due||today()}"></label>`}`,()=>{let d=$('schedule').value;if(d&&r.type==='外校'&&(r.mode||'收件')==='收件'&&r.calibrationDate&&d>r.calibrationDate)return toast('收件日期不可晚於校驗日期');if(d&&r.type==='內校'){if(r.due&&r.due>=today()&&d>r.due)return toast('不得晚於有效日期');if(r.due&&r.due<today()&&d<today())return toast('已過期設備請安排今天或之後');if(!r.due&&d.slice(0,7)!==r.month)return toast('有效日期空白時請選所屬月份')}if(r.type==='遊校'){
 const end=d&&$('scheduleEnd').value?$('scheduleEnd').value:d;
 if(d&&end<d)return toast('結束日期不可早於開始日期');
 if(d&&r.calibrationDate&&d>r.calibrationDate)return toast('遊校日期不可晚於校驗日期');
 r.date=d;r.dateEnd=end>d?end:'';r.p[i]=!!d;closeModal();save();return;
 }if(!d&&!confirm('清除日期及後續進度？'))return;if(r.date!==d){r.date=d;r.p[i]=!!d;r.p[stages(r).length-1]=false;r.completed='';if(!d)for(let j=i;j<stages(r).length;j++)r.p[j]=false}closeModal();save()})}
function vendors(){return [...new Set(rows().filter(r=>r.type!=='內校').map(r=>r.vendor||'未指定廠商'))]}
let vendorSearch='',vendorSortKey='frequency',vendorSortDir=-1;
const vendorInfoFields=[['name','廠商名稱'],['cycleDays','校驗週期'],['sendDays','預計送出天數'],['contact','聯絡人'],['contactMethod','聯絡方式'],['email','E-mail'],['notes','備註']];
function vendorContacts(v){
 if(Array.isArray(v.contacts)&&v.contacts.length)return v.contacts.map((c,i)=>({name:String(c.name||''),method:String(c.method||''),email:String(c.email===undefined&&i===0?v.email||'':c.email||'')})).filter(c=>c.name||c.method||c.email);
 return v.contact||v.contactMethod||v.email?[{name:v.contact||'',method:v.contactMethod||'',email:v.email||''}]:[];
}
function vendorInfoValue(v,key){if(['contact','contactMethod','email'].includes(key))return vendorContacts(v).map(c=>key==='contact'?c.name:key==='email'?c.email:c.method).join('\n');return key==='cycleDays'?vendorCycleStats(v).days??'':key==='sendDays'?vendorSendStats(v).days??'':v[key]??''}
function vendorInfoCell(v,key){
 if(key==='name')return `<strong class="vendor-name-main">${esc(v.name)}</strong>${v.vendorNote?`<span class="vendor-name-note">${esc(v.vendorNote)}</span>`:''}`;
 if(key==='cycleDays'){const stats=vendorCycleStats(v);return `<button class="vendor-cycle-history" aria-label="查看 ${esc(v.name)} 校驗週期紀錄" title="${stats.count?'依 '+stats.count+' 台設備平均計算':'查看校驗週期紀錄'}" onclick="showVendorCycleHistory('${esc(v.id)}')"><span>${stats.days==null?'—':esc(stats.days)}</span><span>${stats.days==null?'':'天'}</span></button>`}
 if(key==='sendDays'){const stats=vendorSendStats(v);return `<span class="vendor-cycle-history vendor-send-days" title="${stats.count?'依 '+stats.count+' 台設備的寄出／取件日期到設備收回日期平均計算':'尚無設備收回日期'}"><span>${stats.days==null?'—':esc(stats.days)}</span><span>${stats.days==null?'':'天'}</span></span>`}
 if(['contact','contactMethod','email'].includes(key)){const contacts=vendorContacts(v);return contacts.length?contacts.map((c,i)=>`<div class="vendor-contact-line">${contacts.length>1?`<small>${i+1}.</small> `:''}${esc(key==='contact'?c.name:key==='email'?c.email:c.method)||'—'}</div>`).join(''):'—'}
 return esc(v[key])||'—';
}
let vendorContactSequence=0;
function vendorContactRow(contact){
 const index=vendorContactSequence++,suffix=index?'_'+index:'';
 return `<div class="vendor-contact-pair"><label>聯絡人<input id="vendor_contact${suffix}" data-vendor-contact-name value="${esc(contact.name||'')}" autocomplete="off"></label><label>聯絡方式<input id="vendor_contactMethod${suffix}" data-vendor-contact-method value="${esc(contact.method||'')}" autocomplete="tel"></label><label>E-mail<input id="vendor_email${suffix}" type="email" data-vendor-contact-email value="${esc(contact.email||'')}" autocomplete="email"></label>${index?'<button type="button" class="vendor-contact-remove danger" aria-label="移除這位聯絡人" onclick="removeVendorContact(this)">移除</button>':'<span></span>'}</div>`;
}
function addVendorContact(){const container=$('vendorContactRows');if(!container)return;container.insertAdjacentHTML('beforeend',vendorContactRow({}));container.lastElementChild.querySelector('input').focus()}
function removeVendorContact(button){button.closest('.vendor-contact-pair').remove()}
function showVendorCycleHistory(id){
 const vendor=(db.externalVendors||[]).find(v=>v.id===id);if(!vendor)return;
 const entries=vendorCalibrationHistory(vendor),stats=vendorCycleStats(vendor),years=[...new Set(entries.map(e=>e.month.slice(0,4)))].sort().reverse();
 modal(vendor.name+'｜校驗週期紀錄',`<div class="vendor-history-overview">${stats.days==null?'尚無校驗週期':(stats.count?'平均校驗週期：':'手動校驗週期：')+esc(stats.days)+' 天'}${entries.length?' · '+entries.length+' 筆紀錄'+(stats.count<entries.length?'，'+stats.count+' 台可計算':''):''}</div><div class="vendor-history-groups">${years.map(year=>`<details class="vendor-history-year" open><summary>${esc(year)}年</summary>${[...new Set(entries.filter(e=>e.month.startsWith(year+'-')).map(e=>e.month))].sort().reverse().map(month=>`<section class="vendor-history-month"><h3>${Number(month.slice(5))}月</h3><table><thead><tr><th>設備編號</th><th>設備名稱</th><th>校驗週期</th></tr></thead><tbody>${entries.filter(e=>e.month===month).map(e=>`<tr title="${e.dateType}：${esc(e.start)||'未設定'}；校驗：${esc(e.date)}${e.days==null?'；缺少有效寄出／收件日期或日期先後不正確':''}"><td>${esc(e.id)}</td><td>${esc(e.name)}</td><td>${e.days==null?'—':esc(e.days)+' 天'}</td></tr>`).join('')}</tbody></table></section>`).join('')}</details>`).join('')||''}</div>`,null,'',false);
 $('dialog').classList.add('vendor-history-dialog');
}

function vendorInfoList(search=vendorSearch){
 const needle=search.trim().toLocaleLowerCase();
 return (db.externalVendors||[]).filter(v=>!needle||[...vendorInfoFields,['vendorNote','廠商備註']].some(([key])=>String(vendorInfoValue(v,key)).toLocaleLowerCase().includes(needle))).sort((a,b)=>{
  if(vendorSortKey==='frequency')return (vendorCalibrationItemCount(a)-vendorCalibrationItemCount(b))*vendorSortDir||String(a.name).localeCompare(String(b.name),'zh-Hant',{numeric:true});
  if(vendorSortKey==='sendDays'){const left=vendorSendStats(a).days??Infinity,right=vendorSendStats(b).days??Infinity;return (left-right||String(a.name).localeCompare(String(b.name),'zh-Hant'))*vendorSortDir}
  if(vendorSortKey==='cycleDays'){const left=vendorCycleStats(a).days==null?Infinity:Number(vendorCycleStats(a).days),right=vendorCycleStats(b).days==null?Infinity:Number(vendorCycleStats(b).days);return (left-right||String(a.name).localeCompare(String(b.name),'zh-Hant'))*vendorSortDir}
  return String(vendorInfoValue(a,vendorSortKey)).localeCompare(String(vendorInfoValue(b,vendorSortKey)),'zh-Hant',{numeric:true})*vendorSortDir;
 });
}
function vendorInfoRows(){
 const canEdit=!window.Cloud||Cloud.canWrite('vendors');
 return vendorInfoList().map(v=>`<tr>${vendorInfoFields.map(([key])=>`<td>${vendorInfoCell(v,key)}</td>`).join('')}${canEdit?`<td><div class="registry-actions"><button class="registry-edit" aria-label="編輯廠商 ${esc(v.name)}" title="編輯" onclick="editVendorInfo('${esc(v.id)}')"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m16 3 5 5M3 21l5-1 13-13a2.1 2.1 0 0 0-5-5L3 15z"/><path d="m3 15 5 5"/></svg></button><button class="registry-delete" aria-label="刪除廠商 ${esc(v.name)}" title="刪除" onclick="deleteVendorInfo('${esc(v.id)}')"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg></button></div></td>`:''}</tr>`).join('')||`<tr><td colspan="${vendorInfoFields.length+Number(canEdit)}" class="empty vendor-info-empty">`+((db.externalVendors||[]).length?'沒有符合條件的廠商':'尚未新增廠商')+'</td></tr>'}
function searchVendorInfo(value){vendorSearch=value;$('vendorInfoRows').innerHTML=vendorInfoRows()}
function sortVendorInfo(key){vendorSortDir=vendorSortKey===key?-vendorSortDir:1;vendorSortKey=key;renderVendorInfo()}
function renderVendorInfo(){
 const canEdit=!window.Cloud||Cloud.canWrite('vendors');
 $('content').innerHTML=`<div class="vendor-info-workspace"><div class="toolbar"><input class="search vendor-info-search" aria-label="搜尋外校廠商資訊" placeholder="搜尋" value="${esc(vendorSearch)}" oninput="searchVendorInfo(this.value)"><span class="spacer"></span>${canEdit?`<button class="primary" onclick="editVendorInfo()">＋ 新增廠商</button>`:''}</div><div class="tablewrap"><table class="vendor-info-table"><thead><tr>${vendorInfoFields.map(([key,label])=>`<th><button class="registry-column-sort" onclick="sortVendorInfo('${key}')">${label} <span aria-hidden="true">${vendorSortKey===key?(vendorSortDir===1?'↑':'↓'):'↕'}</span></button></th>`).join('')}${canEdit?'<th aria-label="操作"></th>':''}</tr></thead><tbody id="vendorInfoRows">${vendorInfoRows()}</tbody></table></div></div>`;
}
const reminderStatuses={missing:'設備已移除',inactive:'設備不適用',done:'校驗完成',scheduled:'尚未到提醒月份',active:'提醒中',overdue:'已逾期'};
const calibrationReminders=()=>db.settings.calibrationReminders||[];
const isExternalCalibration=row=>['外校','遊校'].includes(row.type);
const canManageCalibrationReminders=()=>!window.Cloud||Cloud.canWrite('reminders');
// A reminder fires once in its month, or with repeat=N every N years from that month (same calendar month).
const addReminderYears=(month,years)=>`${Number(month.slice(0,4))+years}-${month.slice(5,7)}`;
function calibrationReminderStatus(reminder,row,day){
 if(!row)return {status:'missing',noticeMonth:reminder.month};
 if(!isExternalCalibration(row)||inactiveEquipment(row))return {status:'inactive',noticeMonth:reminder.month};
 const now=day.slice(0,7),repeat=Number(reminder.repeat)||0,late=()=>(row.due?row.due<day:row.month&&row.month<now)?'overdue':'active';
 if(!repeat){
  if(complete(row))return {status:'done',noticeMonth:reminder.month};
  return {status:now<reminder.month?'scheduled':late(),noticeMonth:reminder.month};
 }
 if(now<reminder.month)return {status:'scheduled',noticeMonth:reminder.month};
 const cycles=Math.floor((Number(now.slice(0,4))-Number(reminder.month.slice(0,4))-(now.slice(5)<reminder.month.slice(5)?1:0))/repeat),current=addReminderYears(reminder.month,cycles*repeat);
 if(row.calibrationDate&&row.calibrationDate.slice(0,7)>=current)return {status:'scheduled',noticeMonth:addReminderYears(current,repeat)};
 return {status:late(),noticeMonth:current};
}
// A repeating reminder follows the equipment's latest registry record, so next cycle's record is picked up.
function calibrationReminderRow(reminder,equipment){
 const row=equipment.get(reminder.rowKey);
 if(!Number(reminder.repeat))return row;
 const id=String(row?.id??reminder.equipmentId??'').trim();
 return db.rows.filter(r=>String(r.id??'').trim()===id).sort((a,b)=>String(b.month).localeCompare(String(a.month)))[0]||row;
}
function calibrationReminderEntries(day=today()){
 const equipment=new Map(db.rows.map(row=>[row.key,row]));
 return calibrationReminders().map(reminder=>{
  const row=calibrationReminderRow(reminder,equipment);
  return {reminder,row,...calibrationReminderStatus(reminder,row,day)};
 });
}
function reminderRepeatText(reminder,noticeMonth){
 const repeat=Number(reminder.repeat)||0;
 if(!repeat)return formatNoticeMonth(reminder.month);
 return `${repeat===1?'每年':'每 '+repeat+' 年'} ${Number(reminder.month.slice(5))} 月（${formatNoticeMonth(noticeMonth)}）`;
}

let reminderSearch='';
const reminderColumns=['設備編號','設備名稱','外校廠商','廠商校驗週期','有效日期','提醒月份','狀態','備註'];
function calibrationReminderRows(){
 const canEdit=canManageCalibrationReminders(),needle=reminderSearch.trim().toLocaleLowerCase();
 const entries=calibrationReminderEntries().sort((a,b)=>a.noticeMonth.localeCompare(b.noticeMonth));
 const tableRows=entries.map(({reminder,row,status,noticeMonth})=>{
  const fields=[row?.id??reminder.equipmentId,row?.name??reminder.equipmentName,row?.vendor,row?equipmentVendorCycleText(row):'',row?.due,reminderRepeatText(reminder,noticeMonth),reminderStatuses[status],reminder.notes];
  if(!fields.some(value=>String(value??'').toLocaleLowerCase().includes(needle)))return '';
  return `<tr>${fields.map(value=>`<td>${esc(value)||'—'}</td>`).join('')}${canEdit?`<td><div class="registry-actions">
   <button class="registry-edit" aria-label="編輯通知 ${esc(fields[0])}" title="編輯" data-reminder-id="${esc(reminder.id)}" onclick="editCalibrationReminder(this.dataset.reminderId)">${registryActionIcons.edit}</button>
   <button class="registry-delete" aria-label="刪除通知 ${esc(fields[0])}" title="刪除" data-reminder-id="${esc(reminder.id)}" onclick="deleteCalibrationReminder(this.dataset.reminderId)">${registryActionIcons.delete}</button>
  </div></td>`:''}</tr>`;
 }).join('');
 return tableRows||`<tr><td colspan="${reminderColumns.length+Number(canEdit)}" class="vendor-info-empty">${entries.length?'沒有符合條件的通知':'尚未新增設備校驗通知'}</td></tr>`;
}
function searchCalibrationReminders(value){
 reminderSearch=value;
 $('calibrationReminderRows').innerHTML=calibrationReminderRows();
}
function renderCalibrationReminders(){
 const canEdit=canManageCalibrationReminders();
 $('content').innerHTML=`<div class="vendor-info-workspace"><div class="toolbar">
  <input class="search vendor-info-search" aria-label="搜尋設備校驗通知" placeholder="搜尋" value="${esc(reminderSearch)}" oninput="searchCalibrationReminders(this.value)">
  <span class="spacer"></span>${canEdit?'<button class="primary" onclick="editCalibrationReminder()">＋ 新增通知</button>':''}
 </div><div class="tablewrap"><table class="vendor-info-table calibration-reminders-table"><thead><tr>${reminderColumns.map(label=>`<th>${label}</th>`).join('')}${canEdit?'<th aria-label="操作"></th>':''}</tr></thead><tbody id="calibrationReminderRows">${calibrationReminderRows()}</tbody></table></div></div>`;
}
function setupReminderEquipmentPicker(equipment,selectedKey){
 const button=$('reminderEquipmentPick');
 const items=equipment.map(row=>({value:row.key,title:row.id||'',sub:row.name||'',search:[row.id,row.name,row.asset].filter(Boolean).join(' ')}));
 let selected=items.find(it=>it.value===selectedKey);
 const show=()=>{button.classList.toggle('is-empty',!selected);button.querySelector('span').textContent=selected?[selected.title,selected.sub].filter(Boolean).join(' · '):'選擇設備'};
 show();
 button.onclick=()=>pickPanelOpen(button,{items,placeholder:'搜尋設備編號、名稱或資產編號',label:'搜尋外校／遊校設備',onPick:key=>{selected=items.find(it=>it.value===key);show();button.focus()}});
 return ()=>selected?.value;
}
function editCalibrationReminder(id){
 if(!canManageCalibrationReminders())return;
 const current=calibrationReminders().find(item=>item.id===id);
 if(id&&!current)return;
 const assignedKeys=new Set(calibrationReminders().filter(item=>item.id!==id).map(item=>item.rowKey));
 const equipment=db.rows.filter(row=>row.key===current?.rowKey||isExternalCalibration(row)&&!inactiveEquipment(row)&&!complete(row)&&!assignedKeys.has(row.key))
  .sort((a,b)=>String(a.id).localeCompare(String(b.id),'zh-Hant',{numeric:true})||(b.key===current?.rowKey)-(a.key===current?.rowKey)||String(b.month).localeCompare(String(a.month)))
  .filter((row,i,list)=>i===0||String(list[i-1].id).trim()!==String(row.id).trim());
 if(!equipment.length)return toast('沒有可設定提醒的外校／遊校設備');
 modal(id?'編輯設備校驗通知':'新增設備校驗通知',`<form id="calibrationReminderForm" class="formgrid">
  <div class="field full reminder-equipment-picker"><label for="reminderEquipmentPick">外校／遊校設備</label><button type="button" id="reminderEquipmentPick" class="paper-pick is-empty" aria-haspopup="listbox"><span>選擇設備</span><svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></button></div>
  <label class="field">提醒月份<select id="reminderMonth">${Array.from({length:12},(_,i)=>i+1).map(m=>`<option value="${m}" ${Number((current?.month||today()).slice(5,7))===m?'selected':''}>${m} 月</option>`).join('')}</select></label>
  <label class="field">重複<select id="reminderRepeat">${[[1,'每年'],[2,'每 2 年'],[3,'每 3 年'],[4,'每 4 年'],[5,'每 5 年']].map(([v,l])=>`<option value="${v}" ${Number(current?.repeat||1)===v?'selected':''}>${l}</option>`).join('')}</select></label>
  <label class="field full">備註<textarea id="reminderNotes" rows="3" maxlength="300">${esc(current?.notes||'')}</textarea></label>
 </form>`,()=>{
  const equipmentKey=selectedEquipmentKey();
  if(!equipmentKey)return toast('請選擇設備');
  if(!$('calibrationReminderForm').reportValidity())return;
  const row=db.rows.find(row=>row.key===equipmentKey),picked=String($('reminderMonth').value).padStart(2,'0'),now=today().slice(0,7);
  // The first reminder is the next time that month comes round; an edit that keeps the month keeps its cycle.
  const month=current?.month?.slice(5,7)===picked&&Number(current?.repeat)?current.month:`${Number(now.slice(0,4))+(picked<now.slice(5,7)?1:0)}-${picked}`;
  if(!row||!isExternalCalibration(row)||inactiveEquipment(row))return toast('請選擇可設定提醒的設備');
  if(calibrationReminders().some(item=>item.id!==id&&item.rowKey===row.key))return toast('這筆設備已設定通知');
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month))return toast('請輸入有效的提醒年月');
  const repeat=Number($('reminderRepeat').value)||1;
  const next={id:id||uid(),rowKey:row.key,equipmentId:row.id,equipmentName:row.name,month,repeat,notes:$('reminderNotes').value.trim()};
  db.settings.calibrationReminders=current?calibrationReminders().map(item=>item.id===id?next:item):[...calibrationReminders(),next];
  closeModal();save();
 });
 const selectedEquipmentKey=setupReminderEquipmentPicker(equipment,current?.rowKey);
 $('calibrationReminderForm').onsubmit=event=>{event.preventDefault();$('modalSave').click()};
}
function deleteCalibrationReminder(id){
 if(!canManageCalibrationReminders())return;
 const entry=calibrationReminderEntries().find(({reminder})=>reminder.id===id);
 if(!entry)return;
 modal('刪除設備校驗通知',`<p>確定刪除「${esc(entry.row?.id??entry.reminder.equipmentId)}」的校驗通知？</p>`,()=>{
  db.settings.calibrationReminders=calibrationReminders().filter(item=>item.id!==id);
  closeModal();save();
 },'確認刪除');
}

function renameVendorReferences(vendor,name){
 const affected=new Set(),previousNames=new Set();
 for(const r of db.rows)if(['外校','遊校'].includes(r.type)&&(r.vendorInfoId===vendor.id||!(db.externalVendors||[]).some(v=>v.id===r.vendorInfoId)&&String(r.vendor||'').trim().toLocaleLowerCase()===vendor.name.trim().toLocaleLowerCase())){affected.add(r.key);previousNames.add(r.vendor);r.vendor=name;r.vendorInfoId=vendor.id}
 for(const [id,state]of Object.entries(db.events))if(state.signature?.split(',').some(key=>affected.has(key)))for(const previous of previousNames)if(previous&&id.endsWith('_'+previous)){const next=id.slice(0,-previous.length)+name;if(next!==id&&!db.events[next]){db.events[next]=state;delete db.events[id]}break}
}
function editVendorInfo(id){
 if(window.Cloud&&!Cloud.canWrite('vendors'))return toast('此帳號僅供檢視');
 const vendor=(db.externalVendors||[]).find(v=>v.id===id);if(id&&!vendor)return;
 const current=vendor||{};const cycleStats=vendor?vendorCycleStats(vendor):{count:0,days:null};
 vendorContactSequence=0;const contacts=vendorContacts(current);if(!contacts.length)contacts.push({});
 modal(id?'編輯外校廠商':'新增外校廠商',`<form id="vendorInfoForm"><div class="formgrid"><label class="field">廠商名稱<input id="vendor_name" required maxlength="200" value="${esc(current.name||'')}"></label><label class="field">廠商備註<input id="vendor_vendorNote" value="${esc(current.vendorNote||'')}" ></label><label class="field">校驗週期（天）<input id="vendor_cycleDays" type="number" min="0" step="any" ${cycleStats.count?'disabled title="依設備日期自動計算"':''} value="${esc(cycleStats.count?cycleStats.days:current.cycleDays??'')}"></label><section class="vendor-contact-editor full"><div class="vendor-contact-heading"><h3>聯絡資料</h3><button type="button" onclick="addVendorContact()">＋ 新增聯絡人</button></div><div id="vendorContactRows">${contacts.map(vendorContactRow).join('')}</div></section><label class="field full">備註<textarea id="vendor_notes" rows="3">${esc(current.notes||'')}</textarea></label></div></form>`,()=>{
  const form=$('vendorInfoForm');if(!form.reportValidity())return;
  const next=Object.fromEntries(['name','vendorNote','cycleDays','notes'].map(key=>[key,$('vendor_'+key).value.trim()]));next.contacts=[...$('vendorContactRows').querySelectorAll('.vendor-contact-pair')].map(row=>({name:row.querySelector('[data-vendor-contact-name]').value.trim(),method:row.querySelector('[data-vendor-contact-method]').value.trim(),email:row.querySelector('[data-vendor-contact-email]').value.trim()})).filter(c=>c.name||c.method||c.email);next.contact=next.contacts[0]?.name||'';next.contactMethod=next.contacts[0]?.method||'';next.email=next.contacts[0]?.email||'';
  if(!next.name)return toast('請填寫廠商名稱');
  if(vendor&&vendor.name!==next.name&&window.Cloud&&!Cloud.isAdmin()){
   const linked=db.rows.some(row=>row.type!=='內校'&&(row.vendorInfoId===vendor.id||String(row.vendor||'').trim().toLocaleLowerCase()===vendor.name.trim().toLocaleLowerCase()));
   if(linked)return toast('已連結設備的廠商名稱請由管理者修改');
  }
  if((db.externalVendors||[]).some(v=>v.id!==id&&v.name.trim().toLocaleLowerCase()===next.name.toLocaleLowerCase()))return toast('廠商名稱已存在');
  next.cycleDays=cycleStats.count?current.cycleDays??null:next.cycleDays===''?null:Number(next.cycleDays);
  if(next.cycleDays!==null&&(!Number.isFinite(next.cycleDays)||next.cycleDays<0))return toast('請填寫有效的校驗天數');
  db.externalVendors??=[];
  if(vendor){if(vendor.name!==next.name)renameVendorReferences(vendor,next.name);Object.assign(vendor,next)}else db.externalVendors.push({id:uid(),...next});
  closeModal();save();toast(id?'廠商資訊已更新':'廠商已新增');
 });
 $('dialog').classList.add('vendor-edit-dialog');
 $('vendorInfoForm').onsubmit=event=>{event.preventDefault();$('modalSave').click()};
}
function deleteVendorInfo(id){
 if(window.Cloud&&!Cloud.canWrite('vendors'))return toast('此帳號僅供檢視');
 const vendor=(db.externalVendors||[]).find(v=>v.id===id);if(!vendor)return;
 modal('刪除外校廠商',`<p>確定刪除「${esc(vendor.name)}」的廠商資訊？</p>`,()=>{db.externalVendors=db.externalVendors.filter(v=>v.id!==id);closeModal();save();toast('廠商資訊已刪除')},'確認刪除');
}

const REPORT_SRC='report.html?v=20261230-830';
function renderReport(){
 const reportDatabase=db;
 const previous=$('reportframe')?.contentWindow;
 try{if(previous&&typeof previous.appSaveDraftNow==='function')previous.appSaveDraftNow()}catch(error){if(error.name!=='SecurityError')throw error}
 $('content').innerHTML=`<iframe id="reportframe" class="report-workspace report-initializing" title="量測設備校驗管理月報" src="${REPORT_SRC}"></iframe>`;
 const frame=$('reportframe');let retried=false;
 const failed=error=>{
  if(!frame.isConnected)return;
  if(error.name==='SecurityError'&&!retried){retried=true;const url=new URL('report.html',location.href);url.searchParams.set('v','20261208-206');url.searchParams.set('retry',Date.now());frame.src=url.href;return}
  frame.classList.remove('report-initializing');
  $('content').innerHTML='<section class="panel"><h2>月報暫時無法載入</h2><p>請重新載入月報；若持續發生，請重新整理網頁後再試。</p><button class="primary" onclick="renderReport()">重新載入月報</button></section>';
  toast(error.name==='SecurityError'?'月報頁面存取遭瀏覽器阻擋，請重試':'月報載入失敗：'+error.message);
 };
 frame.onload=()=>{
  if(!frame.isConnected)return;
  const w=frame.contentWindow;
  try{
   w.document.body.classList.add('report-embedded');
   const fit=()=>{if(frame.isConnected&&typeof w.fitPreview==='function')w.fitPreview()};
   const observer=new ResizeObserver(fit);observer.observe(frame);
   w.addEventListener('pagehide',()=>observer.disconnect(),{once:true});fit();
   w.reportDataSource=key=>{const equipment=db.rows.filter(r=>r.month===key&&!inactiveEquipment(r));return{total:equipment.length,internal:equipment.filter(r=>r.type==='內校').length,external:equipment.filter(r=>r.type==='外校'||r.type==='遊校').length}};
   w.reportEquipmentSource=(key,code)=>{const row=db.rows.find(r=>r.month===key&&r.id.trim().toLowerCase()===String(code).trim().toLowerCase());return row?structuredClone(row):null};
   w.reportRecordSource=key=>db.reports[key]?structuredClone(db.reports[key]):null;
   w.reportPersistRecord=(key,record)=>{if(db!==reportDatabase||window.Cloud&&!Cloud.canWrite('report'))return;db.reports[key]=structuredClone(record);persist()};
   w.reportMonthChanged=key=>{month=key;$('monthbox').innerHTML=''};
   w.document.getElementById('monthInput').disabled=false;
   w.appLoadMonth(month,{animate:false});
   if(window.Cloud&&!Cloud.canWrite('report')){w.document.querySelectorAll('input,textarea,select,button').forEach(el=>{if(!['monthInput','exportPdfBtn'].includes(el.id))el.disabled=true})}
   Promise.resolve(w.document.fonts.ready).then(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>{
    if(!frame.isConnected)return;
    try{w.fitSingleReport();fit();frame.classList.remove('report-initializing')}catch(error){failed(error)}
   }))).catch(failed);
  }catch(error){failed(error)}
 };
}
function ensureImportLinks(){
 const legacy=new Set(db.imports.filter(i=>!i.id));
 for(const entry of db.imports){entry.id??=uid();entry.rowKeys??=[];entry.vendors??={}}
 for(const row of db.rows){
  if(!row.sourceImport){const entry=db.imports.find(i=>legacy.has(i)&&i.months.includes(row.month));if(entry)row.sourceImport=entry.id}
  const entry=db.imports.find(i=>i.id===row.sourceImport);if(!entry)continue;
  if(!entry.rowKeys.includes(row.key))entry.rowKeys.push(row.key);
  if(row.type!=='內校'){entry.vendors[row.month]??=[];const vendor=row.vendor||'未指定廠商';if(!entry.vendors[row.month].includes(vendor))entry.vendors[row.month].push(vendor)}
 }
}
function deleteImport(id){
 const entry=db.imports.find(i=>i.id===id);if(!entry)return;
 showImportDeleteConfirmation(entry,1);
}
function showImportDeleteConfirmation(entry,stage){
 const message=stage===1?`你確定要刪除"${entry.file}"，所有相關資料將會消失`:'你真的確定要刪除???';
 modal('確認刪除',`<p class="import-delete-message">${esc(message)}</p><div class="modal-actions"><button type="button" onclick="closeModal()">取消</button><button type="button" class="import-delete-confirm" id="confirmImportDelete">${stage===1?'確定':'確定刪除'}</button></div>`,null,'',false);
 $('confirmImportDelete').onclick=()=>{if(stage===1)showImportDeleteConfirmation(entry,2);else{closeModal();removeImportData(entry.id)}};
 $('modal').querySelector('.modal-actions button').focus();
}
function removeImportData(id){
 const entry=db.imports.find(i=>i.id===id);if(!entry)return;
 const removed=new Set(entry.rowKeys||[]),affected=new Set(entry.months);
 // A later import may retain a device key; its current data belongs to that later file.
 for(const row of db.rows)if(row.sourceImport!==id)removed.delete(row.key);
 db.rows=db.rows.filter(r=>r.sourceImport!==id);
 for(const [key,state]of Object.entries(db.events))if(state.signature?.split(',').some(k=>removed.has(k)))delete db.events[key];
 db.manual=db.manual.filter(e=>e.sourceImport!==id);
 for(const m of affected){
  for(const vendor of entry.vendors?.[m]||[])if(!db.rows.some(r=>r.month===m&&r.type!=='內校'&&(r.vendor||'未指定廠商')===vendor))delete (db.quotes[m]||{})[vendor];
  if(!db.rows.some(r=>r.month===m))delete db.quotes[m];
  delete db.reports[m];localStorage.removeItem('calibration:'+m);
 }
 for(const name of ['calibrationV41.history','calibrationV41.drafts']){
  const key=window.Cloud?.isConnected()?Cloud.reportKey(name):name;
  const raw=localStorage.getItem(key);if(!raw)continue;
  try{const store=JSON.parse(raw);for(const m of affected)delete store[m];localStorage.setItem(key,JSON.stringify(store))}catch{localStorage.removeItem(key)}
 }
 // Remove the old migration snapshot, which could otherwise retain deleted equipment.
 localStorage.removeItem(KEY+'-before-real-sample-v1');
 db.imports=db.imports.filter(i=>i.id!==id);
 for(const m of affected)delete (db.settings.monthFilterMemory||{})[m];loadMonthlyFilters();save();toast('檔案及相關資料已刪除');
}
// Settings page: a section list on the left, the chosen section on the right.
// Users, equipment and import keep their own render functions; their output is moved into the panel.
const SETTINGS_PAGES=['users','equipment','import'];
let settingsSection='users',settingsColumnTab='內校';
function settingsSections(){
 return [
  ['users','使用者管理',canManageUsers()],
  ['equipment','設備管理',true],
  ['import','資料匯入管理',true]
 ].filter(([,,allowed])=>allowed);
}
function renderSettings(){
 const sections=settingsSections();
 if(!sections.some(([key])=>key===settingsSection))settingsSection=sections[0][0];
 ({users:renderUserManagement,equipment:renderEquipmentManagement,import:renderImport})[settingsSection]();
 const content=$('content'),nodes=[...content.childNodes];
 const current=sections.find(([key])=>key===settingsSection)[1];
 content.innerHTML=`<div class="settings-layout"><nav class="settings-nav" aria-label="設定項目">${sections.map(([key,label])=>`<button type="button" data-settings-section="${key}" ${key===settingsSection?'class="active" aria-current="page"':''}>${label}</button>`).join('')}</nav><div id="settingsPanel" class="settings-panel"><h2 class="settings-title">${current}</h2></div></div>`;
 $('settingsPanel').append(...nodes);
 content.querySelectorAll('[data-settings-section]').forEach(button=>{button.onclick=()=>{settingsSection=button.dataset.settingsSection;render()}});
}
// 清冊欄位: opened from the registry toolbar, left of 新增設備.
function openColumnSettings(){settingsColumnTab=tab==='內校'?'內校':'外校／遊校';modal('清冊欄位','<div id="columnSettingsBody"></div>',null,'',false);$('dialog').classList.add('settings-dialog');renderColumnSettings()}
function renderColumnSettings(){
 const type=settingsColumnTab,defaults=registryDefaultKeys(type);
 $('columnSettingsBody').innerHTML=`<section class="settings-section">
  <div class="tabs settings-tabs">${['內校','外校／遊校'].map(name=>`<button type="button" data-column-tab="${name}" class="${name===type?'active':''}">${name}</button>`).join('')}</div>
  <div class="settings-column-options">${registryColumns().map(([key,label])=>`<label><input type="checkbox" data-col="${key}" ${columnVisible(key,type)?'checked':''}>${esc(label)}</label>`).join('')}</div>
  <div class="settings-actions"><button type="button" id="settingsColumnsReset" class="registry-restore">恢復預設</button><button type="button" id="settingsColumnsSave" class="primary">儲存</button></div></section>`;
 const inputs=()=>[...document.querySelectorAll('[data-col]')];
 document.querySelectorAll('[data-column-tab]').forEach(button=>{button.onclick=()=>{settingsColumnTab=button.dataset.columnTab;renderColumnSettings()}});
 $('settingsColumnsReset').onclick=()=>{inputs().forEach(input=>input.checked=defaults.includes(input.dataset.col));toast('已恢復欄位預設，按儲存套用')};
 $('settingsColumnsSave').onclick=()=>{
  const checked=inputs().filter(input=>input.checked);
  if(!checked.length)return toast('請至少保留一個顯示欄位');
  db.settings.registryColumnsV3??={};db.settings.registryColumnsV3[type]=checked.map(input=>input.dataset.col);
  closeModal();save();toast(`${type}欄位已儲存`);
 };
}
// 尺寸設定: opened from the floor plan toolbar, right of the Excel export.
function renderCleanroomSizeSettings(){
 const options=[...cleanroomMachineTypes,...cleanroomOtherSwatches];
 const sizeOf=key=>{const stored=db.settings.cleanroomSizes?.[key];return validCleanroomSize(stored)?stored:{width:1,height:1}};
 modal('尺寸設定',`<section class="settings-section">
  <div class="settings-size-list">${options.map(([key,label,color])=>{const size=sizeOf(key);return `<div class="settings-size-row"><span class="settings-size-name"><span class="settings-swatch" style="background:${color}"></span>${label}</span><label>寬<input type="number" min="1" max="50" step="1" data-size-key="${key}" data-size-side="width" value="${size.width}" aria-label="${label} 寬"></label><span class="settings-size-times" aria-hidden="true">×</span><label>高<input type="number" min="1" max="50" step="1" data-size-key="${key}" data-size-side="height" value="${size.height}" aria-label="${label} 高"></label></div>`}).join('')}</div>
  <p id="settingsSizeError" class="settings-error" role="alert"></p>
  <div class="settings-actions"><button type="button" id="settingsSizesSave" class="primary">儲存</button></div></section>`,null,'',false);$('dialog').classList.add('settings-dialog');
 $('settingsSizesSave').onclick=()=>{
  const sizes={};
  for(const input of document.querySelectorAll('[data-size-key]'))(sizes[input.dataset.sizeKey]??={})[input.dataset.sizeSide]=input.valueAsNumber;
  const invalid=options.find(([key])=>!validCleanroomSize(sizes[key]));
  if(invalid){$('settingsSizeError').textContent=`${invalid[1]}：寬與高請輸入 1 到 50 的整數`;return}
  $('settingsSizeError').textContent='';
  db.settings.cleanroomSizes={...db.settings.cleanroomSizes,...sizes};
  closeModal();persist();toast('尺寸已儲存');
 };
}
function renderImport(){
 ensureImportLinks();persist();
 $('content').innerHTML=`<div class="import-workspace"><div class="upload"><div class="import-upload-icon" aria-hidden="true"><svg viewBox="0 0 64 64" width="62" height="62" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"><path d="M32 39V8M19 21 32 8l13 13M9 40v16h46V40"/></svg></div><button class="primary" onclick="document.getElementById('excelFile').click()">選擇 Excel 檔案</button><input id="excelFile" type="file" accept=".xlsx" hidden onchange="const file=this.files[0];this.value='';withButtonBusy(()=>importExcel(file),this.previousElementSibling)"/></div><h2>匯入紀錄</h2><div class="tablewrap"><table><thead><tr><th>來源檔案</th><th>月份</th><th>設備數</th><th>匯入時間</th><th></th></tr></thead><tbody>${db.imports.map(i=>`<tr><td>${esc(i.file)}</td><td>${i.months.map(esc).join('、')}</td><td>${i.count}</td><td>${esc(i.at)}</td><td><button class="registry-delete" aria-label="刪除 ${esc(i.file)}" title="刪除" onclick="deleteImport('${i.id}')"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7M14 10v7"/></svg></button></td></tr>`).join('')||'<tr><td colspan="5" class="muted">尚無匯入紀錄</td></tr>'}</tbody></table></div></div>`;
}
function parseDate(v){v=String(v||'').trim();if(/^\d+(\.\d+)?$/.test(v)&&+v>10000)return new Date(Date.UTC(1899,11,30)+Math.floor(+v)*86400000).toISOString().slice(0,10);let m=v.match(/^(\d{4})[-/.年](\d{1,2})[-/.月](\d{1,2})/);if(!m)return '';let d=m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0');return new Date(d+'T12:00:00').getDate()===+m[3]?d:''}
function confirmIncompleteImport(issues,needsMonth){
 return new Promise(resolve=>{
  let settled=false;const dialog=$('dialog');
  const finish=value=>{if(settled)return;settled=true;dialog.removeEventListener('close',cancel);resolve(value)};
  const cancel=()=>finish(null);
  modal('匯入資料不完整',`<p>以下資料不完整，是否仍要匯入？</p><ul class="import-issues">${issues.map(issue=>`<li>${esc(issue)}</li>`).join('')}</ul>${needsMonth?`<label class="field">缺少有效日期的設備歸入月份<input id="incompleteImportMonth" type="month" value="${/^\d{4}-\d{2}$/.test(month)?month:today().slice(0,7)}"></label>`:''}`,()=>{
   const target=needsMonth?$('incompleteImportMonth').value:month;if(needsMonth&&!/^\d{4}-\d{2}$/.test(target))return toast('請選擇歸入月份');
   finish(target);closeModal();
  },'仍要匯入');
  dialog.addEventListener('close',cancel,{once:true});
 });
}
function addEquipmentExcel(file){if(!file)return;closeModal();return importExcel(file,{append:true})}
function confirmAdditionalMonths(otherMonths){
 return new Promise(resolve=>{
  let settled=false;const dialog=$('dialog');
  const finish=value=>{if(settled)return;settled=true;dialog.removeEventListener('close',cancel);resolve(value)};
  const cancel=()=>finish(false);
  modal('確認新增設備',`<p>目前清冊月份：${esc(month||'尚未指定')}</p><p>Excel 包含不同年月的設備：${otherMonths.map(esc).join('、')}。是否一併新增至對應月份？</p>`,()=>{finish(true);closeModal()},'確認新增');
  dialog.addEventListener('close',cancel,{once:true});
 });
}
async function appendEquipmentImport(file,model,incoming,monthConfirmed=false){
 const otherMonths=[...new Set(incoming.map(r=>r.month))].filter(m=>m!==month);
 if(!monthConfirmed&&otherMonths.length&&!await confirmAdditionalMonths(otherMonths))return;
 const existing=new Set(db.rows.filter(r=>r.id).map(r=>r.month+'|'+r.id));
 const additions=incoming.filter(r=>!r.id||!existing.has(r.month+'|'+r.id)),skipped=incoming.length-additions.length;
 if(!additions.length)return toast('沒有可新增的設備；同月份已有相同設備編號');
 ensureImportLinks();const importId=uid();
 for(const r of additions)r.sourceImport=importId;
 db.rows.push(...additions);
 db.settings.importColumns=[...new Set([...(db.settings.importColumns||[]),...(model.sourceHeaders||model.headers||[])])];
 db.imports.unshift({id:importId,file:file.name,months:[...new Set(additions.map(r=>r.month))],count:additions.length,at:new Date().toLocaleString('zh-TW'),mode:'append'});
 ensureImportLinks();if(monthConfirmed)month=additions[0].month;save();toast(`已新增 ${additions.length} 台設備${skipped?'，略過 '+skipped+' 台同月份重複設備':''}`);
}
function confirmImportTargetMonth(file,incoming,append=false){
 const counts=new Map();for(const row of incoming)if(row.due){const key=row.due.slice(0,7);counts.set(key,(counts.get(key)||0)+1)}
 const effective=[...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));
 const initial=effective[0]?.[0]||month||today().slice(0,7);
 return new Promise(resolve=>{
  let settled=false;const dialog=$('dialog');
  const finish=value=>{if(settled)return;settled=true;dialog.removeEventListener('close',cancel);resolve(value)};
  const cancel=()=>{if(!dialog.open)finish(null)};
  modal(append?'確認新增年月':'確認匯入年月',`<p>${esc(file.name)} · ${incoming.length} 筆設備</p><p class="muted">清冊有效年月：${effective.length?effective.map(([key,count])=>esc(key)+'（'+count+' 筆）').join('、'):'未提供有效年月'}</p><label class="field">${append?'新增至年月':'匯入至年月'}<input id="importTargetMonth" type="month" required value="${initial}" oninput="updateImportTargetHint(${append})"></label><p id="importTargetHint" class="import-target-hint" role="status"></p>`,()=>{
   const target=$('importTargetMonth').value;
   if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(target))return toast('請選擇要匯入的年月');
   finish(target);closeModal();
  },append?'確認新增':'確認匯入');
  dialog.addEventListener('close',cancel);updateImportTargetHint(append);
 });
}
function updateImportTargetHint(append){
 const target=$('importTargetMonth')?.value,count=db.rows.filter(r=>r.month===target).length;
 $('importTargetHint').textContent=!target?'請選擇歸入年月':count?`${target} 已有 ${count} 筆設備`:'';
}

async function importExcel(file,options={}){if(!file)return;try{let model=await Organizer.parse(await file.arrayBuffer(),{allowIncomplete:true}),incoming=[],seen=new Set(),issues=(model.warnings||[]).filter(w=>w.startsWith('缺少欄位'));for(let raw of model.all){let x=Object.fromEntries(Object.entries(raw).map(([k,v])=>[k,v.value]));let due=parseDate(x['有效日期']),id=String(x['量測/監控設備編號']||'').trim(),type=String(x['校驗方式']||'').trim();const missing=[];if(!due)missing.push('有效日期空白或格式錯誤');if(!id)missing.push('設備編號空白');if(!['內校','外校','遊校'].includes(type))missing.push('校驗方式空白或無法分類');if(!String(x['名稱']||'').trim())missing.push('設備名稱空白');if(missing.length)issues.push((id||'第 '+(incoming.length+1)+' 筆')+'：'+missing.join('、'));let m=due.slice(0,7),k=m+'|'+id;if(id&&seen.has(k))throw Error((m||'未指定月份')+' 設備編號重複：'+id);if(id)seen.add(k);incoming.push({key:uid(),month:m,id,name:x['名稱']||'',asset:x['資產編號']||'',unit:x['保管單位']||'',owner:x['保管人']||'',vendor:x['實驗室/廠商']||x['實驗室／廠商']||x['實驗室']||'',type,due,instrumentStatus:String(x['儀器狀態']??'').trim(),p:[],date:'',completed:'',mode:'收件',extra:x})}if(issues.length&&await confirmIncompleteImport(issues,false)===null)return;const targetMonth=await confirmImportTargetMonth(file,incoming,!!options.append);if(targetMonth===null)return;for(const row of incoming)row.month=targetMonth;const finalIds=new Set();for(const r of incoming)if(r.id){const idKey=r.month+'|'+r.id;if(finalIds.has(idKey))throw Error(r.month+' 設備編號重複：'+r.id);finalIds.add(idKey)}return await appendEquipmentImport(file,model,incoming,true)}catch(e){toast(e.message)}}
function download(data,name,type='application/json'){let url=URL.createObjectURL(data instanceof Blob?data:new Blob([data],{type})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)}
async function exportExcel(){
 try{
  const columns=registryColumns().map(([key,label])=>({key,label}));
  const exportType=tab==='內校'?'內校':'外校';
  const sheets=[tab].map(type=>{
   const list=rows().filter(r=>type==='內校'?r.type==='內校':r.type!=='內校').sort((a,b)=>Number(inactiveEquipment(a))-Number(inactiveEquipment(b))||String(equipmentValue(a,sortKey)||'').localeCompare(String(equipmentValue(b,sortKey)||''),'zh-Hant')*sortDir);
   return{name:type==='內校'?'內校':'外校及遊校',visibleKeys:columns.filter(c=>columnVisible(c.key,type)).map(c=>c.key),filters:Object.entries(registryFilters[type]||{}).map(([key,values])=>({key,values})),rows:list.map(r=>({values:columns.map(c=>equipmentValue(r,c.key)),inactive:inactiveEquipment(r),hidden:!equipmentMatchesQuery(r)||!registryMatches(r,null,type)}))};
  });
  const workbook=await RegistryWorkbook.build({columns,sheets,month});
  download(workbook,'量測監控設備清冊_'+month.slice(2).replace('-','')+'_'+exportType+'.xlsx');
  toast('已匯出'+exportType+'清冊，保留目前篩選狀態');
 }catch(error){toast('匯出失敗：'+error.message)}
}
async function hash(s){let h=2166136261;for(let i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)}return (h>>>0).toString(16)}
function resetDemo(){if(confirm('清除目前 DEMO 資料並恢復示範資料？')){db=seed();save();toast('已恢復示範資料')}}
new ResizeObserver(()=>updateSidebarIndicator()).observe($('nav'));
persist();render();setInterval(()=>{if(!$('dialog').open){if(page==='calendar')renderCalendar();else if(page==='dashboard')renderDashboard()}},60000);
// Once the app has started, fetch the 月報 page and the floor plan drawings in the background, so opening them shows them at once.
const cleanroomImageCache=[];
addEventListener('load',()=>setTimeout(()=>{if(!$('reportframe')){const warm=document.createElement('iframe');warm.hidden=true;warm.tabIndex=-1;warm.setAttribute('aria-hidden','true');warm.src=REPORT_SRC;warm.onload=()=>warm.remove();document.body.append(warm)}if(typeof cleanroomFloorData==='undefined')return;for(const {src} of cleanroomFloorData){const img=new Image();img.src=src;img.decode?.().catch(()=>{});cleanroomImageCache.push(img)}},300));
