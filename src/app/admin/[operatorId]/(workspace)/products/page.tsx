import {AdminActionLink,AdminButtonGroup} from '../../../admin-controls';
import {ProductAvailabilityForm} from '../../../product-availability-form';
import Link from 'next/link';
import {ProductSetupChecklist} from '../../../product-setup-checklist';
import Image from 'next/image';
import {AdminSectionContext} from '../../../admin-workspace-context';
import {sectionAccess,type SectionProps} from '../../../section-access';
import {withOperatorService} from '@/modules/identity/operator-service';
import {hasPermission} from '@/modules/identity/roles';
import {productDraft,productWebsiteState,type WorkspaceProduct} from '@/modules/booking/product-workspace';
import type {PassengerCategories} from '@/modules/booking/passengers';
import {ProductDetailsForm} from '../../../product-details-form';
import {ProductBookingSettings} from '../../../product-booking-settings';
import {ScheduleEditor,type ServiceSchedule} from '../../../schedule-editor';
import {StandardPricing} from '../../../operations-calendar';
import {MutationForm} from '../../../mutation-form';
import {CalendarPanel} from '../../../calendar-panel';
import {TrackingHoursForm} from '../../../tracking-hours-form';
import {AdminFormDialog} from '../../../admin-dialog';
import {SubmitButton} from '../../../submit-button';
import {saveProductWorkspace,moveProduct} from '../../../products-actions';
import styles from '../../../products.module.css';
export default async function Page(props:SectionProps){
 const context=await sectionAccess('products',props),search=await props.searchParams,root=`/admin/${context.operatorId}/products`;
 const canTrack=hasPermission(context.role,'tracking.manage');
 if(search.tab==='tracking-hours'&&canTrack){
  return <div className={styles.workspace}><AdminSectionContext identity={context}/><Link href={root}>← All products</Link><TrackingHoursForm operatorId={context.operatorId} saved={search.result==='hours-saved'}/></div>;
 }
 const data=await withOperatorService(context.operatorId,'catalog.read',async client=>{
  const [p,s,v,sup]=await Promise.all([client.from('products').select('*').eq('operator_id',context.operatorId).order('display_order').order('title').order('id').limit(100),client.from('service_schedules').select('*').eq('operator_id',context.operatorId).limit(100),client.from('vehicles').select('id,name').eq('operator_id',context.operatorId).limit(100),client.from('suppliers').select('id,name').eq('operator_id',context.operatorId).limit(100)]);
  if(p.error||s.error||v.error||sup.error)return null;
  const products=p.data as WorkspaceProduct[];
  const details=await Promise.all(products.map(async product=>{const [blockers,categories]=await Promise.all([client.rpc('product_publish_blockers_v1',{p_operator:context.operatorId,p_product:product.id}),client.rpc('passenger_categories_v1',{p_product:product.id})]);if(blockers.error||categories.error)throw Error('Product setup unavailable');return {product,blockers:blockers.data as string[],categories:categories.data as PassengerCategories};}));
  return {details,schedules:s.data as ServiceSchedule[],vehicles:v.data.map(v=>({id:v.id,label:v.name})),suppliers:sup.data};
 }).catch(()=>null);
 if(!data)return <p role="alert">Products are temporarily unavailable. Refresh the page or contact support.</p>;
 const selected=data.details.find(d=>d.product.id===search.product),tab=['details','prices','schedule','website'].includes(search.tab??'')?search.tab!:'details';
 const scheduleQuery=new URLSearchParams({tab:'schedule'});
 if(search.date)scheduleQuery.set('date',search.date);
 if(search.fromBookings==='1')scheduleQuery.set('fromBookings','1');
 const edit=hasPermission(context.role,'catalog.manage'),content=hasPermission(context.role,'content.draft'),publish=hasPermission(context.role,'content.publish');
 return <div className={styles.workspace} data-products-workspace><AdminSectionContext identity={context}/><header className={styles.header}><div><h1>{selected?productDraft(selected.product).title:'Products'}</h1><p>{selected?'Everything for this experience, in one place.':'Create, configure and publish your bookable experiences.'}</p></div><AdminButtonGroup>{!selected&&canTrack&&<AdminActionLink href={`${root}?tab=tracking-hours`}>Live Map operating hours</AdminActionLink>}{selected ? <Link prefetch={false} href={root}>← All products</Link> : edit && (
  <AdminFormDialog label="Add product" title="Add a product"
    action={saveProductWorkspace.bind(null,context.operatorId,null)} submitLabel="Create product">
   <p>New products start as drafts.</p>
   <input type="hidden" name="operation" value="create"/>
   <label>Product name<input name="title" required maxLength={200}/></label>
  </AdminFormDialog>
 )}</AdminButtonGroup></header>
 {search.result&&<p role="status">{search.result==='publish'?'Product published on the homepage.':search.result==='pause'?'Sales paused. Existing bookings are preserved.':search.result==='create'?'Product created as a draft. Complete its setup below.':'Changes saved.'}</p>}
 {!selected?<><div className={styles.grid}>{data.details.map(({product:p,blockers,categories},index)=>{const draft=productDraft(p),state=productWebsiteState(p,blockers),source=data.details.find(d=>d.product.id===p.inventory_product_id)?.product;return <article key={p.id} className={styles.card}>{draft.card.image?<Image unoptimized className={styles.photo} src={draft.card.image} alt={draft.card.alt} width={500} height={280}/>:<div className={styles.placeholder}>Add a product photo</div>}<span className={styles.status} data-warning={state!=='Published on homepage'}>{p.slug===process.env.PUBLIC_HOMEPAGE_PRODUCT_SLUG&&p.status==='published'&&!p.card_published?'Published existing ticket':state}</span><p>Public position {index+1} · {p.active===false?"Inactive":"Active"}</p><h2>{draft.title}</h2><p>{categories.adult.price===null?'Set passenger prices':`From ${new Intl.NumberFormat('en-IE',{style:'currency',currency:'EUR'}).format(categories.adult.price/100)} per adult`}</p><p className={styles.meta}>{p.seat_reservation_mode==='whole_day'?'Whole-day reservation':`${p.reservation_minutes} minute reservation`} · {source?`Shared with ${source.title}`:data.schedules.some(s=>s.product_id===p.id)?'Own van schedule':'Schedule not set'}</p>{blockers.length>0&&<p className={styles.meta}>{blockers.length} setup {blockers.length===1?'step':'steps'} remaining</p>}<div className={`${styles.actions} ${styles.productActions}`} aria-label={`Actions for ${draft.title}`}><Link prefetch={false} className={styles.button} href={`${root}?product=${p.id}`}>Manage</Link>{hasPermission(context.role,'departures.manage')&&p.type==='van_tour'&&<AdminActionLink href={`${root}?product=${p.id}&${scheduleQuery}`}>Schedule &amp; hours</AdminActionLink>}{edit&&<>
 {[-1,1].map(direction=>{const neighbor=data.details[index+direction]?.product;return neighbor?<MutationForm key={direction} action={moveProduct.bind(null,context.operatorId,p.id,neighbor.id,p.updated_at,neighbor.updated_at)}><SubmitButton>{direction===-1?'Move up':'Move down'}</SubmitButton></MutationForm>:<button key={direction} type="button" disabled>{direction===-1?'Move up':'Move down'}</button>;})}</>}</div></article>;})}</div></>:<>
 <div className={styles.toolbar}><span className={styles.status}>{productWebsiteState(selected.product,selected.blockers)}</span><div className={styles.actions}><AdminActionLink href={`${root}?product=${selected.product.id}&tab=website`}>Homepage placement & publication</AdminActionLink></div></div>
<details className={styles.setupHelp}><summary>Product setup{selected.blockers.length?` · ${selected.blockers.length} steps remaining`:' · Complete'}</summary><ProductSetupChecklist root={root} productId={selected.product.id} blockers={selected.blockers}/></details>
 {selected.product.slug===process.env.PUBLIC_HOMEPAGE_PRODUCT_SLUG&&!selected.product.card_published&&<p>The existing Daily Ticket remains on the homepage using the current hero photo. Complete its product photo and placement here to manage future publication from Products.</p>}
 <nav className={styles.tabs} aria-label="Product editor">{[['details','Details'],['prices','Prices'],['schedule','Schedule & hours'],['website','Website']].map(([id,label])=><Link prefetch={false} key={id} aria-current={tab===id?'page':undefined} href={`${root}?product=${selected.product.id}&tab=${id}`}>{label}</Link>)}</nav>
 {tab==='details'&&<details className={styles.availability} id="sales-availability" open={search.view==='sales'}><summary>Sales availability · {selected.product.active===false?'Paused':'Enabled'}</summary>{edit&&<ProductAvailabilityForm operatorId={context.operatorId} id={selected.product.id} stamp={selected.product.updated_at} active={selected.product.active} message={selected.product.unavailable_message} presentation={selected.product.availability_presentation} previewCard={{title:productDraft(selected.product).title,...productDraft(selected.product).card}}/>}</details>}
 <section id={tab==='schedule'?'usual-schedule':undefined} className={styles.panel} key={selected.product.updated_at+tab}>
 {(tab==='details'||tab==='website')&&(content?<ProductDetailsForm operatorId={context.operatorId} id={selected.product.id} stamp={selected.product.updated_at} draft={productDraft(selected.product)} suppliers={data.suppliers} website={tab==='website'} canPublish={publish}/>:<p>You can view this product. Website edits require content permissions.</p>)}
 {tab==='prices'&&<><h2>Passenger prices</h2><p>These prices apply to new reservations when saved. Draft publication controls your product’s name, photo and introduction; existing bookings keep their agreed prices.</p>{hasPermission(context.role,'pricing.manage')?<StandardPricing operatorId={context.operatorId} productId={selected.product.id} stamp={selected.product.updated_at} categories={selected.categories}/>:<p>Price changes require commercial permissions.</p>}<Link prefetch={false} href={`${root}?product=${selected.product.id}&tab=schedule#operating-calendar`}>Open the operating calendar for date-specific changes</Link></>}
 {tab==='schedule'&&<><h2>Schedule &amp; hours</h2>{edit&&<Link prefetch={false} href={`${root}?product=${selected.product.id}&tab=details&view=sales#sales-availability`}>Manage product sales availability</Link>}<p>Operational settings take effect when saved, and apply to new reservations. All offers sharing a schedule use the same van capacity.</p>{edit&&<ProductBookingSettings operatorId={context.operatorId} product={selected.product} sources={data.details.map(d=>d.product).filter(p=>p.type==='van_tour'&&p.status==='published'&&!p.inventory_product_id&&data.schedules.some(s=>s.product_id===p.id&&s.status==='active'))} workspace/>}{selected.product.inventory_product_id?<p>Uses <strong>{data.details.find(d=>d.product.id===selected.product.inventory_product_id)?.product.title}</strong>. <Link prefetch={false} href={`${root}?product=${selected.product.inventory_product_id}&tab=schedule`}>Manage the shared schedule</Link>. Do not add a second schedule.</p>:hasPermission(context.role,'schedule.manage')&&<ScheduleEditor operatorId={context.operatorId} schedule={data.schedules.find(s=>s.product_id===selected.product.id)} products={[{id:selected.product.id,label:selected.product.title}]} vehicles={data.vehicles} workspaceProduct={selected.product.id}/>}
 {selected.product.type==='van_tour'&&hasPermission(context.role,'departures.manage')&&
  <section id="operating-calendar"><CalendarPanel operatorId={context.operatorId} date={search.date} schedule={search.schedule} productScope={selected.product.inventory_product_id??selected.product.id} fromBookings={search.fromBookings}/></section>}
 {canTrack&&selected.product.type==='van_tour'&&<p><Link href={`${root}?tab=tracking-hours`}>Manage shared Live Map operating hours</Link></p>}
 </>}
 </section></>}
 </div>;
}
