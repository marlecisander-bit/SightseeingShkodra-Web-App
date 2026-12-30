/** Business identity only; boarding points are not asserted to be business addresses. */
export function businessStructuredData(origin:string,content:Record<string,string>){
 return {'@context':'https://schema.org','@type':'Organization','@id':origin+'/#organization',name:content['footer.business']||'Sightseeing Shkodra',url:origin+'/',areaServed:{'@type':'City',name:'Shkodër',containedInPlace:{'@type':'Country',name:'Albania'}},logo:origin+'/brand/logo-color.svg',sameAs:['instagram','facebook'].map(key=>content['footer.social.'+key]).filter(url=>{try{const parsed=new URL(url);return parsed.protocol==='https:'&&!parsed.username&&!parsed.password;}catch{return false;}})};
}

export function homepageGraph(origin:string,content:Record<string,string>,locale:string){
 const business=businessStructuredData(origin,content);
 const url=locale==='en'?origin+'/':origin+'/'+locale;
 const site={'@type':'WebSite','@id':origin+'/#website',url:origin+'/',name:business.name,
  publisher:{'@id':business['@id']}};
 const page={'@type':'WebPage','@id':url+'#webpage',url,inLanguage:locale,
  isPartOf:{'@id':site['@id']},about:{'@id':business['@id']}};
 return {'@context':'https://schema.org','@graph':[business,site,page]};
}
