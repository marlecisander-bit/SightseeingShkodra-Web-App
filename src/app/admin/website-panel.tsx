import { requirePermission } from "@/modules/identity/require-permission";
import { hasPermission } from "@/modules/identity/roles";
import { withOperatorService } from "@/modules/identity/operator-service";

async function destinationOptions(operatorId:string) {
  return withOperatorService(operatorId,"content.manage",async client=>{
    const {data,error}=await client.from("content_pages")
      .select("slug:published_body->>slug,name:published_body->>name")
      .eq("operator_id",operatorId).eq("is_destination",true).eq("status","published")
      .not("published_body","is",null).order("destination_order").order("id").limit(500);
    if(error)throw Error("Destination links unavailable");
    return data.map(d=>({value:"/explore/"+d.slug,label:String(d.name)}));
  });
}
import Link from "next/link";
import { getWebsiteEditor } from "@/modules/content/website-server";
import { WebsiteWorkspace } from "./website-workspace";
import {getEditorReviewSettings} from "@/modules/content/reviews-server";
import {FooterGoogleEditor} from "./footer-google-editor";
export async function WebsitePanel({ operatorId }: { operatorId: string }) {
  let data;
  try { data = await Promise.all([getWebsiteEditor(operatorId),destinationOptions(operatorId),requirePermission(operatorId,"content.manage"),getEditorReviewSettings(operatorId)]); }
  catch (error) { console.error('Admin website content could not be loaded', error); return <p role="alert">Website content could not be loaded. Refresh the page or contact your administrator.</p>; }
  const [record,destinations,context,reviews]=data;
  const canPublish=hasPermission(context.role,"content.publish"), canSensitive=hasPermission(context.role,"content.sensitive");
  // A saved draft and its published copy usually share almost every field.
  const published:Record<string,string>|undefined=record.published_body?.content;
  const publishedChanges=published?Object.fromEntries(Object.entries(published)
    .filter(([key,value])=>value!==record.body.content[key])):null;
  return <WebsiteWorkspace canPublish={canPublish} canSensitive={canSensitive} destinationLinks={destinations} footerGoogleEditor={<FooterGoogleEditor operatorId={operatorId} url={reviews.google_reviews_url}/>} operatorId={operatorId} record={{...record,published_body:null}} publishedChanges={publishedChanges} destinationManager={<p>Route stops and destination guides have one editor. <Link prefetch={false} href={`/admin/${operatorId}/route-stops?view=destinations`}>Open Stops &amp; destinations</Link></p>}/>;
}
