/* Cleanroom floor-plan export: an XLSX of picture sheets, the whole floor and (for grounding) one chosen area.
   Uses the floor-plan state and helpers from app.js and JSZip from excel-lib.js. */
(function(){
'use strict';
const SVG_NS='http://www.w3.org/2000/svg';
const RENDER_LONG_SIDE=7200;          // picture pixels on its longest side: high enough that machine codes stay sharp when zoomed in
const RENDER_BASE=2400;               // title, legend and margins are laid out for this width, then scaled up
const DISPLAY_SCALE=.5*RENDER_BASE/RENDER_LONG_SIDE; // shown in Excel at the same size as before (1200px on the long side)
const AREA_LINE_PX=3,CHOSEN_AREA_LINE_PX=4.5; // red area outlines, in pixels as shown in Excel
const EMU_PER_PIXEL=9525,ROW_PIXELS=20,COL_PIXELS=64,AREA_PICTURE_ROWS=35;
const xml=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[c]));
const cssVar=value=>{const match=/^var\((--[\w-]+)\)$/.exec(String(value).trim());return match?getComputedStyle(document.documentElement).getPropertyValue(match[1]).trim():value};
const token=name=>getComputedStyle(document.documentElement).getPropertyValue(name).trim();

// Areas of one type on a floor, merged per ID and sorted by ID in natural order (B01, B02 … B10).
function floorAreas(plan,type){return cleanroomAreaShapes((db.settings.cleanroomAreas??[]).filter(area=>area.floor===plan.title&&area.type===type))
 .sort((a,b)=>a.id.localeCompare(b.id,'zh-Hant',{numeric:true}))}
function areaTypeLabel(type){return cleanroomAreaTypes.find(([key])=>key===type)?.[1]??type}

// The plan as a self-contained SVG (background embedded, colours and fonts written inline), for one viewBox.
async function planSvg(plan,areas,chosen,viewBox,kinds,within=null,shownLongSide=RENDER_BASE/2){
 const scaleX=plan.span[0]/plan.width,scaleY=plan.span[1]/plan.height;
 const items=floorItems(plan,kinds,within);
 const background=await fetch(plan.src).then(r=>r.blob()).then(blob=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=reject;reader.readAsDataURL(blob)}));
 // Lay the markers out in a hidden copy of the page's own SVG, so labels get the same size and fitting as on screen.
 const host=document.createElementNS(SVG_NS,'svg');
 host.setAttribute('viewBox',viewBox);host.setAttribute('width','2000');host.setAttribute('height','2000');
 Object.assign(host.style,{position:'fixed',left:'-10000px',top:'0',visibility:'hidden'});
 host.innerHTML=`<g transform="translate(${plan.origin.join(' ')}) scale(${scaleX} ${scaleY})">${cleanroomMarkers(items,false,scaleX,scaleY,false,()=>true)}</g>`;
 document.body.append(host);
 try{
  // Machine codes are semi-bold in the export so thin strokes survive printing; set before fitting so widths are measured bold.
  for(const text of host.querySelectorAll('.cleanroom-marker text'))text.style.fontWeight='600';
  fitCleanroomLabels(host);
  for(const marker of host.querySelectorAll('.cleanroom-marker')){
   const rect=marker.querySelector('rect'),text=marker.querySelector('text');
   rect.setAttribute('fill',getComputedStyle(rect).fill);
   text.setAttribute('fill','#ffffff');text.setAttribute('text-anchor','middle');text.setAttribute('dominant-baseline','central');
   text.setAttribute('font-family',token('--font-ui'));
   marker.querySelector('title')?.remove();marker.removeAttribute('class');marker.removeAttribute('style');
   text.removeAttribute('data-fit-width');text.removeAttribute('data-fitted');
  }
  const markers=host.firstElementChild.outerHTML;
  const areaColor=token('--color-cleanroom-area'),areaText=token('--color-cleanroom-area-text'),areaOutline=token('--color-cleanroom-area-outline'),OUTLINE_RATIO=(Number(token('--cleanroom-area-outline-px'))||2.5)/6; // dark edge each side, in proportion to the 6px red line on screen
  // Area IDs are sized in grid cells like on screen, but never taller than 6% of the picture, so a zoomed-in area stays readable.
  const maxLabel=Number(viewBox.split(' ')[3])*.06/plan.gridStep;
  // Outlines are drawn in plan units sized from how big the picture appears in Excel, so they keep a set on-sheet thickness at any render resolution.
  const [,,boxWidth,boxHeight]=viewBox.split(' ').map(Number),perShownPixel=Math.max(boxWidth,boxHeight)/shownLongSide/plan.gridStep;
  // Layers: tint, every dark edge, every red line, then the IDs. Edges go under all the red lines,
  // so where two areas share a border it reads as one line.
  const layers=areas.map(area=>{
   const picked=area.path===chosen.path,faded=chosen.path&&!picked,{label}=area,fontSize=Math.min(5,maxLabel,label.height*.6,label.width/(Math.max(1,[...area.id].length)*.75+.4));
   const line=(picked?CHOSEN_AREA_LINE_PX:AREA_LINE_PX)*perShownPixel,fade=faded?' stroke-opacity=".4"':'';
   // Group opacity tints the union once, so overlapping boxes don't look darker.
   return {
    fill:picked?`<g opacity=".08">${area.members.map(box=>`<rect x="${box.x}" y="${box.y}" width="${box.width}" height="${box.height}" fill="${areaColor}"/>`).join('')}</g>`:'',
    edge:`<path d="${area.path}" fill="none" stroke="${areaOutline}" stroke-width="${line*(1+2*OUTLINE_RATIO)}"${fade} stroke-linecap="square"/>`,
    line:`<path d="${area.path}" fill="none" stroke="${areaColor}" stroke-width="${line}"${fade} stroke-linecap="square"/>`,
    text:`<text x="${label.x+label.width-.5}" y="${label.y+label.height-.45}" font-size="${fontSize}" font-weight="600" text-anchor="end" fill="${areaText}" stroke="${areaOutline}" stroke-width="${fontSize*.08}" stroke-linejoin="round" paint-order="stroke" opacity="${faded?.4:1}" font-family="${xml(token('--font-ui'))}">${xml(area.id)}</text>`
   };
  });
  const areaMarkup=['fill','edge','line','text'].map(key=>layers.map(layer=>layer[key]).join('')).join('');
  // Dust points go with the dust-monitoring areas: a red cell with its ID to the right.
  const points=chosen.type==='dust'?(db.settings.cleanroomPoints??[]).filter(point=>point.floor===plan.title):[];
  const pointMarkup=points.map(({x,y,id})=>`<rect x="${x}" y="${y}" width="1" height="1" fill="${areaColor}" stroke="${areaOutline}" stroke-width="${AREA_LINE_PX*OUTLINE_RATIO*2*perShownPixel}" paint-order="stroke"/>
    <text x="${x+1.3}" y="${y+.5}" font-size="${Math.min(2.4,maxLabel)}" font-weight="600" dominant-baseline="central" fill="${areaColor}" stroke="#ffffff" stroke-width=".12" paint-order="stroke" font-family="${xml(token('--font-ui'))}">${xml(id)}</text>`).join('');
  return `<svg xmlns="${SVG_NS}" viewBox="${viewBox}"><rect x="-100000" y="-100000" width="200000" height="200000" fill="#ffffff"/>
   <image href="${background}" width="${plan.imageWidth}" height="${plan.imageHeight}"/>${markers}
   <g transform="translate(${plan.gridOrigin.join(' ')}) scale(${plan.gridStep})">${areaMarkup}${pointMarkup}</g></svg>`;
 }finally{host.remove()}
}

// Draws the SVG onto a canvas with a title above and the colour legend below, and returns PNG bytes and size.
async function renderPicture(svg,viewBox,title,legend){
 const [,,width,height]=viewBox.split(' ').map(Number),scale=RENDER_LONG_SIDE/Math.max(width,height);
 const planWidth=Math.round(width*scale),planHeight=Math.round(height*scale);
 const image=new Image();
 image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(svg);
 await image.decode();
 const k=RENDER_LONG_SIDE/RENDER_BASE,font=token('--font-ui'),pad=40*k,titleHeight=100*k,legendHeight=legend.length?90*k:0;
 const canvas=document.createElement('canvas');
 canvas.width=Math.round(planWidth+pad*2);canvas.height=Math.round(titleHeight+planHeight+legendHeight+pad);
 const ctx=canvas.getContext('2d');
 ctx.fillStyle='#ffffff';ctx.fillRect(0,0,canvas.width,canvas.height);
 ctx.fillStyle=token('--color-text');ctx.font=`600 ${48*k}px ${font}`;ctx.textBaseline='middle';ctx.fillText(title,pad,titleHeight/2+10*k);
 ctx.drawImage(image,pad,titleHeight,planWidth,planHeight);
 ctx.strokeStyle=token('--color-border');ctx.lineWidth=2*k;ctx.strokeRect(pad,titleHeight,planWidth,planHeight);
 let x=pad;const y=titleHeight+planHeight+legendHeight/2+10*k;ctx.font=`${32*k}px ${font}`;
 for(const [label,color] of legend){ctx.fillStyle=color;ctx.fillRect(x,y-16*k,32*k,32*k);ctx.fillStyle=token('--color-text');ctx.fillText(label,x+44*k,y);x+=44*k+ctx.measureText(label).width+48*k}
 const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
 return {bytes:new Uint8Array(await blob.arrayBuffer()),width:canvas.width,height:canvas.height};
}

// Items on the floor of the chosen kinds; with an area, only those whose centre lies inside it.
function floorItems(plan,kinds,within=null){
 const scaleX=plan.span[0]/plan.width,scaleY=plan.span[1]/plan.height;
 return cleanroomItems().filter(item=>item.floor===plan.title&&!legacyCleanroomStructureTypes.has(item.type)&&kinds.has(item.type)&&(!within||inArea(item)));
 function inArea(item){
  const cx=(plan.origin[0]+(item.x+(item.width??legacyCleanroomItemSize)/2)*scaleX-plan.gridOrigin[0])/plan.gridStep;
  const cy=(plan.origin[1]+(item.y+(item.height??legacyCleanroomItemSize)/2)*scaleY-plan.gridOrigin[1])/plan.gridStep;
  return within.members.some(box=>cx>=box.x&&cx<=box.x+box.width&&cy>=box.y&&cy<=box.y+box.height);
 }
}

function legendFor(plan,kinds,within=null){
 const present=new Set(floorItems(plan,kinds,within).map(cleanroomSwatch).filter(Boolean));
 return [...cleanroomMachineTypes,...cleanroomOtherSwatches].filter(swatch=>present.has(swatch)).map(([,label,color])=>[label,cssVar(color)]);
}

function sheetName(name){return name.replace(/[\[\]:*?\/\\]/g,'_').slice(0,31)}

async function buildWorkbook(sheets){
 const zip=new JSZip();
 const NS='http://schemas.openxmlformats.org/spreadsheetml/2006/main',REL='http://schemas.openxmlformats.org/officeDocument/2006/relationships',PKG='http://schemas.openxmlformats.org/package/2006/relationships';
 const T='application/vnd.openxmlformats-officedocument';
 zip.file('[Content_Types].xml',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/><Override PartName="/docProps/app.xml" ContentType="${T}.extended-properties+xml"/><Override PartName="/xl/workbook.xml" ContentType="${T}.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="${T}.spreadsheetml.styles+xml"/>${sheets.map((_,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="${T}.spreadsheetml.worksheet+xml"/><Override PartName="/xl/drawings/drawing${i+1}.xml" ContentType="${T}.drawing+xml"/>`).join('')}</Types>`);
 zip.file('_rels/.rels',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${PKG}"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/><Relationship Id="rId3" Type="${REL}/extended-properties" Target="docProps/app.xml"/></Relationships>`);
 zip.file('docProps/core.xml',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dcterms:created xsi:type="dcterms:W3CDTF">${new Date().toISOString().replace(/\.\d+Z$/,'Z')}</dcterms:created></cp:coreProperties>`);
 zip.file('docProps/app.xml',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties"><Application>Microsoft Excel</Application></Properties>`);
 zip.file('xl/workbook.xml',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="${NS}" xmlns:r="${REL}"><workbookPr/><bookViews><workbookView activeTab="0"/></bookViews><sheets>${sheets.map((sheet,i)=>`<sheet name="${xml(sheetName(sheet.name))}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets></workbook>`);
 zip.file('xl/_rels/workbook.xml.rels',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${PKG}">${sheets.map((_,i)=>`<Relationship Id="rId${i+1}" Type="${REL}/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length+1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`);
 zip.file('xl/styles.xml',`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="${NS}"><fonts count="1"><font><sz val="11"/><name val="Calibri"/><family val="2"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`);
 sheets.forEach((sheet,i)=>{
  // Pictures show at the old half-of-2400 size, or scaled to a given number of default rows (20px each).
  // Printing: A4, orientation by the picture's shape, scaled to fit one page (it is wider than A4 otherwise).
  const shown=sheet.rows?sheet.rows*ROW_PIXELS/sheet.picture.height:DISPLAY_SCALE;
  // Anchored the way Excel anchors a pasted picture (two cells, moves with the first): with Calibri 11 as the
  // workbook font a column is exactly 64px and a row 20px, so the bottom-right cell can be worked out in pixels.
  const px={w:Math.round(sheet.picture.width*shown),h:Math.round(sheet.picture.height*shown)};
  const n=i+1,cx=px.w*EMU_PER_PIXEL,cy=px.h*EMU_PER_PIXEL;
  zip.file(`xl/worksheets/sheet${n}.xml`,`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="${NS}" xmlns:r="${REL}"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="A1"/><sheetViews><sheetView workbookViewId="0" showGridLines="0"${i===0?' tabSelected="1"':''}/></sheetViews><sheetFormatPr defaultRowHeight="15"/><cols><col min="1" max="${Math.floor(px.w/COL_PIXELS)+2}" width="9.140625" customWidth="1"/></cols><sheetData/><printOptions horizontalCentered="1"/><pageMargins left="0.4" right="0.4" top="0.4" bottom="0.4" header="0.2" footer="0.2"/><pageSetup paperSize="9" orientation="${cx>=cy?'landscape':'portrait'}" fitToWidth="1" fitToHeight="1"/><drawing r:id="rId1"/></worksheet>`);
  zip.file(`xl/worksheets/_rels/sheet${n}.xml.rels`,`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${PKG}"><Relationship Id="rId1" Type="${REL}/drawing" Target="../drawings/drawing${n}.xml"/></Relationships>`);
  zip.file(`xl/drawings/drawing${n}.xml`,`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><xdr:wsDr xmlns:xdr="http://schemas.openxmlformats.org/drawingml/2006/spreadsheetDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="${REL}"><xdr:twoCellAnchor editAs="oneCell"><xdr:from><xdr:col>0</xdr:col><xdr:colOff>0</xdr:colOff><xdr:row>0</xdr:row><xdr:rowOff>0</xdr:rowOff></xdr:from><xdr:to><xdr:col>${Math.floor(px.w/COL_PIXELS)}</xdr:col><xdr:colOff>${(px.w%COL_PIXELS)*EMU_PER_PIXEL}</xdr:colOff><xdr:row>${Math.floor(px.h/ROW_PIXELS)}</xdr:row><xdr:rowOff>${(px.h%ROW_PIXELS)*EMU_PER_PIXEL}</xdr:rowOff></xdr:to><xdr:pic><xdr:nvPicPr><xdr:cNvPr id="2" name="圖片 1"/><xdr:cNvPicPr><a:picLocks noChangeAspect="1"/></xdr:cNvPicPr></xdr:nvPicPr><xdr:blipFill><a:blip r:embed="rId1"/><a:stretch><a:fillRect/></a:stretch></xdr:blipFill><xdr:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></xdr:spPr></xdr:pic><xdr:clientData/></xdr:twoCellAnchor></xdr:wsDr>`);
  zip.file(`xl/drawings/_rels/drawing${n}.xml.rels`,`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="${PKG}"><Relationship Id="rId1" Type="${REL}/image" Target="../media/image${n}.png"/></Relationships>`);
  zip.file(`xl/media/image${n}.png`,sheet.picture.bytes);
 });
 return zip.generateAsync({type:'blob',compression:'DEFLATE',mimeType:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}

async function exportCleanroomArea(plan,area,kinds){
 const areas=floorAreas(plan,area.type),legend=legendFor(plan,kinds),areaLegend=legendFor(plan,kinds,area);
 const floorBox=cleanroomViewBox(plan,{x:0,y:0,zoom:1});
 const step=plan.gridStep,pad=1;
 const areaBox=[plan.gridOrigin[0]+(area.x-pad)*step,plan.gridOrigin[1]+(area.y-pad)*step,(area.width+pad*2)*step,(area.height+pad*2)*step].join(' ');
 const floorPicture=await renderPicture(await planSvg(plan,areas,area,floorBox,kinds),floorBox,`精科廠-${plan.title} 平面圖`,legend);
 // The area picture is shrunk to AREA_PICTURE_ROWS rows in Excel (title and legend included), so its plan appears this long on its long side.
 const [,,areaWidth,areaHeight]=areaBox.split(' ').map(Number),k=RENDER_LONG_SIDE/RENDER_BASE,planHeight=areaHeight*RENDER_LONG_SIDE/Math.max(areaWidth,areaHeight);
 const areaShown=AREA_PICTURE_ROWS*ROW_PIXELS*planHeight/(planHeight+140*k+(areaLegend.length?90*k:0))*Math.max(areaWidth,areaHeight)/areaHeight;
 const areaPicture=await renderPicture(await planSvg(plan,[area],area,areaBox,kinds,area,areaShown),areaBox,`精科廠-${plan.title} ${area.id}`,areaLegend);
 const blob=await buildWorkbook([
  {name:`${plan.title} 平面圖`,picture:floorPicture},
  {name:area.id,picture:areaPicture,rows:AREA_PICTURE_ROWS}
 ]);
 download(blob,`${area.id}_${fileStamp()}.xlsx`);
}

function fileStamp(){return today().replace(/-/g,'')}

function download(blob,name){
 const link=document.createElement('a');link.href=URL.createObjectURL(blob);
 link.download=name.replace(/[\\/:*?"<>|]/g,'_');
 document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(link.href),10000);
}

// Whole floor only, drawn with the current area type (dust areas and points, or none).
async function exportCleanroomFloor(plan,type,kinds){
 const areas=type==='none'?[]:floorAreas(plan,type),legend=legendFor(plan,kinds);
 const floorBox=cleanroomViewBox(plan,{x:0,y:0,zoom:1});
 const picture=await renderPicture(await planSvg(plan,areas,{type,path:null},floorBox,kinds),floorBox,`精科廠-${plan.title} 平面圖`,legend);
 const blob=await buildWorkbook([{name:`${plan.title} 平面圖`,picture}]);
 const name=type==='dust'?'落塵監控':type==='grounding'?'機台接地':cleanroomItemTypes.filter(([key])=>kinds.has(key)).map(([,label])=>label).join('、');
 download(blob,`${name}_${fileStamp()}.xlsx`);
}

// Export follows the plan on screen (floor, item type, area type). Grounding asks only which area;
// dust monitoring and no area export the whole floor straight away.
window.openCleanroomExport=function(){
 const plan=cleanroomPlans[selectedCleanroomPlan],type=selectedCleanroomAreaType,kinds=new Set([selectedCleanroomItemType]);
 if(type!=='grounding'){
  withButtonBusy(async()=>{
   try{await exportCleanroomFloor(plan,type,kinds);toast('平面圖 Excel 已匯出')}
   catch(error){toast('匯出失敗：'+error.message)}
  });
  return;
 }
 const areas=floorAreas(plan,type);
 if(!areas.length){toast(`精科廠-${plan.title} 尚未畫任何${areaTypeLabel(type)}區域`);return}
 modal('匯出平面圖 Excel',`<label class="field">區域<select id="cleanroomExportArea"><option value="all">全部</option>${areas.map((area,index)=>`<option value="${index}">${esc(area.id)}</option>`).join('')}</select></label>`,async()=>{
  const choice=$('cleanroomExportArea').value,area=areas[Number(choice)];
  if(choice!=='all'&&!area)return;
  const save=document.querySelector('#modal .modal-actions button.primary');setButtonBusy(save,true);
  // 全部 exports only the whole floor with every grounding area; a single area adds its own sheet.
  try{await (choice==='all'?exportCleanroomFloor(plan,type,kinds):exportCleanroomArea(plan,area,kinds));closeModal();toast('平面圖 Excel 已匯出')}
  catch(error){toast('匯出失敗：'+error.message);setButtonBusy(save,false)}
 },'匯出');
};
})();
