import '@arcgis/core/assets/esri/themes/light/main.css';
import './style.css';
import config from '@arcgis/core/config.js';
import {version} from '@arcgis/core/kernel.js';
import Basemap from '@arcgis/core/Basemap.js';
import {addStreetLabels} from './street-labels.js';
import EsriMap from '@arcgis/core/Map.js';import MapView from '@arcgis/core/views/MapView.js';
import BaseTileLayer from '@arcgis/core/layers/BaseTileLayer.js';import TileInfo from '@arcgis/core/layers/support/TileInfo.js';import SpatialReference from '@arcgis/core/geometry/SpatialReference.js';import Extent from '@arcgis/core/geometry/Extent.js';import * as webMercatorUtils from '@arcgis/core/geometry/support/webMercatorUtils.js';
import VectorTileLayer from '@arcgis/core/layers/VectorTileLayer.js';import FeatureLayer from '@arcgis/core/layers/FeatureLayer.js';import Graphic from '@arcgis/core/Graphic.js';import Point from '@arcgis/core/geometry/Point.js';import * as reactiveUtils from '@arcgis/core/core/reactiveUtils.js';
import {areas as syntheticAreas,phoenix,MIN,MAX} from './areas.mjs';import {urlFor,getState,putState,downloadArea,verifyArea,readDownloadedJson,clearArea,clearOfflineReadyFlag,checkedFetch,latest} from './storage.js';
import {loadPins,savePins,visiblePins,pendingPins,createPin,upsertPin,markPinDeleted,syncPins,createPinLayer,renderPins} from './pins.js';
const areas = {...syntheticAreas, phoenix};
const currentRevision = id => id === 'phoenix' ? phoenix.revision : latest();
config.assetsPath='/map/sdk-assets';
const $=id=>document.getElementById(id);let area='west',mode='raster',manifest=null,revision=1,view,map,base,features,workerReady=false,busy=false;let rasterHits=0,missing=0,workerMessages=[],lastVerification=null,selected=null;let pins=[],pinLayer=null,addPinMode=false,editingPin=null,selectedPinId=null;
const controls=['area','download','mode','reset','unseen','verify','clear','add-pin-mode'];
const state=()=>({sdkVersion:version,area,mode,revision,downloaded:!!manifest,workerReady,network:navigator.onLine,rasterHits,missing,workerMessages:[...workerMessages],verification:lastVerification,selected,pinCount:visiblePins(pins).length,pendingSyncCount:pendingPins(pins).length,layerType:(base ?? features)?.declaredClass||null,layerKind:(base ?? features)?.type||null,featureCount:features?.source?.length??0,zoom:view?.zoom??null,center:view?.center?{longitude:view.center.longitude,latitude:view.center.latitude}:null});
function diagnostic(){const s=state();$('status').textContent=`SDK ${version} · ${navigator.onLine?'Network online':'Network offline'}`;const lines=[`Renderer: ${s.layerType||'starting'}`,`Area: ${area} / revision ${revision}`,`Service worker: ${workerReady?'ready':'not ready'}`,`Package: ${manifest?`${manifest.files.length} files saved`:'not saved'}`,`Local raster reads: ${rasterHits}`,`Missing raster tiles: ${missing}`,`Storage: ${lastVerification?`${lastVerification.bytes} bytes / ${lastVerification.bad.length} invalid`:'not checked'}`,`Recent local data reads: ${workerMessages.filter(m=>m.kind==='hit').length}`];if(area==='phoenix')lines.push(`Offline pins: ${s.pinCount} (${s.pendingSyncCount} pending sync)`);$('diagnostics').textContent=lines.join('\n');}
function refreshPinUI(){const vis=visiblePins(pins),pend=pendingPins(pins);$('add-pin-mode').textContent=addPinMode?'Click map to place pin (Cancel)':'Add pin on map';$('add-pin-mode').classList.toggle('active',addPinMode);$('sync-status').textContent=`${vis.length} pin${vis.length===1?'':'s'} saved · ${pend.length} pending sync`;$('sync-pins').disabled=busy||!workerReady||!navigator.onLine||pend.length===0;const list=$('pin-list');list.innerHTML='';for(const pin of vis){const li=document.createElement('li');if(pin.id===selectedPinId)li.classList.add('selected');const label=document.createElement('span');label.textContent=pin.title;const badge=document.createElement('span');badge.className=`pin-badge ${pin.status}`;badge.textContent=pin.status==='pending'?'Pending':'Synced';li.append(label,badge);li.onclick=()=>{openPinForm(pin,false);view?.goTo({center:[pin.longitude,pin.latitude],zoom:Math.max(view.zoom,17)},{animate:false});};list.append(li);}renderPins(pinLayer,pins,selectedPinId);diagnostic();}
function openPinForm(pin,isNew){editingPin={...pin,isNew};selectedPinId=isNew?null:pin.id;$('pin-title').value=pin.title||'';$('pin-note').value=pin.note||'';$('pin-coords').textContent=`${pin.latitude.toFixed(5)}, ${pin.longitude.toFixed(5)}`;$('pin-delete').hidden=isNew;$('pin-form').hidden=false;refreshPinUI();$('pin-title').focus();}
function closePinForm(){editingPin=null;selectedPinId=null;$('pin-form').hidden=true;refreshPinUI();}
function setControls(){for(const id of controls)$(id).disabled=busy||!workerReady||((id==='verify'||id==='clear')&&!manifest);if(area==='phoenix')refreshPinUI();else diagnostic();}
function fail(e){$('error').textContent=e?.stack||String(e);console.error(e);diagnostic();}
function extent(a){return new Extent({xmin:a.bounds[0],ymin:a.bounds[1],xmax:a.bounds[2],ymax:a.bounds[3],spatialReference:{wkid:4326}});}
const RasterLayer=BaseTileLayer.createSubclass({properties:{packageArea:null,packageRevision:1},fetchTile:async function(level,row,col,options){const canvas=document.createElement('canvas');canvas.width=256;canvas.height=256;const ctx=canvas.getContext('2d');const u=urlFor(this.packageRevision,this.packageArea,`raster/${level}/${row}/${col}.png`);const r=await fetch(u,{signal:options?.signal});if(r.status===404){missing++;diagnostic();return canvas;}if(!r.ok)throw Error(`Raster tile ${r.status}: ${u}`);const bitmap=await createImageBitmap(await r.blob());ctx.drawImage(bitmap,0,0);bitmap.close();if(manifest)rasterHits++;diagnostic();return canvas;}});
async function showPhoenix() {
  const bounds = webMercatorUtils.geographicToWebMercator(extent(phoenix));
  const loadPhoenixFile = async file => {
    if (manifest) return readDownloadedJson(manifest, file);
    if (!navigator.onLine) throw Error('Phoenix is not downloaded in this browser. Reconnect and download the area first.');
    const response = await fetch(urlFor(revision, 'phoenix', file));
    if (!response.ok) throw Error('Phoenix package unavailable. Prepare it with node tools/prepare-phoenix.mjs.');
    return response.json();
  };
  const data = await loadPhoenixFile('features.json');
  const fields = [{name: 'OBJECTID', type: 'oid'}, {name: 'name', type: 'string'}];
  const casing = new FeatureLayer({
    title: 'Street outlines',
    geometryType: 'polyline', spatialReference: {wkid: 4326}, objectIdField: 'OBJECTID', fields,
    source: data.features.map(feature => Graphic.fromJSON(feature)),
    renderer: {type: 'simple', symbol: {type: 'simple-line', color: '#929da6', width: 5}},
    popupEnabled: false
  });
  const baseLayers = [casing];
  if (revision >= phoenix.revision) {
    const parks = await loadPhoenixFile('parks.json');
    baseLayers.unshift(new FeatureLayer({
      title: 'City of Phoenix Park Boundaries', copyright: 'City of Phoenix Parks and Recreation',
      geometryType: 'polygon', spatialReference: {wkid: 4326}, objectIdField: 'OBJECTID', fields,
      source: parks.features.map(feature => Graphic.fromJSON(feature)),
      renderer: {type: 'simple', symbol: {type: 'simple-fill', color: '#cce2bf',
        outline: {color: '#a6c19b', width: 1}}},
      popupEnabled: false
    }));
  }
  map.basemap = new Basemap({title: 'Downtown Phoenix Streets', baseLayers});
  features = new FeatureLayer({
    title: 'City of Phoenix Street Centerline',
    copyright: 'City of Phoenix / STR-GIS',
    geometryType: 'polyline',
    spatialReference: {wkid: 4326},
    objectIdField: 'OBJECTID',
    fields,
    source: data.features.map(feature => Graphic.fromJSON(feature)),
    renderer: {type: 'simple', symbol: {type: 'simple-line', color: '#fffefa', width: 3}},
    popupEnabled: false
  });
  pins = await loadPins('phoenix');
  pinLayer = createPinLayer();
  map.addMany([features, pinLayer]);
  view = new MapView({
    container: 'map', map, center: phoenix.center, zoom: 16,
    background: {color: '#f1eee7'},
    spatialReference: SpatialReference.WebMercator, popupEnabled: false,
    constraints: {
      lods: TileInfo.create({spatialReference: SpatialReference.WebMercator, numLODs: phoenix.maxZoom + 1}).lods,
      minZoom: phoenix.minZoom,
      maxZoom: phoenix.maxZoom,
      geometry: bounds,
      rotationEnabled: false
    }
  });
  await view.when();
  const streetView = await view.whenLayerView(features);
  addStreetLabels(view, data.features);
  refreshPinUI();
  let highlight;
  await reactiveUtils.whenOnce(() => !view.updating && !streetView.updating);
  view.on('click', async event => {
    try {
      if (addPinMode) {
        const geo = webMercatorUtils.webMercatorToGeographic(event.mapPoint);
        addPinMode = false;
        openPinForm({
          area: 'phoenix',
          title: '',
          note: '',
          longitude: geo.longitude,
          latitude: geo.latitude
        }, true);
        return;
      }
      const pinHit = await view.hitTest(event, {include: pinLayer});
      const hitPinId = pinHit.results.find(hit => hit.graphic?.attributes?.pinId)?.graphic.attributes.pinId;
      if (hitPinId) {
        const target = pins.find(p => p.id === hitPinId && !p.deleted);
        if (target) {
          openPinForm(target, false);
          $('feature').textContent = `Pin: ${target.title}${target.note ? ` — ${target.note}` : ''}`;
          return;
        }
      }
      const result = await view.hitTest(event, {include: features});
      selected = result.results.find(hit => hit.graphic?.attributes?.name)?.graphic.attributes ?? null;
      if (!selected) {
        const topLeft = view.toMap({x: event.x - 6, y: event.y - 6});
        const bottomRight = view.toMap({x: event.x + 6, y: event.y + 6});
        const nearby = await features.queryFeatures({
          geometry: new Extent({
            xmin: topLeft.x, ymin: bottomRight.y, xmax: bottomRight.x, ymax: topLeft.y,
            spatialReference: view.spatialReference
          }),
          spatialRelationship: 'intersects',
          outFields: ['OBJECTID', 'name'],
          returnGeometry: false
        });
        selected = nearby.features[0]?.attributes ?? null;
      }
      highlight?.remove();
      highlight = selected ? streetView.highlight(selected.OBJECTID) : undefined;
      $('feature').textContent = selected ? selected.name || 'Unnamed street' : 'No street selected';
      diagnostic();
    } catch (error) {
      fail(error);
    }
  });
  diagnostic();
}
async function show(){selected=null;addPinMode=false;editingPin=null;selectedPinId=null;pinLayer=null;$('pin-form').hidden=true;$('feature').textContent='Click a blue inspection point to read its attributes.';const a=areas[area];const previous=view;view=null;if(previous)previous.destroy();map=new EsriMap({basemap:null});base = null;
  const isPhoenix = area === 'phoenix';
  $('mode').hidden = $('mode-label').hidden = isPhoenix;
  $('pin-panel').hidden = !isPhoenix;
  $('area-source').textContent = isPhoenix
    ? 'Download downtown streets, labels, and parks for offline use.'
    : 'Controlled test geography near Giza. No third-party basemap downloads.';
  $('map-credit').textContent = isPhoenix
    ? 'City of Phoenix street and park data'
    : 'ArcGIS Maps SDK for JavaScript ? Synthetic POC tiles and inspection points';
  if (isPhoenix) {
    $('feature').textContent = 'Click a street to read its name.';
    await showPhoenix();
    return;
  }
  const prefix=urlFor(revision,area,'');if(mode==='raster'){base=new RasterLayer({packageArea:area,packageRevision:revision,tileInfo:TileInfo.create({spatialReference:SpatialReference.WebMercator,size:256,numLODs:MAX+1}),spatialReference:SpatialReference.WebMercator,fullExtent:webMercatorUtils.geographicToWebMercator(extent(a)),title:'Custom local raster layer'});}else{const style=await (await checkedFetch(prefix+'vector/style.json')).json();style.sources.esri.url=new URL(prefix+'vector/metadata.json?f=tilejson',location.origin).href;for(const key of ['glyphs','sprite'])if(style[key]){if(typeof style[key]!=='string'||!style[key].startsWith('vector/'))throw Error('Only package-local vector resources are supported');style[key]=new URL(prefix+style[key],location.origin).href.replaceAll('%7B','{').replaceAll('%7D','}');}base=new VectorTileLayer({style,title:'Esri vector tile layer'});}const data=await (await checkedFetch(prefix+'features.json')).json();features=new FeatureLayer({title:'Local inspection points',geometryType:'point',spatialReference:{wkid:4326},objectIdField:'OBJECTID',fields:[{name:'OBJECTID',type:'oid'},{name:'name',type:'string'},{name:'revision',type:'integer'}],source:data.features.map(f=>new Graphic({geometry:new Point({longitude:f.geometry.x,latitude:f.geometry.y}),attributes:f.attributes})),renderer:{type:'simple',symbol:{type:'simple-marker',color:'#1166bc',size:12,outline:{color:'white',width:2}}},popupEnabled:false});map.addMany([base,features]);view=new MapView({container:'map',map,center:a.center,zoom:MIN+2,spatialReference:SpatialReference.WebMercator,constraints:{minZoom:MIN,maxZoom:MAX,geometry:webMercatorUtils.geographicToWebMercator(extent(a)),snapToZoom:true,rotationEnabled:false},popupEnabled:false});await view.when();await base.load();await features.load();const lv=await view.whenLayerView(base);await reactiveUtils.whenOnce(()=>!view.updating&&!lv.updating);view.on('click',async ev=>{try{const result=await view.hitTest(ev,{include:features});const hit=result.results.find(r=>r.graphic?.attributes?.OBJECTID);selected=hit?.graphic.attributes||null;$('feature').textContent=selected?`${selected.name} · revision ${selected.revision}`:'No inspection point selected';diagnostic();}catch(e){fail(e);}});diagnostic();}
async function choose(id){const saved=await getState(`area:${id}`);const nextRevision=saved?.revision||await currentRevision(id);area=id;manifest=saved;revision=nextRevision;lastVerification=null;await putState('selectedArea',area);$('area').value=area;if(!manifest)await clearOfflineReadyFlag(area);$('download-status').textContent=manifest?`Downloaded revision ${revision}`:'Not prepared';$('progress').value=manifest?1:0;if(manifest){lastVerification=await verifyArea(manifest);if(lastVerification.bad.length)throw Error('Downloaded map incomplete. Reconnect and download the area again.');}await show();}
async function run(fn){busy=true;setControls();$('error').textContent='';try{await fn();}catch(e){fail(e);}finally{busy=false;setControls();}}
async function init(){if(!('serviceWorker'in navigator))throw Error('Service workers unavailable; use localhost or HTTPS');navigator.serviceWorker.addEventListener('message',e=>{if(e.data?.type==='data-read'){workerMessages.push(e.data);if(workerMessages.length>300)workerMessages.shift();diagnostic();}});if(navigator.onLine||!navigator.serviceWorker.controller)await navigator.serviceWorker.register('/sw.js',{scope:'/'});await Promise.race([navigator.serviceWorker.ready,new Promise((_,reject)=>setTimeout(()=>reject(Error('Offline application preparation did not finish. Check the service worker install and storage quota.')),180000))]);if(!navigator.serviceWorker.controller){await new Promise((resolve,reject)=>{const t=setTimeout(()=>reject(Error('Service worker did not take control')),30000);navigator.serviceWorker.addEventListener('controllerchange',()=>{clearTimeout(t);resolve();},{once:true});if(navigator.serviceWorker.controller){clearTimeout(t);resolve();}});}workerReady=true;mode=(await getState('mode'))||'raster';$('mode').value=mode;await choose((await getState('selectedArea'))||'west');setControls();window.__pocReady=true;}
$('area').onchange=()=>run(()=>choose($('area').value));$('mode').onchange=()=>run(async()=>{mode=$('mode').value;await putState('mode',mode);await show();});$('download').onclick=()=>run(async()=>{try{await navigator.storage?.persist?.();}catch{}const r=await currentRevision(area);$('download-status').textContent='Saving complete area…';manifest=await downloadArea(area,r,(done,total,bytes)=>{$('progress').value=done/total;$('download-status').textContent=`${done}/${total} files · ${bytes} bytes`;});revision=r;lastVerification=await verifyArea(manifest);if(lastVerification.bad.length)throw Error('Downloaded area failed verification');$('download-status').textContent=`Downloaded revision ${revision} — verified`;await show();});$('verify').onclick=()=>run(async()=>{lastVerification=await verifyArea(manifest);if(lastVerification.bad.length)throw Error(`Missing/corrupt: ${lastVerification.bad.join(', ')}`);});$('clear').onclick=()=>run(async()=>{await clearArea(area);manifest=null;lastVerification=null;$('progress').value=0;$('download-status').textContent='Removed; online preview only';await show();});
$('reset').onclick=()=>run(()=>view.goTo({center:areas[area].center,zoom:area === 'phoenix' ? 16 : MIN+2},{animate:false}));$('unseen').onclick=()=>run(()=>view.goTo({center:areas[area].unseen,zoom:areas[area].maxZoom ?? MAX},{animate:false}));
$('add-pin-mode').onclick=()=>{addPinMode=!addPinMode;if(addPinMode){editingPin=null;selectedPinId=null;$('pin-form').hidden=true;$('feature').textContent='Click anywhere on the map to place a pin.';}refreshPinUI();};
$('pin-cancel').onclick=()=>closePinForm();
$('pin-save').onclick=()=>run(async()=>{if(!editingPin)return;const title=$('pin-title').value;const note=$('pin-note').value;const pin=editingPin.isNew?createPin({area:'phoenix',title,note,longitude:editingPin.longitude,latitude:editingPin.latitude}):{...editingPin,title:title.trim()||'Untitled pin',note:note.trim()};delete pin.isNew;pins=upsertPin(pins,pin);await savePins('phoenix',pins);$('feature').textContent=`Saved offline pin: ${pin.title}`;closePinForm();});
$('pin-delete').onclick=()=>run(async()=>{if(!editingPin||editingPin.isNew)return;pins=markPinDeleted(pins,editingPin.id);await savePins('phoenix',pins);$('feature').textContent='Pin deleted (queued for sync if previously synced).';closePinForm();});
$('sync-pins').onclick=()=>run(async()=>{const res=await syncPins('phoenix',pins);pins=res.pins;$('feature').textContent=`Synced ${res.syncedCount} edit${res.syncedCount===1?'':'s'} (${res.serverTotal} on server).`;refreshPinUI();});
const onNetworkChange=()=>{if(area==='phoenix')refreshPinUI();else diagnostic();};
window.addEventListener('online',onNetworkChange);window.addEventListener('offline',onNetworkChange);
// Read-only acceptance hooks use real SDK APIs, not mocked rendering.
window.__poc={state,settle:async()=>{if(!view)throw Error('Map not ready');await reactiveUtils.whenOnce(()=>!view.updating);return state();},screenPoint:async id=>{const q=await features.queryFeatures({objectIds:[id],returnGeometry:true,outFields:['*']});const p=view.toScreen(q.features[0].geometry);const r=$('map').getBoundingClientRect();return {x:r.x+p.x,y:r.y+p.y};},screenshot:async()=>{await reactiveUtils.whenOnce(()=>!view.updating);return (await view.takeScreenshot({width:400,height:300})).dataUrl;},query:async()=>{const q=await features.queryFeatures({where:'1=1',outFields:['*'],returnGeometry:false});return q.features.map(x=>x.attributes);}};
init().catch(e=>{fail(e);if(workerReady)setControls();});
