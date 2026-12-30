export const MIN=12,MAX=15;
export const areas={west:{bounds:[31.16,29.96,31.24,30.04],center:[31.20,30],unseen:[31.225,30.025],name:'West district'},east:{bounds:[31.26,29.96,31.34,30.04],center:[31.30,30],unseen:[31.325,30.025],name:'East district'}};
export const phoenix = {bounds: [-112.083, 33.443, -112.062, 33.459], center: [-112.076, 33.448], unseen: [-112.065, 33.456], name: 'Downtown Phoenix', revision: 2, minZoom: 14, maxZoom: 17};
export function tileXY(lon,lat,z){let n=2**z;return [Math.floor((lon+180)/360*n),Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*n)];}
export function tilesFor(bounds,min=MIN,max=MAX){const tiles=[];for(let z=min;z<=max;z++){const [l,t]=tileXY(bounds[0],bounds[3],z),[r,b]=tileXY(bounds[2],bounds[1],z);for(let y=t-1;y<=b+1;y++)for(let x=l-1;x<=r+1;x++)tiles.push({z,x,y});}return tiles;}
export function packagePaths(area){if(!areas[area])throw Error('Unknown area');const list=['features.json','vector/metadata.json','vector/style.json'];for(const {z,x,y} of tilesFor(areas[area].bounds))list.push(`raster/${z}/${y}/${x}.png`,`vector/${z}/${y}/${x}.pbf`);return list;}
