import {redirect} from 'next/navigation';
import type {SectionProps} from '../../../section-access';

export default async function Page({params}:SectionProps){
 const {operatorId}=await params;
 redirect(`/admin/${encodeURIComponent(operatorId)}/more`);
}
