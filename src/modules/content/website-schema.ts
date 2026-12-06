import {seasonalDefaults,seasonalLabels,validateSeasonalAnnouncement} from './seasonal-announcement';
import { partnerDefaults, safePartnerDestination } from './partner-settings';
import { safeSocialUrl, safeWebsiteLink } from './website-links';
export { safeSocialUrl, safeWebsiteLink } from './website-links';
import {editorialSections,editorialDefaults} from './editorial-fields';
import {legacyFaq,parseFaq} from './faq';
import {whatsappDefaults,validateWhatsApp} from './whatsapp';
import { parseAmenities, focalPositions } from "./hero-amenities";
import { pageSections } from "./page-sections";
import { destinations } from "../public-preview/contracts";

export const bookYourDay = "Book your day";

export type WebsiteContent = Record<string, string>;
export type WebsiteField = { key: string; label: string; initial: string; kind: "text" | "image" | "link" | "position" | "amenities" | "visibility" | "external" | "legal" | "publication" | "toggle" | "phone" | "faq" | "destination"; max: number; optional?: boolean };
const field = (key: string, label: string, initial: string, kind: WebsiteField["kind"] = "text"): WebsiteField => ({ key, label, initial, kind, max: kind === "text" ? 700 : 2000 });
const f = field;
const retiredHomepageDescription = "Explore Shkodra on an approximately two-hour panorama tour with 15-minute photo stops. Winter departures at 09:00, 11:00 and 13:00. View tours and book.";
export const homepageVisibilitySections = ["hero", "intro", "route", "live", "departures", "reviews", "notebook", "final", "partners"] as const;
// Retain persisted keys; shared sections use this state across all consumers.
export function sectionVisible(content: WebsiteContent, section: string) { return content[`${section}.showOnHomepage`] !== "false"; }
export const homepageVisible = sectionVisible;
export function visibilityScope(section: string) {
 return ({hero:'on Homepage',route:'on Homepage, Route stop overview and Your day sample; Route map stays available',live:'on homepage live amenity; Route map stays available',departures:'on Route departures and the Your day timetable link; booking availability stays available',reviews:'on Homepage Guest Reviews',partners:'on Homepage partner section'} as Record<string,string>)[section] ?? 'on Homepage';
}
export function visibleWebsiteLink(link: string, content: WebsiteContent) {
  const resolved = resolveWebsiteLink(link);
  return !(resolved === "/#route" && !sectionVisible(content, "route") || (link === "/tour#timetable" || resolved === "/route#journey-departures") && !sectionVisible(content, "departures"));
}
export function unavailableWebsiteContent(): WebsiteContent {
  return { ...initialWebsiteContent, "seasonal.enabled":"false", "faq.items":"[]", ...Object.fromEntries(homepageVisibilitySections.map(id => [`${id}.showOnHomepage`, "false"])) };
}

export const footerFields: WebsiteField[] = [
 ...[['instagram','Instagram'],['facebook','Facebook'],['getYourGuide','GetYourGuide'],['tripadvisor','Tripadvisor']].map(([id,label])=>({key:'footer.social.'+id,label:label+' URL',initial:'',kind:'external' as const,max:2000,optional:true})),
 f('footer.business','Business name','Sightseeing Shkodra'),f('footer.vat','VAT number','M66526001A'),f('footer.year','Copyright year','2026'),
];
export const legalSections: {id:string;title:string;fields:WebsiteField[]}[] = [['privacy','Privacy Policy'],['terms','Terms & Conditions']].map(([id,title])=>({id:'legal'+id,title,fields:[{key:'legal.'+id+'.text',label:title+' text',initial:'',kind:'legal' as const,max:60000,optional:true},{key:'legal.'+id+'.status',label:'Publication status',initial:'unpublished',kind:'publication' as const,max:11}]}));
export const footerDefaults=Object.fromEntries([...footerFields,...legalSections.flatMap(s=>s.fields)].map(f=>[f.key,f.initial]));


export const websiteSections: {id:string;title:string;fields:WebsiteField[]}[] = [
 {id:"seasonal",title:"Seasonal Announcement",fields:Object.entries(seasonalDefaults).map(([key,initial])=>({key,initial,label:seasonalLabels[key.slice(9)],kind:key==="seasonal.enabled"?"toggle" as const:"text" as const,max:key==="seasonal.description"?1200:700}))},
 {id:'partners',title:'Our Partners',fields:[
 f('partners.eyebrow','Eyebrow',partnerDefaults['partners.eyebrow']),f('partners.title','Title',partnerDefaults['partners.title']),f('partners.description','Description',partnerDefaults['partners.description']),
 {key:'partners.ctaEnabled',label:'Show partner section button',initial:'false',kind:'toggle',max:5},
 f('partners.ctaLabel','Partner section button label',partnerDefaults['partners.ctaLabel']),
 {key:'partners.ctaUrl',label:'Partner section button destination',initial:'',kind:'destination',max:2000,optional:true},
 ]},
 {id:'whatsapp',title:'WhatsApp contact',fields:[
 {key:'whatsapp.enabled',label:'Enable WhatsApp button',initial:whatsappDefaults['whatsapp.enabled'],kind:'toggle',max:5},
 {key:'whatsapp.number',label:'WhatsApp Business number (international, with country code)',initial:'',kind:'phone',max:40,optional:true},
 {key:'whatsapp.message',label:'Default message',initial:whatsappDefaults['whatsapp.message'],kind:'text',max:700,optional:true},
 {key:'whatsapp.label',label:'Display label (optional)',initial:whatsappDefaults['whatsapp.label'],kind:'text',max:60,optional:true},
 {key:'whatsapp.desktop',label:'Show on desktop',initial:'true',kind:'toggle',max:5},
 {key:'whatsapp.mobile',label:'Show on mobile',initial:'true',kind:'toggle',max:5},
 ]},
 {id:"faq",title:"Questions & answers",fields:[f("tourPage.faqTitle","FAQ heading","A few questions, answered."),{key:"faq.items",label:"Questions",initial:JSON.stringify(legacyFaq(Object.fromEntries(pageSections.flatMap(s=>s.fields).map(f=>[f.key,f.initial])))),kind:"faq",max:230000}]},
 ...legalSections,
  ...pageSections,
  ...editorialSections,
  { id: "hero", title: "Hero", fields: [
    f("hero.eyebrow", "Eyebrow", "SHKODËR, ALBANIA · GO A LITTLE FURTHER"),
    f("hero.title", "Main heading", "Discover Shkodra."), f("hero.emphasis", "Emphasized heading", "Your way."),
    f("hero.description", "Description", "A day between the city, the castle and the lake."), f("hero.subtitle", "Second description line", "Hop on. Wander off. Make it yours."),
    f("hero.desktop", "Desktop hero image", "/images/lake.webp", "image"), f("hero.mobile", "Mobile hero image", "/images/lake.webp", "image"),
    f("hero.desktopPosition", "Desktop focal position", "center center", "position"), f("hero.mobilePosition", "Mobile focal position", "center center", "position"),
    f("hero.alt", "Hero image description", "The Buna River and Lake Shkodra stretching towards the mountains, viewed from Rozafa Castle"),
    f("hero.book", "Booking button label", bookYourDay), f("hero.track", "Map link label", "Track live"),
    f("hero.discover", "Scroll link label", "Discover your day"),
  ] },
  { id: "heroAmenities", title: "Hero amenities", fields: [{key:"hero.amenities", label:"Hero amenities", initial:"[]", kind:"amenities" as const, max:30000}] },
  { id: "intro", title: "A day with possibilities", fields: [
    f("intro.eyebrow", "Eyebrow", "A DAY WITH POSSIBILITIES"), f("intro.title", "Heading", "One ticket. One day.\nShkodra at your pace."),
    f("intro.text", "Description", "A coffee in the old town. A castle above the rivers. An unhurried afternoon by the lake. Leave space for the moments you didn’t plan."),
    f("intro.linkLabel", "Route link label", "View Route & Live Map"), f("intro.link", "Route link", "/route", "link"),
  ] },
  { id: "route", title: "The places between", fields: [
    f("route.eyebrow", "Eyebrow", "THE PLACES BETWEEN"), f("route.title", "Heading", "A route worth taking."),
    f("route.text", "Description", "Get to know the places that make Shkodra, Shkodra. Pick a destination and imagine your day."),
  ] },
  { id: "destinations", title: "Four reasons to linger", fields: [
    f("destinations.eyebrow", "Eyebrow", "FOUR REASONS TO LINGER"), f("destinations.title", "Heading", "Stay curious. Stay a little longer."),
    ...destinations.flatMap(place => [
      f(`place.${place.id}.name`, `${place.name} — name`, place.name), f(`place.${place.id}.tag`, `${place.name} — short label`, place.tag),
      f(`place.${place.id}.text`, `${place.name} — story`, place.text), f(`place.${place.id}.detail`, `${place.name} — selected destination description`, place.detail),
      f(`place.${place.id}.image`, `${place.name} — image`, place.image, "image"), f(`place.${place.id}.alt`, `${place.name} — image description`, place.alt),
      f(`place.${place.id}.link`, `${place.name} — guide link`, `/explore#${place.id}`, "link"),
    ]),
  ] },
  { id: "live", title: "Your day, without the guesswork", fields: [
    f("live.eyebrow", "Eyebrow", "YOUR DAY, WITHOUT THE GUESSWORK"), f("live.title", "Heading", "More time here."), f("live.emphasis", "Emphasized heading", "Less time waiting."),
    f("live.text", "Description", "When you’re ready for your next stop, find your van. Live tracking keeps the journey close at hand."), f("live.linkLabel", "Live map link label", "Open live map"),
  ] },
  { id: "how", title: "Keep it beautifully simple", fields: [
    f("how.eyebrow", "Eyebrow", "IT’S YOUR DAY"), f("how.title", "Heading", "Keep it beautifully simple."),
    ...[["Choose your day", "One daily ticket. Room for your own plans."], ["Hop on", "Find your boarding point and settle in."], ["Follow your curiosity", "Step off and enjoy the places you came for."], ["Find your next ride", "Check the live map and hop back on."]].flatMap(([title, text], i) => [f(`how.${i}.title`, `Step ${i + 1} title`, title), f(`how.${i}.text`, `Step ${i + 1} description`, text)]),
  ] },
  { id: "departures", title: "Today, at a glance", fields: [f("departures.eyebrow", "Eyebrow", "TODAY, AT A GLANCE"), f("departures.title", "Heading", "Where will the day take you?"), f("departures.linkLabel", "Timetable link label", "Timetable & boarding")] },
  { id: "reviews", title: "Days worth sharing", fields: [f("reviews.eyebrow", "Eyebrow", "LOVED BY OUR GUESTS"), f("reviews.title", "Heading", "Your stories belong here."), f("reviews.text", "First line", "Real experiences from people who explored Shkodra with us."), f("reviews.second", "Second line", "Until then, let the places speak for themselves.")] },
  { id: "notebook", title: "The local notebook", fields: [f("notebook.eyebrow", "Eyebrow", "THE LOCAL NOTEBOOK"), f("notebook.title", "Heading", "A little more Shkodra."), f("notebook.linkLabel", "Guide link label", "Explore the guide"),
    ...["A DAY IN THE CITY", "ABOVE IT ALL", "THE SLOW AFTERNOON"].flatMap((tag, i) => [f(`notebook.${i}.tag`, `Card ${i + 1} eyebrow`, tag), f(`notebook.${i}.title`, `Card ${i + 1} heading`, ["How would you spend a day in Shkodra?", "Make time for Rozafa.", "Meet the lake. Forget the hurry."][i]), f(`notebook.${i}.linkLabel`, `Card ${i + 1} link label`, "Take a closer look")]),
  ] },
  { id: "final", title: "Final booking invitation", fields: [f("final.eyebrow", "Eyebrow", "LESS RUSH. MORE SHKODRA."), f("final.title", "Heading", "A day you’ll"), f("final.emphasis", "Emphasized heading", "make your own."), f("final.book", "Booking button label", "Book your day"), f("final.image", "Banner image", "/images/castle.webp", "image"), f("final.alt", "Image description", "Rozafa Castle and the green landscape around Shkodra")] },
  { id: "navigation", title: "Navigation", fields: [f("nav.home", "Home link label", "Home"),
    ...[["Home", "/"], ["Route", "/#route"], ["Explore Shkodra", "/explore"], ["Live map", "/live"], ["FAQ", "/faq"]].flatMap(([label, link], i) => [f(`nav.${i}.label`, `Link ${i + 1} label`, label), f(`nav.${i}.link`, `Link ${i + 1} destination`, link, "link")]),
    f("nav.book", "Header booking button", bookYourDay), f("nav.mobileBook", "Mobile booking button", bookYourDay), f("nav.mobileMap", "Mobile map link label", "Live van"),
  ] },
  { id: "footer", title: "Footer", fields: [f("footer.line1", "Tagline first line", "A little closer to the place."), f("footer.line2", "Tagline second line", "A little more of your own pace."),
    ...[["Route & Live Map", "/route"], ["Live map", "/live"], ["Explore Shkodra", "/explore"], ["Questions & answers", "/faq"], ["Photography credits", "/credits"], ["Staff sign-in", "/admin"]].flatMap(([label, link], i) => [f(`footer.${i}.label`, `Link ${i + 1} label`, label), f(`footer.${i}.link`, `Link ${i + 1} destination`, link, "link")]),
    ...footerFields,
    f("footer.location", "Location", "Shkodër, Albania"), f("footer.language", "Language note", "English · More languages coming soon"), f("footer.contact", "Contact and legal note", "Contact and legal information before launch"),
  ] },
  { id: "seo", title: "Homepage SEO", fields: [f("seo.title", "Search title", "Shkodra Sightseeing & Panorama Tours | Sightseeing Shkodra"), f("seo.description", "Search description", "Discover Sightseeing Shkodra tours, explore the route and stops, and check current availability before booking."), f("seo.image", "Social image", "/images/lake.webp", "image"), f("seo.alt", "Social image description", "Lake Shkodra and the Buna River seen from Rozafa Castle")] },
];
for (const section of websiteSections) {
  if (homepageVisibilitySections.some(id => id === section.id)) section.fields.push(f(`${section.id}.showOnHomepage`, `Show ${visibilityScope(section.id)}`, "true", "visibility"));
}
// Retain the stored schema and historical showcase headings without offering obsolete controls.
const homepageEditorOrder = ["hero","homeRoute","route","reviews","partners"];
export const homepageEditorSections = websiteSections.filter(s => !["seasonal","heroAmenities","intro","how","live","departures","notebook","final","faq","whatsapp","destinations","navigation","footer","seo",...legalSections.map(s=>s.id),...pageSections.map(p=>p.id),...editorialSections.filter(p=>p.id!=="homeRoute").map(p=>p.id)].includes(s.id)).map(s => s.id === "hero" ? {...s,fields:s.fields.filter(f=>!["hero.description","hero.track","hero.discover","hero.book"].includes(f.key))} : s.id === "reviews" ? {...s,title:"Guest Reviews",fields:s.fields.filter(f => f.key !== "reviews.second")} : s.id === "route" ? {...s,fields:s.fields.filter(f=>f.key!=="route.text")} : s.id === "how" ? {...s,title:"How it works"} : s).sort((a,b)=>homepageEditorOrder.indexOf(a.id)-homepageEditorOrder.indexOf(b.id));
export const globalEditorSections = websiteSections.filter(s=>["seasonal","whatsapp","navigation","footer","seo",...legalSections.map(s=>s.id)].includes(s.id)).map(s=>s.id==="footer"?{...s,fields:footerFields}:s.id==="navigation"?{...s,fields:s.fields.filter(f=>!["nav.book","nav.mobileBook","nav.mobileMap"].includes(f.key))}:s.id==="seo"?{...s,fields:s.fields.filter(f=>!["seo.image","seo.alt"].includes(f.key))}:s);
export const publicPageEditorSections = [...editorialSections.filter(s=>s.id!=="homeRoute").map(s=>s.id==="editorialLabels"?{...s,fields:s.fields.filter(f=>!["labels.tour","labels.ticket","labels.faq","bookingDialog.text","bookingDialog.title"].includes(f.key))}:s.id==="routePage"?{...s,fields:[...s.fields.filter(f=>f.key!=="routePage.mapAction"),...websiteSections.find(section=>section.id==="departures")!.fields.filter(f=>f.kind==="visibility")]}:s),...pageSections.filter(s=>!["tourPage","bookPage"].includes(s.id)),websiteSections.find(s=>s.id==="faq")!];
export const editableWebsiteSections: {id:string;title:string;fields:WebsiteField[]}[] = [...homepageEditorSections, ...globalEditorSections, ...publicPageEditorSections];
export const websiteEditorGroups = {homepage:homepageEditorSections,destinations:[],pages:publicPageEditorSections,global:globalEditorSections};
export const websiteFields = [...new Map(websiteSections.flatMap(section => section.fields).map(f=>[f.key,f])).values()];
export const initialWebsiteContent: WebsiteContent = Object.fromEntries(websiteFields.map(field => [field.key, field.initial]));
// Historical /tour values stay valid for full-document saves; consumers resolve them to active routes.

export function safeWebsiteImage(value: string) {
  if (/^\/images\/[a-zA-Z0-9/_-]+\.(?:webp|png|jpg|jpeg|avif)$/.test(value)) return true;
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password && !url.hash && !url.search && url.hostname.endsWith(".supabase.co") && /^\/storage\/v1\/object\/public\/website-media\/[a-f0-9-]+\/[a-f0-9-]+\.(?:webp|png|jpg|avif)$/.test(url.pathname); } catch { return false; }
}
export function validateWebsiteContent(value: unknown): WebsiteContent {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw Error("Invalid homepage content");
  const record = { ...seasonalDefaults, ...partnerDefaults, ...editorialDefaults, "faq.items":JSON.stringify(legacyFaq(value as WebsiteContent)), ...whatsappDefaults, ...footerDefaults, ...Object.fromEntries(homepageVisibilitySections.map(id => [`${id}.showOnHomepage`, "true"])), ...value } as WebsiteContent;
  if (Object.keys(record).length !== websiteFields.length) throw Error("Invalid homepage fields");
  for (const field of websiteFields) {
    const v = record[field.key];
    if (field.kind === "visibility" && v !== "true" && v !== "false") throw Error("Invalid homepage visibility");
    if(field.kind==='external'&&!safeSocialUrl(v))throw Error('Use a valid HTTPS URL for '+field.label);
    if(field.kind==='publication'&&!['published','unpublished'].includes(v))throw Error('Invalid legal status');
    if (field.kind === "position" && !focalPositions.includes(v as typeof focalPositions[number])) throw Error("Invalid focal position");
    if (field.kind === "amenities") parseAmenities(v);
    if (field.kind === "faq") parseFaq(v);
    if (field.kind === "destination" && v && !safePartnerDestination(v)) throw Error("Use an existing internal page or HTTPS URL");
    if (field.kind === "toggle" && field.key.startsWith("partners.") && !["true","false"].includes(v)) throw Error("Invalid toggle");
    if (typeof v !== "string" || (!field.optional && !v.trim()) || v.length > field.max || (field.kind === "link" && !safeWebsiteLink(v)) || (field.kind === "image" && !safeWebsiteImage(v))) throw Error(`Check ${field.label}`);
  }
  for(const id of ['privacy','terms'])if(record['legal.'+id+'.status']==='published'&&!record['legal.'+id+'.text'].trim())throw Error('Add legal text before publishing');
  if(!/^\d{4}$/.test(record['footer.year']))throw Error('Use a four-digit copyright year');
  if (record["homeRoute.title"].replaceAll("{count}","").match(/[{}0-9]/) || record["homeRoute.title"].split("{count}").length > 2) throw Error("Use {count} once for the live count; do not enter a manual number");
  if(record["partners.ctaEnabled"]==="true" && (!record["partners.ctaLabel"].trim() || !safePartnerDestination(record["partners.ctaUrl"]))) throw Error("Configure the partner button label and destination before enabling it");
  validateWhatsApp(record);
  validateSeasonalAnnouncement(record);
  // Replace only the retired stock copy. Preserve custom SEO descriptions.
  if (record["seo.description"] === retiredHomepageDescription) {
    record["seo.description"] = initialWebsiteContent["seo.description"];
  }
  return { ...record };
}
export function websitePlaces(content: WebsiteContent) {
  return destinations.map(place => ({ ...place, ...Object.fromEntries(["name", "tag", "text", "detail", "image", "alt", "link"].map(key => [key, key === "link" ? resolveWebsiteLink(content[`place.${place.id}.${key}`]) : content[`place.${place.id}.${key}`]])) })) as Array<{id:string;name:string;tag:string;text:string;detail:string;image:string;alt:string;link:string}>;
}

// Resolve retired public destinations without changing saved editorial records.
export function retiredTourLink(link: string) { return /^\/tour\/?(?:[?#]|$)/.test(link); }
export function resolveWebsiteLink(link: string) {
  if(retiredTourLink(link)) {
    const anchor=link.split('#')[1];
    return anchor==='faq'?'/faq':anchor==='included'?'/book':anchor==='timetable'?'/route#journey-departures':'/route';
  }
  return ["/live","/#route"].includes(link) ? "/route" : link === "/#booking" ? "/book" : link === "/#destinations" ? "/explore" : link;
}
