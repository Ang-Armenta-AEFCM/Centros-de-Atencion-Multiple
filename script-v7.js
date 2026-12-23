(function(){
'use strict';
const {records,levels,conditions}=window.SPECIAL, territory=window.TERRITORY;
const $=id=>document.getElementById(id), fmt=v=>v===null||v===undefined?'N/D':Number(v).toLocaleString('es-MX'), esc=v=>String(v??'N/D').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])), normalize=s=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
const fields={ALU_TOTAL:'Matrícula total',ALU_HOM_TOT:'Hombres',ALU_MUJ_TOT:'Mujeres',DOCENTES:'Docentes',DIRECTORES:'Directores',APOYO:'Personal de apoyo',PERSONAL_TOT:'Personal total',GRUPOS_TOT:'Grupos'};
const mainKeys=Object.keys(fields), sexLabels=['Hombres','Mujeres','Total reportado'];
const colors={CAM:'#611232',UDEEI:'#1e5b4f'}, ramp=['#e6d194','#c39341','#b04a65','#611232'], noData='#9c9e9c';
const byCct=new Map(records.map(r=>[r.cct,r])); let selected=[],active=null,bands=[],metricLabel='',screenPoints=[];
const uniq=(arr)=>Array.from(new Set(arr)).sort((a,b)=>a.localeCompare(b,'es'));
const countCct=arr=>new Set(arr.map(r=>r.cct)).size;
function fillSelect(id,options,first,prev){const el=$(id);el.replaceChildren();if(first)el.add(new Option(first,'all'));for(const v of options)el.add(new Option(v,v));const value=prev??'all';if([...el.options].some(o=>o.value===value))el.value=value;}
function init(){
 fillSelect('borough',uniq(records.map(r=>r.alcaldia)),'Todas las alcaldías'); fillSelect('shift',uniq(records.map(r=>r.turno)),'Todos los turnos');fillSelect('funding',uniq(records.map(r=>r.sostenimiento)),'Todos los sostenimientos');
 levels.forEach((v,i)=>$('level').add(new Option(v,i)));$('level').value='2';conditions.forEach((v,i)=>$('condition').add(new Option(v,i)));$('condition').value='6';
 makeMetrics();document.querySelectorAll('#service,#borough,#shift,#funding,#metric,#level,#condition,#sex').forEach(el=>el.addEventListener('change',()=>{if(el.id==='service'){if($('service').value==='UDEEI'&&$('metric').value==='dis')$('metric').value='distribution';makeMetrics($('metric').value)}if(el.id==='metric'&&$('metric').value==='dis'&&$('service').value!=='CAM'){$('service').value='CAM';makeMetrics('dis')}update()}));
 $('search').addEventListener('input',update);$('search').addEventListener('keydown',e=>{if(e.key==='Enter'&&selected.length){e.preventDefault();if(selected.length===1)focusCct(selected[0]);else fitRecords(selected)}});
 $('clear').addEventListener('click',()=>{$('service').value='CAM';for(const id of ['borough','shift','funding'])$(id).value='all';$('search').value='';makeMetrics();$('level').value='2';$('condition').value='6';$('sex').value='2';closeDetail();update();fitCity()});
 $('resetMap').addEventListener('click',fitCity);$('closeDetail').addEventListener('click',closeDetail);$('sources').addEventListener('click',()=>$('sourceDialog').showModal());$('closeSources').addEventListener('click',()=>$('sourceDialog').close());
 $('zoomIn').onclick=()=>zoomAt(1,width/2,height/2);$('zoomOut').onclick=()=>zoomAt(-1,width/2,height/2);
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('sourceDialog').open)closeDetail()});
 update();resize();fitCity();
}
function makeMetrics(value='distribution'){
 const m=$('metric');m.replaceChildren(new Option('Distribución por servicio','distribution'));
 function group(label,items){const g=document.createElement('optgroup');g.label=label;for(const [k,v] of items)g.append(new Option(v,k));m.append(g)}
 group('Estadística general',mainKeys.map(k=>[k,fields[k]]));group('Matrícula por nivel',levels.flatMap((l,i)=>[[`enroll-${i}-2`,l+' · Total'],[`enroll-${i}-0`,l+' · Hombres'],[`enroll-${i}-1`,l+' · Mujeres']]));if($('service').value!=='UDEEI')group('Grupos por nivel',levels.slice(0,5).map((l,i)=>['groups-'+i,l+' · Grupos']));if($('service').value!=='UDEEI')group('Condiciones reportadas · CAM',[['dis','Discapacidad y otras condiciones']]);
 m.value=[...m.options].some(o=>o.value===value)?value:'distribution';
}
function currentMetric(){return $('metric').value}
function valueOf(r){
 let m=currentMetric();if(m==='distribution')return null;if(m==='dis')return r.discapacidad?.[+$('level').value]?.[+$('condition').value]?.[+$('sex').value]??null;
 if(m.startsWith('enroll-')){const [,l,s]=m.split('-');return r.matricula[+l][+s]}
 if(m.startsWith('groups-'))return r.grupos[+m.split('-')[1]];
 return r.stats[m]??null;
}
function describeMetric(){return currentMetric()==='dis'?`${conditions[+$('condition').value]} · ${levels[+$('level').value]} · ${sexLabels[+$('sex').value]}`:$('metric').selectedOptions[0].textContent}
function update(){
 let type=$('service').value,b=$('borough').value,t=$('shift').value,f=$('funding').value,q=normalize($('search').value);
 selected=records.filter(r=>(type==='all'||r.tipo===type)&&(b==='all'||r.alcaldia===b)&&(t==='all'||r.turno===t)&&(f==='all'||r.sostenimiento===f)&&(!q||normalize(r.cct+' '+r.nombre).includes(q))).sort((a,b)=>a.alcaldia.localeCompare(b.alcaldia,'es')||a.cct.localeCompare(b.cct));
 $('disFilters').classList.toggle('hidden',currentMetric()!=='dis');metricLabel=describeMetric();
 if(active&&!selected.some(r=>r.cct===active))closeDetail();
 if(!$('detail').classList.contains('hidden')&&!active)closeDetail();
 const mapped=selected.filter(r=>worldPoints.has(r.cct)).length;
 $('filterStatus').textContent=`${fmt(countCct(selected))} CCT únicos · ${fmt(mapped)} en mapa`+(mapped<selected.length?` · ${fmt(selected.length-mapped)} pendientes de georreferenciar`:'');
 makeBands();renderLegend();renderOverview();renderBoroughs();renderLevels();renderMap();
 $('methodNote').textContent=(currentMetric()==='dis'?'Condiciones de CAM: el símbolo gris representa N/D (cero o no disponible). Los totales reportados no se recalculan; no representan personas únicas si se combinan condiciones. ':'CAM: ceros y faltantes se muestran como N/D. UDEEI: se conservan los ceros reportados. ')+(type==='all'?'Los totales se presentan por separado para evitar sumar servicios no equivalentes. ':'')+'Las sumas incluyen únicamente datos disponibles.'+(type!=='CAM'?' UDEEI: las ubicaciones se estimaron mediante coincidencias de domicilio; los CCT pendientes se conservan en los recuentos sin cartografiar.':'');
}
function makeBands(){
 bands=[];if(currentMetric()==='distribution')return;
 const vals=selected.map(valueOf).filter(v=>v!==null), positives=vals.filter(v=>v>0);
 if(vals.includes(0))bands.push({lo:0,hi:0,color:'#c8d8cb'});
 const max=Math.max(0,...positives);if(!max)return;
 const step=Math.ceil(max/4);let i=0;
 for(let lo=1;lo<=max;lo+=step){bands.push({lo,hi:Math.min(max,lo+step-1),color:ramp[Math.min(i++,3)]})}
}
function colorOf(r){if(currentMetric()==='distribution')return colors[r.tipo];const v=valueOf(r);return v===null?noData:(bands.find(b=>v>=b.lo&&v<=b.hi)?.color??noData)}
function renderLegend(){
 const dist=currentMetric()==='distribution';let html='';
 const item=(color,label,square=false)=>`<span class="legend-item"><i class="symbol ${square?'square':''}" style="background:${color}"></i>${esc(label)}</span>`;
 if(dist){if($('service').value!=='UDEEI')html+=item(colors.CAM,'CAM');if($('service').value!=='CAM')html+=item(colors.UDEEI,'UDEEI',true)}
 else{for(const b of bands){const count=selected.filter(r=>{let v=valueOf(r);return v!==null&&v>=b.lo&&v<=b.hi}).length;html+=item(b.color,(b.lo===b.hi?fmt(b.lo):fmt(b.lo)+'–'+fmt(b.hi))+' ('+count+' CCT)')}html+=item(noData,'N/D ('+selected.filter(r=>valueOf(r)===null).length+' CCT)');if($('service').value==='all')html+='<span class="legend-explain">Círculo: CAM · Cuadrado: UDEEI</span>'}
 html+='<span class="legend-item"><i style="display:inline-block;width:19px;border-top:3px solid #611232"></i>Límite de la CDMX</span><span class="legend-explain">Selecciona un punto para abrir su ficha.</span>';$('legend').innerHTML=html;$('legendCaption').textContent=metricLabel;
}
function aggregate(arr,fn){const v=arr.map(fn).filter(x=>x!==null&&x!==undefined);return {sum:v.length?v.reduce((a,b)=>a+b,0):null,valid:v.length,total:arr.length}}
function statCard(title,value,foot=''){return `<div class="stat"><strong>${esc(value)}</strong><span>${esc(title)}</span>${foot?'<small>'+esc(foot)+'</small>':''}</div>`}
function groupData(){const service=$('service').value;return ['CAM','UDEEI'].filter(t=>service==='all'||t===service).map(t=>[t,selected.filter(r=>r.tipo===t)])}
function renderOverview(){let html='';for(const [type,arr] of groupData()){
 let items=statCard('CCT únicos',fmt(countCct(arr)));for(const k of ['ALU_TOTAL','ALU_HOM_TOT','ALU_MUJ_TOT','DOCENTES','PERSONAL_TOT','GRUPOS_TOT']){
 const a=aggregate(arr,r=>r.stats[k]);items+=statCard(fields[k],fmt(a.sum),a.valid<a.total?`${a.valid}/${a.total} CCT con dato`:(type==='UDEEI'&&k==='GRUPOS_TOT'?'Reportado en 911':''));
 }if(currentMetric()!=='distribution'&&!['ALU_TOTAL','ALU_HOM_TOT','ALU_MUJ_TOT','DOCENTES','PERSONAL_TOT','GRUPOS_TOT'].includes(currentMetric())){const a=aggregate(arr,valueOf);items+=statCard('Variable seleccionada',fmt(a.sum),`${a.valid}/${a.total} CCT con dato`)}
 html+=`<div class="overview-group"><h2>${type==='CAM'?'CAM · Estadística 911 2024–2025':'UDEEI · Estadística 911 2024–2025'}</h2><div class="stat-grid">${items}</div></div>`
 }$('overview').innerHTML=html;
}
const ntd=v=>`<td class="number">${esc(fmt(v))}</td>`;
function renderBoroughs(){let rows='';const showMetric=currentMetric()!=='distribution';for(const [type,arr] of groupData())for(const b of uniq(arr.map(r=>r.alcaldia))){const sub=arr.filter(r=>r.alcaldia===b);rows+=`<tr><td>${esc(b)}</td><td>${type}</td>${ntd(countCct(sub))}${['ALU_TOTAL','ALU_HOM_TOT','ALU_MUJ_TOT','DOCENTES','PERSONAL_TOT'].map(k=>ntd(aggregate(sub,r=>r.stats[k]).sum)).join('')}${showMetric?ntd(aggregate(sub,valueOf).sum):''}</tr>`}
 $('boroughTable').innerHTML=`<thead><tr><th>Alcaldía</th><th>Servicio</th><th class="number">CCT únicos</th><th class="number">Matrícula</th><th class="number">Hombres</th><th class="number">Mujeres</th><th class="number">Docentes</th><th class="number">Personal</th>${showMetric?'<th class="number">Variable seleccionada</th>':''}</tr></thead><tbody>${rows||'<tr><td colspan="9">Sin resultados para los filtros.</td></tr>'}</tbody>`
}
function renderLevels(){
 const byService=groupData(), showService=$('service').value==='all';
 let rows='';
 for(const [type,arr] of byService)if(arr.length)for(let i=0;i<levels.length;i++){
   const enrollment=[0,1,2].map(k=>ntd(aggregate(arr,r=>r.matricula[i][k]).sum)).join('');
   const groups=ntd(aggregate(arr,r=>r.grupos[i]).sum);
   rows+=`<tr>${showService?'<td>'+type+'</td>':''}<td>${esc(levels[i])}</td>${enrollment}${groups}</tr>`;
 }
 $('levelTable').innerHTML=`<thead><tr>${showService?'<th>Servicio</th>':''}<th>Nivel de atención</th><th class="number">Hombres</th><th class="number">Mujeres</th><th class="number">Total</th><th class="number">Grupos</th></tr></thead><tbody>${rows||'<tr><td colspan="'+(showService?6:5)+'">Sin resultados para los filtros.</td></tr>'}</tbody>`;
}
function fieldTable(rows){return '<table class="field-table"><tbody>'+rows.map(([k,v])=>`<tr><td>${esc(k)}</td><td>${esc(v??'N/D')}</td></tr>`).join('')+'</tbody></table>'}
function section(label,inner,open=false){return `<details${open?' open':''}><summary>${esc(label)}</summary><div>${inner}</div></details>`}
function showRecord(r){
 active=r.cct;$('detailTitle').textContent=r.cct;let dis='';
 if(r.tipo==='CAM'){
 const missing=r.discapacidad?'':'<p class="warning">N/D — El CCT no figura en la base de discapacidad. No se imputan valores.</p>';
 dis=section('Discapacidad y otras condiciones',missing+`<label class="cond-control">Nivel de atención<select id="detailLevel">${levels.map((l,i)=>`<option value="${i}">${esc(l)}</option>`).join('')}</select></label><div id="detailConditions"></div><p class="note">Datos reportados por sexo. N/D: cero o ausencia de dato. No sumar condiciones como personas únicas.</p>`,true)
 }
 $('detailContent').innerHTML=`<span class="service-tag ${r.tipo==='UDEEI'?'ude':''}">${r.tipo}</span><p class="detail-name">${esc(r.nombre)}</p><p class="detail-sub">${esc(r.alcaldia)} · ${esc(r.turno)} · ${esc(r.sostenimiento)}</p>`+
 section('Estadística 911 · 2024–2025',fieldTable(mainKeys.map(k=>[fields[k],fmt(r.stats[k])]))+(r.tipo==='UDEEI'?'<p class="note">Grupos: 0 reportado en la fuente; no se interpreta como ausencia de atención.</p>':''),true)+
 (r.georreferencia?.estado==='Pendiente'?'<p class="warning">Ubicación pendiente de georreferenciar por domicilio.</p>':'')+dis+
 section('Identificación y ubicación',fieldTable([['Domicilio',r.domicilio],['Colonia / localidad',r.localidad],['Alcaldía',r.alcaldia],['Turno',r.turno],['Sostenimiento (AEFCM)',r.sostenimiento],['Sostenimiento (911)',r.sostenimiento911],['Servicio regional',r.regional],['Dirección operativa',r.operativa],['Dependencia normativa',r.dependencia],['Dirección general',r.direccion],['Programa',r.programa],['Latitud',Number.isFinite(r.lat)?r.lat.toFixed(7):'N/D'],['Longitud',Number.isFinite(r.lon)?r.lon.toFixed(7):'N/D'],...(r.georreferencia?[['Georreferenciación',r.georreferencia.estado],['Método',r.georreferencia.metodo],['Fuente de ubicación',r.georreferencia.fuente],['CCT de referencia',r.georreferencia.cct_referencia],['Domicilio de referencia',r.georreferencia.domicilio_referencia]]:[])]),false);
 if(r.tipo==='CAM'){$('detailLevel').value=currentMetric()==='dis'?$('level').value:'2';$('detailLevel').onchange=()=>renderConditionDetail(r);renderConditionDetail(r)}
 $('detail').classList.remove('hidden');$('detail').scrollTop=0;renderMap();
}
function renderConditionDetail(r){const i=+$('detailLevel').value;const a=r.discapacidad?.[i]??conditions.map(()=>[null,null,null]);$('detailConditions').innerHTML=`<table><thead><tr><th>Condición</th><th class="number">H</th><th class="number">M</th><th class="number">Total</th></tr></thead><tbody>${conditions.map((c,j)=>`<tr><td>${esc(c)}</td>${a[j].map(ntd).join('')}</tr>`).join('')}</tbody></table>`+(i===1?'<p class="warning">Preescolar: la fuente no proporciona total de dificultad severa de conducta ni dato de hombres para TDAH. Se conserva lo reportado.</p>':'')}
function closeDetail(){active=null;$('detail').classList.add('hidden');renderMap()}
function showNearby(arr){active=null;$('detailTitle').textContent='Centros en esta ubicación';$('detailContent').innerHTML='<p class="detail-sub">Selecciona el CCT para consultar su información.</p><div class="nearby">'+arr.map(r=>`<button data-cct="${r.cct}"><strong>${r.cct} · ${r.tipo}</strong><br>${esc(r.nombre)}<br><small>${esc(r.turno)}</small></button>`).join('')+'</div>';$('detailContent').querySelectorAll('button').forEach(b=>b.onclick=()=>showRecord(byCct.get(b.dataset.cct)));$('detail').classList.remove('hidden');$('detail').scrollTop=0;renderMap()}
// Independent Canvas map · Web Mercator. Local boundary layer always available.
const canvas=$('map'),ctx=canvas.getContext('2d');let width=0,height=0,dpr=1,zoom=11,center={x:0,y:0},ready=false,drag=null,raf=0;
const tiles=new Map(),MAX_TILES=300;
function merc(lon,lat){const p=Math.min(85.05112878,Math.max(-85.05112878,lat))*Math.PI/180;return {x:(lon+180)/360,y:(1-Math.log(Math.tan(p)+1/Math.cos(p))/Math.PI)/2}}
function invY(y){return Math.atan(Math.sinh(Math.PI*(1-2*y)))*180/Math.PI}
function scaleWorld(){return 256*Math.pow(2,zoom)}
function toScreen(p){let s=scaleWorld();return {x:(p.x-center.x)*s+width/2,y:(p.y-center.y)*s+height/2}}
function worldAt(x,y){const s=scaleWorld();return {x:center.x+(x-width/2)/s,y:center.y+(y-height/2)/s}}
const projected=territory.map(t=>{const polys=t.geometry.type==='Polygon'?[t.geometry.coordinates]:t.geometry.coordinates;const rings=polys.map(poly=>poly.map(ring=>ring.map(p=>merc(...p))));let all=rings.flat(2);let minX=Math.min(...all.map(p=>p.x)), maxX=Math.max(...all.map(p=>p.x)),minY=Math.min(...all.map(p=>p.y)),maxY=Math.max(...all.map(p=>p.y));return{name:t.name,rings,bounds:{minX,maxX,minY,maxY},label:{x:(minX+maxX)/2,y:(minY+maxY)/2}}});
const outline=window.CITY_OUTLINE.map(p=>merc(...p));
const cityBounds={minX:Math.min(...projected.map(p=>p.bounds.minX)),maxX:Math.max(...projected.map(p=>p.bounds.maxX)),minY:Math.min(...projected.map(p=>p.bounds.minY)),maxY:Math.max(...projected.map(p=>p.bounds.maxY))};
const worldPoints=new Map(records.filter(r=>Number.isFinite(r.lon)&&Number.isFinite(r.lat)).map(r=>[r.cct,merc(r.lon,r.lat)]));
function fitBounds(b,pad=56){if(!width||!height)return;center={x:(b.minX+b.maxX)/2,y:(b.minY+b.maxY)/2};const size=Math.min(Math.max(100,width-pad*2)/Math.max(b.maxX-b.minX,.00002),Math.max(100,height-pad*2)/Math.max(b.maxY-b.minY,.00002));zoom=Math.min(16,Math.max(8,Math.log2(size/256)));ready=true;renderMap()}
function fitCity(){fitBounds(cityBounds,50)}
function fitRecords(arr){const mapped=arr.filter(r=>worldPoints.has(r.cct));const p=mapped.map(r=>worldPoints.get(r.cct));if(!p.length)return;if(p.length===1){focusCct(mapped[0]);return}fitBounds({minX:Math.min(...p.map(p=>p.x)),maxX:Math.max(...p.map(p=>p.x)),minY:Math.min(...p.map(p=>p.y)),maxY:Math.max(...p.map(p=>p.y))},75)}
function focusCct(r){const p=worldPoints.get(r.cct);if(p){center={...p};zoom=Math.max(14,zoom)}showRecord(r);renderMap()}
function resize(){const box=canvas.getBoundingClientRect(),oldWidth=width,oldHeight=height;width=box.width;height=box.height;dpr=Math.min(2,window.devicePixelRatio||1);canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);if(ready&&(!oldWidth||!oldHeight))fitCity();renderMap()}
new ResizeObserver(resize).observe(canvas);
function renderMap(){if(raf)return;raf=requestAnimationFrame(()=>{raf=0;draw()})}
function tile(z,x,y){const max=2**z;if(y<0||y>=max)return null;const xw=((x%max)+max)%max,key=z+'/'+y+'/'+xw;if(tiles.has(key))return tiles.get(key);
 const t={state:'loading',img:new Image()};tiles.set(key,t);t.img.onload=()=>{t.state='ok';renderMap()};t.img.onerror=()=>{t.state='error';renderMap()};t.img.src='https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/'+key;if(tiles.size>MAX_TILES){for(const k of tiles.keys()){if(tiles.get(k).state!=='loading'&&k!==key){tiles.delete(k);break}}}return t}
function drawTiles(){const z=Math.floor(zoom),s=256*2**(zoom-z),cX=center.x*256*2**zoom,cY=center.y*256*2**zoom;const minX=Math.floor((cX-width/2)/s),maxX=Math.floor((cX+width/2)/s),minY=Math.floor((cY-height/2)/s),maxY=Math.floor((cY+height/2)/s);let ok=0,error=0,loading=0;
 for(let x=minX;x<=maxX;x++)for(let y=minY;y<=maxY;y++){const t=tile(z,x,y);if(!t)continue;if(t.state==='ok'){ctx.drawImage(t.img,x*s-cX+width/2,y*s-cY+height/2,s+0.2,s+0.2);ok++}else if(t.state==='error')error++;else loading++}
 $('mapStatus').textContent=error?'Algunas calles no disponibles · límites y CCT locales activos':loading?'Cargando mapa de calles…':'';$('attribution').textContent=ok?'Esri World Street Map | Límites INEGI | Coordenadas DPE':'Límites de alcaldías · INEGI | Coordenadas DPE';return ok;
}
function pathTerritory(t){ctx.beginPath();for(const poly of t.rings)for(const ring of poly){for(let i=0;i<ring.length;i++){const p=toScreen(ring[i]);if(i===0)ctx.moveTo(p.x,p.y);else ctx.lineTo(p.x,p.y)}ctx.closePath()}}
function draw(){
 if(!width||!height||!ready)return;ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);ctx.fillStyle='#eee6d7';ctx.fillRect(0,0,width,height);
 let street=0;try{street=drawTiles()}catch(error){console.warn('Mapa de calles no disponible:',error);$('mapStatus').textContent='Calles Esri no disponibles · límites y CCT activos';$('attribution').textContent='Límites de alcaldías · INEGI | Coordenadas DPE'}
 const boroughSelected=$('borough').value;
 const isSelected=t=>boroughSelected!=='all'&&normalize(boroughSelected)===normalize(t.name);
 // Fills first, then boundaries: neighboring fills cannot obscure the lines.
 for(const t of projected){pathTerritory(t);const selectedB=isSelected(t);ctx.fillStyle=street?(selectedB?'#dfcc83aa':'#f5ebd41a'):(selectedB?'#e4d6ae':'#faf6ed');ctx.fill('evenodd')}
 // Soft light casing and a clearly legible neutral internal border.
 ctx.lineJoin='round';ctx.lineCap='round';
 for(const t of projected){pathTerritory(t);ctx.strokeStyle='rgba(255,253,245,0.85)';ctx.lineWidth=3.2;ctx.stroke()}
 for(const t of projected){pathTerritory(t);ctx.strokeStyle='#81786a';ctx.lineWidth=1.5;ctx.stroke()}
 for(const t of projected.filter(isSelected)){pathTerritory(t);ctx.strokeStyle='#a57f2c';ctx.lineWidth=2;ctx.stroke()}
 ctx.beginPath();outline.forEach((v,i)=>{const p=toScreen(v);if(i===0)ctx.moveTo(p.x,p.y);else ctx.lineTo(p.x,p.y)});ctx.closePath();ctx.lineJoin='round';ctx.lineCap='round';ctx.strokeStyle='#fffef8';ctx.lineWidth=5;ctx.stroke();ctx.strokeStyle='#611232';ctx.lineWidth=3;ctx.stroke();
 if(zoom<14.6){ctx.font=`${zoom<10.5?9:10}px Arial`;ctx.textAlign='center';ctx.textBaseline='middle';ctx.lineJoin='round';for(const t of projected){const p=toScreen(t.label);if(p.x<0||p.x>width||p.y<0||p.y>height)continue;ctx.strokeStyle='#fffef7df';ctx.lineWidth=3;ctx.strokeText(t.name,p.x,p.y);ctx.fillStyle='#6b665a';ctx.fillText(t.name,p.x,p.y)}}
 screenPoints=[];const radius=Math.max(4,Math.min(8.5,4.6+(zoom-10.5)*.55));
 const order=selected.slice().sort((a,b)=>((a.cct===active)?1:0)-((b.cct===active)?1:0));
 for(const r of order){const position=worldPoints.get(r.cct);if(!position)continue;const p=toScreen(position);if(p.x<-15||p.x>width+15||p.y<-15||p.y>height+15)continue;const rad=radius+(r.cct===active?2.8:0);
 ctx.beginPath();if(r.tipo==='UDEEI'){ctx.rect(p.x-rad*.83,p.y-rad*.83,rad*1.66,rad*1.66)}else{ctx.arc(p.x,p.y,rad,0,2*Math.PI)}ctx.fillStyle=colorOf(r);ctx.fill();ctx.strokeStyle='#fff';ctx.lineWidth=1.2;ctx.stroke();
 if(r.cct===active){ctx.beginPath();ctx.arc(p.x,p.y,rad+3.5,0,2*Math.PI);ctx.strokeStyle='#a57f2c';ctx.lineWidth=2.2;ctx.stroke()}
 screenPoints.push({r,x:p.x,y:p.y,rad});
 }
 if(!selected.some(r=>worldPoints.has(r.cct))){ctx.font='600 14px Arial';ctx.textAlign='center';ctx.fillStyle='#611232';ctx.fillText(selected.length?'Sin ubicaciones para los CCT seleccionados':'Sin CCT para los filtros seleccionados',width/2,26)}
 const mpp=40075016.686*Math.cos(invY(center.y)*Math.PI/180)/scaleWorld(),raw=100*mpp,exp=Math.pow(10,Math.floor(Math.log10(raw))),v=[1,2,5,10].map(n=>n*exp).filter(n=>n<=raw).pop()||exp;
 $('scale').style.width=(v/mpp)+'px';$('scale').textContent=v>=1000?(v/1000)+' km':v+' m';
}
function zoomAt(delta,x,y){const anchor=worldAt(x,y),newZoom=Math.min(18,Math.max(8,zoom+delta));if(newZoom===zoom)return;zoom=newZoom;const scale=scaleWorld();center={x:anchor.x-(x-width/2)/scale,y:anchor.y-(y-height/2)/scale};renderMap()}
function hit(x,y){const hits=screenPoints.filter(p=>Math.hypot(p.x-x,p.y-y)<=Math.max(8,p.rad+4)).sort((a,b)=>Math.hypot(a.x-x,a.y-y)-Math.hypot(b.x-x,b.y-y));if(!hits.length)return[];const nearest=hits[0].r;return (nearest.tipo==='UDEEI'?hits.filter(p=>p.r.lon===nearest.lon&&p.r.lat===nearest.lat):hits).map(p=>p.r)}
canvas.addEventListener('wheel',e=>{e.preventDefault();const b=canvas.getBoundingClientRect();zoomAt(e.deltaY<0?.45:-.45,e.clientX-b.left,e.clientY-b.top)},{passive:false});
canvas.addEventListener('pointerdown',e=>{if(e.button!==0||drag)return;canvas.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX,y:e.clientY,c:{...center},moved:false};canvas.classList.add('dragging')});
canvas.addEventListener('pointermove',e=>{if(drag&&drag.id===e.pointerId){const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(Math.hypot(dx,dy)>4)drag.moved=true;if(drag.moved){const s=scaleWorld();center={x:drag.c.x-dx/s,y:drag.c.y-dy/s};renderMap()}}else{const b=canvas.getBoundingClientRect();canvas.style.cursor=hit(e.clientX-b.left,e.clientY-b.top).length?'pointer':'grab'}});
canvas.addEventListener('pointerup',e=>{if(!drag||drag.id!==e.pointerId)return;const was=drag;drag=null;canvas.classList.remove('dragging');if(!was.moved){const b=canvas.getBoundingClientRect(),hits=hit(e.clientX-b.left,e.clientY-b.top);if(hits.length===1)showRecord(hits[0]);else if(hits.length>1)showNearby(hits);else closeDetail()}});canvas.addEventListener('pointercancel',()=>{drag=null;canvas.classList.remove('dragging')});
canvas.addEventListener('keydown',e=>{let dx=0,dy=0;if(e.key==='+'||e.key==='=')zoomAt(1,width/2,height/2);else if(e.key==='-')zoomAt(-1,width/2,height/2);else if(e.key==='ArrowLeft')dx=-80;else if(e.key==='ArrowRight')dx=80;else if(e.key==='ArrowUp')dy=-80;else if(e.key==='ArrowDown')dy=80;else return;e.preventDefault();center.x+=dx/scaleWorld();center.y+=dy/scaleWorld();renderMap()});
init();

})();
