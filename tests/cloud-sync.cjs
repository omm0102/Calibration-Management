const {chromium}=require(process.env.PLAYWRIGHT_MODULE||'playwright');const assert=require('assert');
(async()=>{const browser=await chromium.launch({executablePath:'/usr/bin/chromium',args:['--no-sandbox']});let server=null,rev=0,saves=0,offline=false,memberRole='admin';const errors=[];
async function route(route){const request=route.request(),path=new URL(request.url()).pathname,body=request.postDataJSON();const respond=(body,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(body)});if(path==='/auth/v1/token'){if(body.password==='bad')return respond({message:'Invalid login credentials'},400);return respond({access_token:'test-access-token',refresh_token:'test-refresh-token',expires_in:3600,user:{id:'test-user-id',email:'admin@example.test'}})}if(path==='/auth/v1/logout')return respond({});assert(request.headers().authorization==='Bearer test-access-token');if(path.endsWith('calibration_load'))return respond([{workspace_id:'workspace',member_role:memberRole,data:server,revision:rev}]);if(path.endsWith('calibration_save')){if(offline)return route.abort('failed');assert.equal(body.p_data.settings.monthFilterMemory,undefined);if(memberRole==='viewer')return respond({message:'WRITE_ACCESS_DENIED'},403);if(body.p_expected_revision!==rev)return respond({message:'REVISION_CONFLICT',code:'40001'},400);saves++;server=structuredClone(body.p_data);rev++;return respond(rev)}throw Error('Unexpected path '+path)}
const context=await browser.newContext({viewport:{width:1440,height:900},timezoneId:'Asia/Taipei'});await context.route('https://rftimvbmgydomkbnfalt.supabase.co/**',route);await context.addInitScript(()=>{if(!localStorage.getItem('fixture')){localStorage.setItem('fixture','yes');localStorage.setItem('aming-calibration-demo-v1',JSON.stringify({version:1,rows:[{key:'original-device',id:'TEST-001',name:'Original equipment',asset:'1',type:'內校',month:'2026-10',due:'2026-10-31',p:[true,false,false],date:'2026-10-30',unit:'A',owner:'Owner'}],manual:[],events:{},quotes:{},reports:{},imports:[],settings:{sampleDatasetVersion:'real-20261022'}}));localStorage.setItem('calibrationV41.drafts',JSON.stringify({'2026-10':{summaryNotes:'original report note',overdue:[],ng:[],changes:[]}}))}});
const p=await context.newPage();p.on('pageerror',e=>errors.push(e.message));await p.goto((process.env.APP_TEST_URL||'http://127.0.0.1:8008'));await p.waitForSelector('#cloudLoginForm');assert.equal(saves,0);assert(await p.locator('main').evaluate(n=>n.inert));await p.locator('#cloudEmail').fill('admin@example.test');await p.locator('#cloudPassword').fill('bad');await p.locator('#cloudLoginForm button').click();await p.waitForFunction(()=>document.getElementById('cloudLoginError').textContent.includes('不正確'));await p.locator('#cloudPassword').fill('correct');await p.locator('#cloudLoginForm button').click();await p.waitForSelector('#cloudMigrationConfirm');assert.equal(saves,0);await p.getByRole('button',{name:'移轉這個瀏覽器的資料',exact:true}).click();assert.equal(saves,0);await p.locator('#cloudMigrationConfirm').check();await p.getByRole('button',{name:'移轉這個瀏覽器的資料',exact:true}).click();await p.waitForFunction(()=>document.getElementById('cloudGate').hidden);assert.equal(rev,1);assert.equal(server.rows[0].key,'original-device');assert.equal(server.reports['2026-10'].summaryNotes,'original report note');const original=await p.evaluate(()=>localStorage.getItem(KEY));await p.evaluate(async()=>{db.monthlyExternalCosts={'2026-10':12345};persist();await Cloud.flush()});assert.equal(server.monthlyExternalCosts['2026-10'],12345);assert.equal(await p.evaluate(()=>localStorage.getItem(KEY)),original);assert.equal(await p.evaluate(()=>Object.keys(reportStorage()).some(k=>/session|token|cloud-cache/.test(k))),false);
const beforePrefs=saves;await p.evaluate(async()=>{monthlyFilterMemory().internalSearch='personal';persist();await Cloud.flush()});assert.equal(saves,beforePrefs);
offline=true;await p.evaluate(async()=>{db.monthlyExternalCosts['2026-10']=15000;persist();await Cloud.flush()});assert.equal(server.monthlyExternalCosts['2026-10'],12345);assert((await p.locator('#cloudStatus').innerText()).includes('無法連線'));offline=false;await p.locator('#cloudAccountToggle').click();await p.locator('#cloudRetry').click();await p.waitForFunction(()=>document.getElementById('cloudStatus').textContent==='');assert.equal(server.monthlyExternalCosts['2026-10'],15000);
server.monthlyExternalCosts['2026-10']=20000;rev++;await p.evaluate(async()=>{db.monthlyExternalCosts['2026-10']=30000;persist();await Cloud.flush()});assert.equal(server.monthlyExternalCosts['2026-10'],20000);assert((await p.locator('#cloudStatus').innerText()).includes('其他人'));const downloadEvent=p.waitForEvent('download');await p.evaluate(()=>Cloud.exportPending());const download=await downloadEvent;const fs=require('fs');const backup=JSON.parse(fs.readFileSync(await download.path(),'utf8'));assert.equal(backup.payload.db.monthlyExternalCosts['2026-10'],30000);assert.equal(JSON.stringify(backup).includes('test-access-token'),false);await p.reload();await p.waitForFunction(()=>document.getElementById('cloudGate').textContent.includes('有尚未同步的修改'));await p.getByRole('button',{name:'保留備份後，載入雲端'}).click();await p.getByRole('button',{name:'確認載入最新資料'}).click();await p.waitForFunction(()=>document.getElementById('cloudGate').hidden);assert.equal(await p.evaluate(()=>db.monthlyExternalCosts['2026-10']),20000);
// Remote report takes precedence over old local drafts in the embedded editor.
const openReport=async()=>{
 await p.evaluate(()=>{month='2026-10';go('report')});
 await p.waitForSelector('#reportframe:not(.report-initializing)');
 return p.frameLocator('#reportframe');
};
let frame=await openReport();
const title=()=>frame.locator('#summaryTitleInput');
const previewTitle=()=>frame.locator('.classic-summary h2');
assert((await frame.locator('#summaryInput').inputValue()).includes('original report note'));
assert.equal(await title().inputValue(),'其他項目');
const customTitle='改善 & <對策>';
await title().fill(customTitle);
assert.equal(await previewTitle().innerText(),customTitle);
await p.evaluate(()=>Cloud.flush());
assert.equal(server.reports['2026-10'].summaryTitle,customTitle);
await p.reload();
await p.waitForFunction(()=>document.getElementById('cloudGate').hidden);
frame=await openReport();
assert.equal(await title().inputValue(),customTitle);
assert.equal(await previewTitle().innerText(),customTitle);
const pdfDownload=p.waitForEvent('download');
await frame.locator('#exportPdfBtn').click();
const pdf=await pdfDownload;
assert.equal(fs.readFileSync(await pdf.path()).subarray(0,5).toString(),'%PDF-');
await frame.locator('#monthInput').fill('2026-11');
assert.equal(await title().inputValue(),'其他項目');
await frame.locator('#monthInput').fill('2026-10');
assert.equal(await title().inputValue(),customTitle);
await title().fill('');
assert.equal(await previewTitle().innerText(),'其他項目');
assert.deepEqual(errors,[]);
// Restoring a cloud backup requires confirmation and retains the login session.
await p.evaluate(async()=>{const candidate=structuredClone(db);candidate.monthlyExternalCosts['2026-10']=54321;const payload={db:candidate,reportStorage:{}},checksum=await hash(JSON.stringify(payload));await Cloud.restoreBackup(new File([JSON.stringify({format:'aming-calibration',version:1,checksum,payload})],'backup.json',{type:'application/json'}))});
await p.getByRole('button',{name:'確認還原',exact:true}).click();await p.waitForFunction(()=>document.getElementById('cloudStatus').textContent==='');assert.equal(server.monthlyExternalCosts['2026-10'],54321);assert(await p.evaluate(()=>!!sessionStorage.getItem('calibration-cloud-session-v1')));
memberRole='viewer';rev++;await p.evaluate(()=>Cloud.reload());assert.equal(await p.evaluate(()=>Cloud.canWrite()),false);const viewerSaves=saves;await p.evaluate(async()=>{db.monthlyExternalCosts['2026-10']=99999;persist();await Cloud.flush()});assert.equal(saves,viewerSaves);assert.equal(server.monthlyExternalCosts['2026-10'],54321);
frame=await openReport();
assert(await title().isDisabled());
console.log('PASS editable monthly report title, PDF download, login, no automatic demo upload, explicit migration, original data retained, report migration, preferences excluded, autosave, offline retry, conflict recovery, confirmed cloud restore, viewer write protection and backup without credentials');await browser.close()})();
