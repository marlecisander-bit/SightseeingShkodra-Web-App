// Read-only public evidence. No cookies, analytics execution or booking requests.
import { readFile } from 'node:fs/promises';
const previous = process.argv[2] ? JSON.parse(await readFile(process.argv[2], 'utf8')) : {};
const origin = 'https://www.sightseeingshkodra.com';
const sitemap = await (await fetch(origin+'/sitemap.xml')).text();
const checks = {};
const findings = [];
for (const prefix of ['', '/it', '/de', '/es']) {
 for (const path of ['', '/explore', '/explore/bridge','/tours','/tours/panoramic-city-tour','/tours/hop-on-hop-off']) {
  const url = origin+(prefix+path || '/');
  const response = await fetch(url);
  const html = await response.text();
  const canonical = html.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
  const languages = [...html.matchAll(/<link rel="alternate" hrefLang="([^"]+)"/gi)].map(m=>m[1]);
  const data = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(m=>JSON.parse(m[1]));
  const flags = {ok:response.ok, canonical:!!canonical && new URL(canonical).href===url, sitemap:sitemap.includes('<loc>'+url+'</loc>'),
   languages:['en','it','de','es'].every(lang=>languages.includes(lang)),
   indexable:!/<meta name="robots"[^>]*noindex/i.test(html),heading:(html.match(/<h1[ >]/g)||[]).length===1};
  checks[url]={status:response.status,canonical,languages,flags,schemas:data.map(d=>d['@type']??'graph')};
  for(const key in flags) if(!flags[key]) findings.push(url+' '+key);
 }
}
const prior=previous.findings??[];
console.log(JSON.stringify({checks,findings,new:findings.filter(x=>!prior.includes(x)),
 persistent:findings.filter(x=>prior.includes(x)),resolved:prior.filter(x=>!findings.includes(x))},null,2));
