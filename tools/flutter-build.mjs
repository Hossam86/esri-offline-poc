import {spawnSync} from 'node:child_process';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
function run(cmd,args,cwd,{shell}={}){const useShell=shell??(process.platform==='win32'&&typeof cmd==='string'&&!cmd.includes('\\')&&!cmd.includes('/'));const r=spawnSync(cmd,args,{cwd,stdio:'inherit',shell:useShell});if(r.error)throw r.error;if(r.status!==0)process.exit(r.status??1);}
const flutterName = process.platform === 'win32' ? 'flutter.bat' : 'flutter';
const localFlutter = fileURLToPath(new URL('../.local/flutter/bin/' + flutterName, import.meta.url));
const flutter = existsSync(localFlutter) ? localFlutter : 'flutter';
const options = {shell: process.platform === 'win32'};
run(flutter,['pub','get'],'flutter',options);run(flutter,['build','web','--release','--base-href','/flutter/','--pwa-strategy=none','--no-web-resources-cdn'],'flutter',options);run(process.execPath,['tools/finish-build.mjs'],'.');
