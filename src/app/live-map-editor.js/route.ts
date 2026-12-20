import {readFile} from 'node:fs/promises';
import {join} from 'node:path';
import {editorScripts} from '@/modules/tracking/workspace-template';

// Package the existing geometry, GPS and editing modules once at build time.
// A mount owns its DOM, mutable tool state and timers. No runtime code evaluation.
export const dynamic='force-static';
export async function GET(){
 const scripts=await Promise.all(editorScripts.map(path=>readFile(join(process.cwd(),'public',path),'utf8')));
 return new Response(`window.mountShkodraEditor=function(window,document,L,fetch,EventSource,setTimeout,clearTimeout,setInterval,clearInterval,requestAnimationFrame,MutationObserver){
 ${scripts.join('\n;\n')}
 };\n`,{headers:{'Content-Type':'application/javascript; charset=utf-8','X-Content-Type-Options':'nosniff','Cache-Control':'public,max-age=0,must-revalidate'}});
}
