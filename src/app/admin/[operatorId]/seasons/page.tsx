import {redirect} from 'next/navigation';

export default async function SeasonPlansPage({params}:{params:Promise<{operatorId:string}>}){
 const {operatorId}=await params;
 redirect(`/admin/${encodeURIComponent(operatorId)}/products`);
}
