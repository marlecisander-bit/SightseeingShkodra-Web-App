import Link from 'next/link';
import {redirect} from 'next/navigation';
import {withOperatorService} from '@/modules/identity/operator-service';
import {activePublicOffer,type BookableProduct,validProductId,reservationLabel} from '@/modules/booking/products';
import {getWebsitePublication} from '@/modules/content/website-server';
import {emptyHomepage} from '@/modules/content/homepage';
import {HomepageView} from '@/components/public/homepage-view';
import {BookingProvider} from '@/components/public/booking';
import {ProductBookingCards} from '@/components/public/product-booking-cards';
import {RouteExplorer} from '@/components/public/route-explorer';
import {routePublicStatus} from '@/modules/tracking/route-status';
import {FaqPage} from '@/components/public/faq-page';
import {readPublicMap} from '@/modules/tracking/public-map-server';
import {mapForPublicOffer} from '@/modules/tracking/published-map';
import {routeItinerary} from '@/modules/tracking/route-itinerary';
import {MutationForm} from '../../mutation-form';
import {SubmitButton} from '../../submit-button';
import {saveDraft,activateDraft} from './actions';
import '../../../(public)/public.css';

type Plan = {id:string;name:string;activates_at:string;activated_at:string|null;retired_at:string|null;route_version:number;offers:Record<string,string>};

export default async function Seasons({params,searchParams}:{
  params:Promise<{operatorId:string}>;
  searchParams:Promise<{draft?:string}>;
}) {
  const {operatorId}=await params;
  const {draft}=await searchParams;
  const data=await withOperatorService(operatorId,'operator.manage',async(client,context)=>{
    const [plans,products,schedules,directory]=await Promise.all([
      client.from('season_plans').select('*').eq('operator_id',context.operatorId).order('created_at',{ascending:false}).limit(50),
      client.from('products').select('id,title,slug,inclusions,inventory_product_id').eq('operator_id',context.operatorId).eq('status','published').eq('type','van_tour'),
      client.from('service_schedules').select('id,product_id,start_date,end_date,departure_times').eq('operator_id',context.operatorId).eq('status','active'),
      client.rpc('read_public_products_v1',{p_operator:context.operatorId}),
    ]);
    if (plans.error||products.error||schedules.error||directory.error) throw Error();
    return {plans:plans.data as Plan[],products:products.data,schedules:schedules.data,directory:directory.data as BookableProduct[]};
  }).catch(()=>null);
  if (!data) redirect('/admin');

  const root=`/admin/${operatorId}`;
  const selection=validProductId(draft)?data.plans.find(plan=>plan.id===draft):undefined;
  const published=operatorId===process.env.PUBLIC_OPERATOR_ID;
  const [website,tracking]=selection&&published ? await Promise.all([
    getWebsitePublication(),readPublicMap(undefined,false,selection.route_version),
  ]) : [null,null];
  const products=selection ? data.directory.map(product=>({
    ...product,active:!!selection.offers[product.id],primary:product.slug===process.env.PUBLIC_HOMEPAGE_PRODUCT_SLUG,
    seasonRouteVersion:selection.offers[product.id]?selection.route_version:null,
  })) : [];
  const active=activePublicOffer(products);
  const stops=routeItinerary(null,mapForPublicOffer(tracking?.map,active?.slug,true),[]).stops;
  const exactTime = new Intl.DateTimeFormat('en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Tirane'});
  return <div className="public-site p-container p-section">
    <Link href={root+'/products'}>Products</Link>
    <h1>Season plans</h1>
    <p>Activation is an owner action at or after the exact Europe/Tirane start time. Reopening estimates are displayed through product availability.</p>
    <MutationForm action={saveDraft.bind(null,operatorId)}>
      <label>Season name<input name="name" required maxLength={120}/></label>
      <label>Earliest activation in Europe/Tirane<input name="activates_at" type="datetime-local" required/></label>
      <label>Published map version<input name="version" type="number" min={1} max={Number.MAX_SAFE_INTEGER} required/></label>
      <fieldset><legend>Offers and schedules</legend>{data.products.map(product=>{
        const schedule=data.schedules.find(item=>item.product_id===(product.inventory_product_id??product.id));
        return schedule&&<label key={product.id}><input type="checkbox" name="offers" value={`${product.id}:${schedule.id}`}/>
          {product.title} · {schedule.start_date} to {schedule.end_date}</label>;
      })}</fieldset>
      <SubmitButton>Save draft and preview</SubmitButton>
    </MutationForm>
    <h2>Saved plans</h2>
    <ul>{data.plans.map(plan=><li key={plan.id}><Link href={`${root}/seasons?draft=${plan.id}`}>{plan.name}</Link>
      {' · '}{plan.retired_at?'Archived':plan.activated_at?'Active':'Draft'} · {exactTime.format(new Date(plan.activates_at))}</li>)}</ul>
    {selection&&<section aria-label="Selected season">
      <h2>{selection.name}</h2>
      <p>{stops.length?`Published itinerary ${selection.route_version} loaded`:'Selected itinerary is unavailable.'}</p>
      {!selection.activated_at && <MutationForm action={activateDraft.bind(null,operatorId,selection.id)}>
        <label><input type="checkbox" name="confirm" value="yes" required/>Confirm season activation</label>
        <SubmitButton disabled={!stops.length}>Activate season</SubmitButton>
      </MutationForm>}
      {website?.published && <BookingProvider preview content={website.content} products={products}>
        <details><summary>Homepage</summary><HomepageView preview home={emptyHomepage('empty')} content={website.content} products={products}/></details>
        <details><summary>Booking</summary><ProductBookingCards products={products} content={website.content} preview/><ul>{products.filter(p=>p.active).map(product=>{
          const schedule=data.schedules.find(item=>item.id===selection.offers[product.id]);
          return <li key={product.id}>{product.title} · {reservationLabel(product)} · {schedule?.start_date} to {schedule?.end_date}
            {schedule?.departure_times?.map((slot:{time:string})=>` · ${slot.time}`)}</li>;
        })}</ul></details>
        <details><summary>Map itinerary</summary>
          <div style={{height:460,display:'flex'}}>
            <BookingProvider preview products={products} content={website.content}>
              <RouteExplorer staticMap requireAssignedRoute routeProductSlug={active?.slug}
                planner={{date:'',title:active?.title??'Season map',times:null,fares:[],stops:null}}
                places={[]} initialMap={tracking?.map} initialStatus={routePublicStatus(null)}
                fallbackStops={null} meeting={null} content={website.content}/>
            </BookingProvider>
          </div>
          <ol>{stops.map(stop=><li key={stop.id}>{stop.name}</li>)}</ol>
        </details>
        <details><summary>FAQ</summary><FaqPage content={website.content} products={products}
          inclusions={data.products.find(product=>product.id===active?.id)?.inclusions??null}/></details>
      </BookingProvider>}
    </section>}
  </div>;
}
