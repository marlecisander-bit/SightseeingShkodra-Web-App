import {requirePermission} from '@/modules/identity/require-permission';
import {redirect} from 'next/navigation';

// Preserve existing bookmarks without rendering another application.
export async function GET(request:Request,{params}:{params:Promise<{operatorId:string}>}){
 const {operatorId}=await params;
 await requirePermission(operatorId,'tracking.manage');
 const search=new URL(request.url).searchParams;
 const query=new URLSearchParams();
 if(search.get('view')==='routes')query.set('view','routes');
 const route=search.get('route');
 if(route&&/^[1-9]\d*$/.test(route))query.set('route',route);
 redirect('/admin/'+encodeURIComponent(operatorId)+'/live-map'+(query.size?'?'+query:''));
}
