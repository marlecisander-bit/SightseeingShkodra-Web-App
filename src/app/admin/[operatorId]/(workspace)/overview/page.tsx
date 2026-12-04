import {redirect} from 'next/navigation';
import {adminLandingSection} from '@/modules/identity/admin-navigation';
import {AuthorizationError} from '@/modules/identity/authorization';
import {requirePermission} from '@/modules/identity/require-permission';
import type {SectionProps} from '../../../section-access';

export default async function Page({params}: SectionProps) {
 const {operatorId} = await params;
 let context;
 try {
  context = await requirePermission(operatorId, 'catalog.read');
 } catch (error) {
  if (error instanceof AuthorizationError) redirect('/admin');
  throw error;
 }
 redirect(`/admin/${encodeURIComponent(context.operatorId)}/${adminLandingSection(context.role)}`);
}
