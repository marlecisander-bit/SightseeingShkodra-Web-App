'use server';

import {redirect} from 'next/navigation';
import {revalidatePath} from 'next/cache';
import {withOperatorService} from '@/modules/identity/operator-service';
import {validProductId} from '@/modules/booking/products';
import {readPublicMap} from '@/modules/tracking/public-map-server';
import {mapForPublicOffer} from '@/modules/tracking/published-map';

export async function saveDraft(operator: string, form: FormData) {
  const name = form.get('name');
  const date = form.get('activates_at');
  const version = Number(form.get('version'));
  const selected = form.getAll('offers').filter(value => value !== '');
  if (typeof name !== 'string' || !name.trim() || name.length>120 ||
    typeof date !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(date) ||
    !Number.isSafeInteger(version) || version<=0 || !selected.length || selected.length>30) {
    return {error:'Enter a season name, exact local activation time, published route version and offers.'};
  }
  const offers: Record<string,string> = {};
  for (const value of selected) {
    const [product,schedule] = typeof value==='string' ? value.split(':') : [];
    if (!validProductId(product) || !validProductId(schedule) || offers[product]) return {error:'Check the selected offers.'};
    offers[product]=schedule;
  }
  let id: string | null;
  try {
    id=await withOperatorService(operator,'operator.manage',async(client,context)=>{
      if (context.operatorId !== process.env.PUBLIC_OPERATOR_ID) throw Error();
      const [products,schedules,map] = await Promise.all([
        client.from('products').select('id,slug,inventory_product_id').eq('operator_id',context.operatorId)
          .in('id',Object.keys(offers)).eq('status','published').eq('type','van_tour'),
        client.from('service_schedules').select('id,product_id').eq('operator_id',context.operatorId)
          .in('id',Object.values(offers)).eq('status','active'),
        readPublicMap(undefined,false,version,false),
      ]);
      if (products.error || schedules.error || products.data.length !== Object.keys(offers).length ||
          !products.data.every(product =>
            schedules.data.some(schedule => schedule.id === offers[product.id] &&
              schedule.product_id === (product.inventory_product_id ?? product.id)) &&
            mapForPublicOffer(map?.map,product.slug,true)?.points.some(point => point.kind === 'stop'))) {
        return null;
      }
      const {data,error}=await client.rpc('save_season_draft_v1',{
        p_operator:context.operatorId,p_actor:context.staffProfileId,p_name:name,
        p_local_start:date,p_route:version,p_offers:offers,
      });
      if(error || !validProductId(data)) throw Error();
      return data;
    });
  } catch { return {error:'Draft could not be saved. Check the activation time and your access.'}; }
  if (!id) return {error:'Choose a published route and active schedules that match the selected products.'};
  redirect(`/admin/${operator}/seasons?draft=${id}`);
}

export async function activateDraft(operator: string, id: string, form: FormData) {
  if (!validProductId(id) || form.get('confirm')!=='yes') return {error:'Confirm activation of this draft.'};
  try {
    await withOperatorService(operator,'operator.manage',async(client,context)=>{
      const {data:plan,error}=await client.from('season_plans').select('route_version,offers')
        .eq('operator_id',context.operatorId).eq('id',id).single();
      if(error || !plan) throw Error();
      if(context.operatorId!==process.env.PUBLIC_OPERATOR_ID) throw Error();
      const {data:offers,error:productError}=await client.from('products').select('id,slug')
        .eq('operator_id',context.operatorId).in('id',Object.keys(plan.offers)).eq('status','published');
      const map=await readPublicMap(undefined,false,plan.route_version);
      if(productError || offers.length!==Object.keys(plan.offers).length ||
        !offers.every(offer=>{
          const itinerary=mapForPublicOffer(map?.map,offer.slug,true);
          return itinerary?.state==='ready' && itinerary.points.some(point=>point.kind==='stop');
        })) throw Error();
      const {error:activationError}=await client.rpc('activate_season_plan_v1',{
        p_operator:context.operatorId,p_actor:context.staffProfileId,p_plan:id,p_verified_route:plan.route_version,
      });
      if(activationError) throw activationError;
    });
  } catch { return {error:'Activation failed. Verify the published itinerary, schedules, open slots, exact start time and outstanding checkout holds.'}; }
  revalidatePath('/','layout');
  redirect(`/admin/${operator}/seasons`);
}
