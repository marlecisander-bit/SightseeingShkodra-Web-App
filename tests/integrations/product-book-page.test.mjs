import {beforeEach,test} from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
const product={id:'10000000-0000-4000-8000-000000000021',title:'Loop',active:true,mode:'selected_departure',minutes:120,card:{description:'Published booking introduction'}};let calls=[],directory=[];
globalThis.productPageDirectory=()=>directory;
globalThis.productPageResolve=async id=>{calls.push(id);return id===product.id?product:null;};
registerHooks({resolve(s,c,next){
 let source;
 if(s.endsWith('/public-locale'))source='export function PublicLink(){};export function PublicText(){};';
 if(s==='next/link')source='export default function Link(){}';
 if(s==='next/navigation')source="export function notFound(){throw Error('NOT_FOUND')}";
 if(s.endsWith('/booking/products-server'))source='export const resolveBookableProduct=id=>globalThis.productPageResolve(id);export const getBookableProducts=async()=>globalThis.productPageDirectory();';
 if(s.endsWith('/content/website-server'))source='export const getPublicShellContent=async()=>({});export const getWebsitePublication=async()=>({content:{},published:true});';
 if(s.endsWith('/content/sitemap-server'))source='export const isPublicTourPublished=async()=>true;';
 if(s.endsWith('/content/public-locales/metadata'))source="export const requestPublicLocale=async()=>'en';export const localizedMetadata=async value=>value;";
 if(s.endsWith('/content/seo'))source="export const editorialMetadata=()=>({});export const seoConfig=()=>({origin:'https://example.com',index:true});export const safeJsonLd=JSON.stringify;";
 if(s.endsWith('/public/booking-dialog-frame'))source='export function BookingDialogFrame(){};';
 if(s.endsWith('/public/booking'))source='export function BookingProvider(){};export function BookingFlow(){};export function BookingEntry(){};';
 if(s.endsWith('/booking/meeting-point-server'))source='export const getCurrentMeetingPoint=async()=>null;';
 if(s.endsWith('/content/tour-details-server'))source='export const getTourInclusions=async()=>({});';
 if(s.endsWith('/public/tour-summary'))source='export function TourSummary(){};';
 if(s.endsWith('/public/page-intro'))source='export function PageIntro(){};';
 return source?{url:'data:text/javascript,'+encodeURIComponent(source),shortCircuit:true}:next(s,c);
},load(url,c,next){if(url.startsWith('data:text/javascript,'))return {format:'module',source:decodeURIComponent(url.slice('data:text/javascript,'.length)),shortCircuit:true};return next(url,c);}});
const {default:Book}=await import('../../src/app/(public)/book/page.tsx');
const {default:BookingPage}=await import('../../src/app/(public)/book/booking-page.tsx');
beforeEach(()=>{calls=[];directory=[product];});
function find(node,name){if(!node||typeof node!=='object')return null;if(node.type?.name===name)return node;return [node.props?.children].flat(Infinity).map(n=>find(n,name)).find(Boolean);}
test('booking page binds the selected offer directly to its checkout',async()=>{const page=await Book({searchParams:Promise.resolve({productId:product.id})});assert.equal(find(page,'BookingProvider').props.product.id,product.id);assert.deepEqual(calls,[product.id]);assert(find(page,'BookingFlow'));assert.equal(find(page,'BookingEntry'),undefined);});
test('invalid, repeated and unavailable product selectors cannot silently book the default product',async()=>{for(const productId of ['', 'unknown', [product.id,product.id]])await assert.rejects(Book({searchParams:Promise.resolve({productId})}),/NOT_FOUND/);assert.deepEqual(calls,['unknown']);});
test('generic booking URLs open the active product without resolving an explicit selector',async()=>{const page=await Book({searchParams:Promise.resolve({})});assert.equal(find(page,'BookingProvider').props.product.id,product.id);assert(find(page,'BookingFlow'));assert.deepEqual(calls,[]);});

test('intercepted booking gives the dialog the offer title and enables the overlay layout',async()=>{
 const page=await BookingPage({overlay:true,searchParams:Promise.resolve({productId:product.id})});
 assert.equal(page.type.name,'BookingDialogFrame');
 assert.equal(page.props.title,product.title);
 assert.equal(find(page,'BookingFlow').props.overlay,true);
});

test('only the retired stock inclusion loses its duplicate stop duration', async()=>{
  const {publicInclusions}=await import('../../src/modules/content/public-inclusions.ts');
  const stock='Enjoy the sights from the comfort of our van, with optional 10-minute stops at Lake Shkodra, the Cathedral and Mesi Bridge to explore and take photos.';
  assert.doesNotMatch(publicInclusions(stock),/minute/);
  assert.equal(publicInclusions(stock+' Extra text.'),stock+' Extra text.');
});
