import {createHash} from 'node:crypto';
import {mkdir, writeFile} from 'node:fs/promises';
import {phoenix} from '../src/areas.mjs';

const streets = 'https://maps.phoenix.gov/pub/rest/services/Public/STR_StreetCenterline/MapServer/0';
const parks = 'https://maps.phoenix.gov/pub/rest/services/Public/ParksOpenData/MapServer/10';

async function extract(service, geometryType, nameField, geometryKey) {
  const params = new URLSearchParams({
    where: '1=1',
    geometry: phoenix.bounds.join(','),
    geometryType: 'esriGeometryEnvelope',
    spatialRel: 'esriSpatialRelIntersects',
    inSR: '4326',
    outSR: '4326',
    outFields: 'OBJECTID,' + nameField,
    returnGeometry: 'true',
    f: 'json'
  });
  const response = await fetch(service + '/query?' + params, {signal: AbortSignal.timeout(45000)});
  if (!response.ok) throw Error('Phoenix ArcGIS service returned HTTP ' + response.status + ': ' + service);
  const data = await response.json();
  if (data.error || data.exceededTransferLimit || data.geometryType !== geometryType ||
      data.spatialReference?.wkid !== 4326 || !data.features?.length) {
    throw Error('Invalid or incomplete extract from ' + service + ': ' + JSON.stringify(data.error ?? {}));
  }

  const ids = new Set();
  return data.features.map(({attributes, geometry}) => {
    const id = attributes?.OBJECTID;
    if (!Number.isSafeInteger(id) || ids.has(id) || !geometry?.[geometryKey]?.length) {
      throw Error('Invalid or duplicate Phoenix record: ' + id);
    }
    ids.add(id);
    return {
      attributes: {OBJECTID: id, name: attributes[nameField]?.trim() || ''},
      geometry: {[geometryKey]: geometry[geometryKey], spatialReference: {wkid: 4326}}
    };
  });
}

const [features, parkFeatures] = await Promise.all([
  extract(streets, 'esriGeometryPolyline', 'ANNAME', 'paths'),
  extract(parks, 'esriGeometryPolygon', 'PROPERTY_NAME', 'rings')
]);
const revision = phoenix.revision;
const path = 'fixtures/v' + revision + '/phoenix';
const resources = {
  'features.json': {source: streets, attribution: 'City of Phoenix / STR-GIS', features},
  'parks.json': {source: parks, attribution: 'City of Phoenix Parks and Recreation', features: parkFeatures}
};
const files = [];
await mkdir(path, {recursive: true});
for (const [name, data] of Object.entries(resources)) {
  const bytes = Buffer.from(JSON.stringify(data));
  await writeFile(path + '/' + name, bytes);
  files.push({path: name, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex')});
}
const manifest = {area: 'phoenix', revision, bounds: phoenix.bounds, minZoom: phoenix.minZoom, maxZoom: phoenix.maxZoom, files};
await writeFile(path + '/manifest.json', JSON.stringify(manifest));
console.log('Prepared ' + features.length + ' Phoenix street segments and ' + parkFeatures.length + ' park boundaries.');
