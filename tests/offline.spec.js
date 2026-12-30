import {test,expect,chromium} from '@playwright/test';import fs from 'node:fs/promises';import os from 'node:os';import path from 'node:path';import {spawn} from 'node:child_process';
import {phoenix} from '../src/areas.mjs';
const origin='http://localhost:8080';
async function ready(frame, timeout=120000){await frame.waitForFunction(()=>window.__pocReady===true,{},{timeout});await expect(frame.locator('#download')).toBeEnabled();await expect(frame.locator('#error')).toBeEmpty();}
async function settle(frame){await expect(frame.locator('#download')).toBeEnabled();await expect(frame.locator('#error')).toBeEmpty();return frame.evaluate(()=>window.__poc.settle());}
async function save(frame){await frame.locator('#download').click();await expect(frame.locator('#download-status')).toContainText('verified',{timeout:150000});await settle(frame);}
async function screenshotProof(frame,name,info){const result=await frame.evaluate(async()=>{const data=await window.__poc.screenshot();const img=new Image();img.src=data;await img.decode();const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);const pixels=ctx.getImageData(0,0,img.width,img.height).data;let green=0;for(let i=0;i<pixels.length;i+=4){const [r,g,b]=pixels.slice(i,i+3);if(g>r+15&&g>b+5&&g>100)green++;}return {data,green};});await info.attach(name,{body:Buffer.from(result.data.split(',')[1],'base64'),contentType:'image/png'});expect(result.green,'green park pixels prove the basemap actually rendered').toBeGreaterThan(100);}
function monitor(ctx,base=origin){const external=[],source=[],responses=[];ctx.on('response',r=>{responses.push({url:r.url(),status:r.status(),serviceWorker:r.fromServiceWorker()});if(r.ok()&&!r.url().startsWith(base+'/')&&/^https?:/.test(r.url()))external.push(r.url());if(r.ok()&&r.url().includes('/source/'))source.push(r.url());});return {external,source,responses};}
async function verifyOffline(frame,ctx,info){await ctx.setOffline(true);await expect.poll(()=>frame.evaluate(()=>navigator.onLine)).toBe(false);const before=await frame.evaluate(()=>window.__poc.state());await frame.locator('#unseen').click();const after=await settle(frame);expect(after.zoom).toBeGreaterThan(before.zoom);expect(after.center.longitude).toBeGreaterThan(before.center.longitude);await expect.poll(()=>frame.evaluate(()=>window.__poc.state().workerMessages.filter(x=>x.kind==='hit'&&x.path.includes('/raster/15/')).length)).toBeGreaterThan(0);await screenshotProof(frame,'offline-raster-unvisited',info);const point=await frame.evaluate(()=>window.__poc.screenPoint(2));await frame.page().mouse.click(point.x,point.y);await expect(frame.locator('#feature')).toContainText('remote asset');await frame.locator('#mode').selectOption('vector');await settle(frame);expect((await frame.evaluate(()=>window.__poc.state())).layerKind).toBe('vector-tile');await frame.locator('#unseen').click();await settle(frame);await expect.poll(()=>frame.evaluate(()=>window.__poc.state().workerMessages.filter(x=>x.kind==='hit'&&x.path.endsWith('.pbf')).length)).toBeGreaterThan(0);await screenshotProof(frame,'offline-vector',info);expect((await frame.evaluate(()=>window.__poc.query())).length).toBe(2);await frame.locator('#verify').click();await settle(frame);expect((await frame.evaluate(()=>window.__poc.state())).verification.bad).toEqual([]);}
test('real Esri raster and vector rendering, unseen extent, feature interaction, offline reload and revision update',async({page,context,request},info)=>{await request.post('/test/revision?value=1');const log=monitor(context);await page.goto('/map/');const frame=page.mainFrame();await ready(frame);expect((await frame.evaluate(()=>window.__poc.state())).sdkVersion).toMatch(/^4\.34/);await screenshotProof(frame,'online-raster',info);await save(frame);log.external.length=0;log.source.length=0;await verifyOffline(frame,context,info);await page.reload();await ready(frame);await screenshotProof(frame,'offline-reload-vector',info);expect(log.external).toEqual([]);expect(log.source).toEqual([]);await info.attach('offline-network-log',{body:JSON.stringify(log.responses,null,2),contentType:'application/json'});await context.setOffline(false);await request.post('/test/revision?value=2');await save(frame);expect((await frame.evaluate(()=>window.__poc.query())).every(x=>x.revision===2)).toBe(true);await screenshotProof(frame,'updated-vector',info);});
test('persistent browser profile: stop the source server, shut down Chromium, cold offline restart',async({},info)=>{const dir=await fs.mkdtemp(path.join(os.tmpdir(),'esri-offline-'));const base='http://localhost:8081';let ctx,server=spawn(process.execPath,['tools/server.mjs'],{env:{...process.env,PORT:'8081'},stdio:['ignore','pipe','inherit']});try{await new Promise((resolve,reject)=>{server.stdout.once('data',resolve);server.once('error',reject);server.once('exit',c=>reject(Error(`server exited ${c}`)));});const options={headless:true,viewport:{width:1280,height:900},args:['--enable-webgl','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']};ctx=await chromium.launchPersistentContext(dir,options);let page=ctx.pages()[0]||await ctx.newPage();await page.goto(base+'/map/');await ready(page.mainFrame());await save(page.mainFrame());await ctx.close();ctx=null;await new Promise(resolve=>{server.once('exit',resolve);server.kill();});server=null;await expect(fetch(base+'/source/latest.json')).rejects.toThrow();ctx=await chromium.launchPersistentContext(dir,options);await ctx.setOffline(true);const log=monitor(ctx,base);page=ctx.pages()[0]||await ctx.newPage();await page.goto(base+'/map/');await ready(page.mainFrame());expect((await page.evaluate(()=>window.__poc.state())).downloaded).toBe(true);await screenshotProof(page.mainFrame(),'cold-offline-restart-source-stopped',info);await page.locator('#mode').selectOption('vector');await settle(page.mainFrame());await screenshotProof(page.mainFrame(),'cold-offline-restart-vector',info);expect(log.external).toEqual([]);expect(log.source).toEqual([]);await info.attach('cold-restart-network-log',{body:JSON.stringify(log.responses,null,2),contentType:'application/json'});}finally{if(ctx)await ctx.close();if(server)server.kill();await fs.rm(dir,{recursive:true,force:true});}});
test('Flutter Web shell works offline after reload',async({page,context,request},info)=>{const res=await request.get('/flutter/');test.skip(!res.ok(),'Build Flutter first: npm run build:flutter');const log=monitor(context);await page.goto('/flutter/');const iframe=page.locator('iframe[title="Esri offline map module"]');await expect(iframe).toBeVisible({timeout:120000});const frame=await (await iframe.elementHandle()).contentFrame();await ready(frame);await save(frame);log.external.length=0;log.source.length=0;await context.setOffline(true);await page.reload();await expect(iframe).toBeVisible({timeout:120000});const offlineFrame=await (await iframe.elementHandle()).contentFrame();await ready(offlineFrame);await screenshotProof(offlineFrame,'flutter-offline-reload',info);expect(log.source).toEqual([]);expect(log.external).toEqual([]);});

test('Phoenix cold offline restart through Flutter Web with source stopped', async ({}, info) => {
  test.setTimeout(360000);
  const profile = await fs.mkdtemp(path.join(os.tmpdir(), 'esri-flutter-cold-'));
  const server = spawn(process.execPath, ['tools/server.mjs'], {
    env: {...process.env, PORT: '8081'},
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  let context;
  try {
    const port = await new Promise((resolve, reject) => {
      server.stdout.once('data', chunk => {
        const match = String(chunk).match(/localhost:(\d+)/);
        if (match) resolve(match[1]);
        else reject(new Error('Could not determine the source server port'));
      });
      server.once('error', reject);
      server.once('exit', code => reject(new Error(`Source server exited: ${code}`)));
    });
    const base = `http://localhost:${port}`;
    const options = {headless: true, ...info.project.use.launchOptions, viewport: info.project.use.viewport};
    const iframeSelector = 'iframe[title="Esri offline map module"]';
    expect((await fetch(base + '/source/v' + phoenix.revision + '/phoenix/manifest.json')).ok).toBe(true);

    context = await chromium.launchPersistentContext(profile, options);
    let page = context.pages()[0];
    page.on('pageerror', error => console.error(error));
    await page.goto(base + '/flutter/');
    await expect(page.locator(iframeSelector)).toBeVisible();
    let frame = await (await page.locator(iframeSelector).elementHandle()).contentFrame();
    await ready(frame, 215000);
    await frame.locator('#area').selectOption('phoenix');
    await settle(frame);
    await save(frame);
    const downloaded = await settle(frame);
    expect(downloaded.downloaded).toBe(true);
    expect(downloaded.featureCount).toBeGreaterThan(0);
    await context.close();
    context = null;

    await new Promise(resolve => {
      server.once('exit', resolve);
      server.kill();
    });
    await expect(fetch(base + '/source/latest.json')).rejects.toThrow();

    context = await chromium.launchPersistentContext(profile, {...options, offline: true});
    const log = monitor(context, base);
    const dataRequests = [];
    context.on('request', request => {
      if (/\/(?:offline-data|source)\/v\d+\/phoenix\/(?:features|parks)\.json$/.test(new URL(request.url()).pathname)) {
        dataRequests.push(request.url());
      }
    });
    page = context.pages()[0];
    const response = await page.goto(base + '/flutter/');
    expect(response?.fromServiceWorker()).toBe(true);
    await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);
    await expect(page.locator(iframeSelector)).toBeVisible();
    frame = await (await page.locator(iframeSelector).elementHandle()).contentFrame();
    await ready(frame);
    const reopened = await settle(frame);
    expect(reopened).toMatchObject({
      area: 'phoenix', revision: phoenix.revision, downloaded: true,
      featureCount: downloaded.featureCount, network: false,
    });
    await frame.locator('#unseen').click();
    const zoomed = await settle(frame);
    expect(zoomed.zoom).toBeGreaterThan(reopened.zoom);
    const label = frame.locator('.street-labels span').first();
    await expect(label).toBeVisible();
    const box = await label.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(frame.locator('#feature')).not.toHaveText('No street selected');
    expect(dataRequests).toEqual([]);
    expect(log.source).toEqual([]);
    expect(log.external).toEqual([]);
    await info.attach('phoenix-cold-restart', {
      body: await page.screenshot(), contentType: 'image/png',
    });
    await info.attach('phoenix-cold-restart-network', {
      body: JSON.stringify(log.responses, null, 2), contentType: 'application/json',
    });
  } finally {
    if (context) await context.close();
    if (server.exitCode === null && server.signalCode === null) server.kill();
    await fs.rm(profile, {recursive: true, force: true});
  }
});

test('Phoenix streets stay usable in Flutter Web during live network loss', async ({page, context, request}, info) => {
  test.setTimeout(360000);
  test.skip(!(await request.get('/source/v' + phoenix.revision + '/phoenix/manifest.json')).ok(), 'Prepare real data: node tools/prepare-phoenix.mjs');
  expect((await request.get('/flutter/')).ok(), 'Build the Flutter Web shell first').toBe(true);
  const log = monitor(context);
  await page.goto('/flutter/');
  const iframe = page.locator('iframe[title="Esri offline map module"]');
  await expect(iframe).toBeVisible({timeout: 120000});
  const frame = await (await iframe.elementHandle()).contentFrame();
  await ready(frame, 215000);
  await frame.locator('#area').selectOption('phoenix');
  await settle(frame);
  await save(frame);
  const before = await settle(frame);
  expect(before.featureCount).toBeGreaterThan(0);
  expect(before.layerKind).toBe('feature');
  await frame.evaluate(() => { performance.mark('phoenix-live-demo'); });

  log.source.length = 0;
  log.external.length = 0;
  await context.setOffline(true);
  await expect.poll(() => frame.evaluate(() => navigator.onLine)).toBe(false);
  await frame.locator('#unseen').click();
  const after = await settle(frame);
  expect(after.zoom).toBeGreaterThan(before.zoom);
  expect(after.center.longitude).toBeGreaterThan(before.center.longitude);
  expect(await frame.evaluate(() => performance.getEntriesByName('phoenix-live-demo').length)).toBe(1);

  await expect(frame.locator('.street-labels span').first()).toBeVisible();
  const parks = await frame.evaluate(async revision => {
    const resource = await fetch('/offline-data/v' + revision + '/phoenix/parks.json');
    return (await resource.json()).features.length;
  }, phoenix.revision);
  expect(parks).toBeGreaterThan(0);
  const map = frame.locator('#map');
  const screenshot = await map.screenshot({scale: 'css'});
  const roadPixels = await frame.evaluate(async image => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + image;
    await img.decode();
    const canvas = new OffscreenCanvas(img.width, img.height);
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const {data: pixels} = ctx.getImageData(0, 0, img.width, img.height);
    let count = 0;
    for (let y = 40; y < img.height - 40; y++) {
      for (let x = 60; x < img.width - 60; x++) {
        const i = (y * img.width + x) * 4;
        if (pixels[i] >= 145 && pixels[i] <= 170 && pixels[i + 1] >= 155 && pixels[i + 1] <= 180 && pixels[i + 2] >= 165 && pixels[i + 2] <= 185) {
          count++;
        }
      }
    }
    return count;
  }, screenshot.toString('base64'));
  expect(roadPixels).toBeGreaterThan(100);
  const label = await frame.locator('.street-labels span').first().boundingBox();
  expect(label).not.toBeNull();
  await page.mouse.click(label.x + label.width / 2, label.y + label.height / 2);
  await expect.poll(() => frame.evaluate(() => window.__poc.state().selected?.name),
    {timeout: 5000}).toBeTruthy();
  await expect(frame.locator('#feature')).not.toHaveText('No street selected');
  expect(log.source).toEqual([]);
  expect(log.external).toEqual([]);
  await info.attach('phoenix-live-offline', {body: screenshot, contentType: 'image/png'});
  const phoenixRequests = [];
  page.on('request', request => {
    if (/\/(?:offline-data|source)\/v\d+\/phoenix\/(?:features|parks)\.json$/.test(new URL(request.url()).pathname)) {
      phoenixRequests.push(request.url());
    }
  });
  const navigation = await page.reload();
  expect(navigation?.fromServiceWorker()).toBe(true);
  await expect(iframe).toBeVisible();
  const reloaded = await (await iframe.elementHandle()).contentFrame();
  await ready(reloaded);
  const reopened = await settle(reloaded);
  expect(reopened.area).toBe('phoenix');
  expect(reopened.revision).toBe(phoenix.revision);
  expect(reopened.downloaded).toBe(true);
  expect(reopened.featureCount).toBe(before.featureCount);
  expect(reopened.network).toBe(false);
  expect(phoenixRequests).toEqual([]);
  await expect(reloaded.locator('.street-labels span').first()).toBeVisible();
  expect(log.source).toEqual([]);
  expect(log.external).toEqual([]);
  await info.attach('phoenix-offline-reload', {
    body: await reloaded.locator('#map').screenshot(), contentType: 'image/png'
  });
  await info.attach('phoenix-network-log', {body: JSON.stringify(log.responses, null, 2), contentType: 'application/json'});
});

test('Phoenix offline pins persist across offline reload and sync when back online', async ({page, context, request}) => {
  test.setTimeout(360000);
  test.skip(!(await request.get('/source/v' + phoenix.revision + '/phoenix/manifest.json')).ok(), 'Prepare real data: node tools/prepare-phoenix.mjs');
  expect((await request.get('/flutter/')).ok(), 'Build the Flutter Web shell first').toBe(true);

  await page.goto('/flutter/');
  const iframe = page.locator('iframe[title="Esri offline map module"]');
  await expect(iframe).toBeVisible({timeout: 120000});
  const frame = await (await iframe.elementHandle()).contentFrame();
  await ready(frame, 215000);
  await frame.locator('#area').selectOption('phoenix');
  await settle(frame);
  await save(frame);

  // Disconnect and create a pin offline
  await context.setOffline(true);
  await expect.poll(() => frame.evaluate(() => navigator.onLine)).toBe(false);
  await frame.locator('#add-pin-mode').click();
  const mapBox = await frame.locator('#map').boundingBox();
  expect(mapBox).not.toBeNull();
  await page.mouse.click(mapBox.x + mapBox.width / 2, mapBox.y + mapBox.height / 2);
  await expect(frame.locator('#pin-form')).toBeVisible();
  await frame.locator('#pin-title').fill('Hydrant check');
  await frame.locator('#pin-note').fill('Valve inspected offline');
  await frame.locator('#pin-save').click();

  await expect(frame.locator('#sync-status')).toContainText('1 pin saved · 1 pending sync');
  await expect(frame.locator('#pin-list')).toContainText('Hydrant check');
  await expect(frame.locator('#pin-list')).toContainText('Pending');
  await expect(frame.locator('#sync-pins')).toBeDisabled();

  // Reload while still offline and confirm pin persists from IndexedDB
  await page.reload();
  await expect(iframe).toBeVisible();
  const reloaded = await (await iframe.elementHandle()).contentFrame();
  await ready(reloaded);
  await settle(reloaded);
  await expect(reloaded.locator('#sync-status')).toContainText('1 pin saved · 1 pending sync');
  await expect(reloaded.locator('#pin-list')).toContainText('Hydrant check');

  // Reconnect and sync pending edits to the local server
  await context.setOffline(false);
  await expect.poll(() => reloaded.evaluate(() => navigator.onLine)).toBe(true);
  await expect(reloaded.locator('#sync-pins')).toBeEnabled();
  await reloaded.locator('#sync-pins').click();
  await expect(reloaded.locator('#sync-status')).toContainText('1 pin saved · 0 pending sync');
  await expect(reloaded.locator('#pin-list')).toContainText('Synced');

  const serverRes = await request.get('/api/pins?area=phoenix');
  expect(serverRes.ok()).toBe(true);
  const serverData = await serverRes.json();
  expect(serverData.pins.some(p => p.title === 'Hydrant check' && p.note === 'Valve inspected offline')).toBe(true);
});
