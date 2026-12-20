'use server';

import { redirect } from 'next/navigation';
import { trackingAdminSession } from '@/modules/tracking/admin-server';
import { trackingWeekFromForm } from '@/modules/tracking/service-hours';

export async function saveTrackingHours(operatorId: string, form: FormData) {
  const session = await trackingAdminSession(operatorId).catch(()=>null);
  if (!session?.vehicleId) return { error: 'Tracking operating hours are unavailable for this workspace.' };
  const week = trackingWeekFromForm(form);
  if (!week) return { error: 'Enter distinct opening and closing times for every selected day.' };
  const { error } = await session.client.rpc('save_vehicle_service_hours', {
    target_vehicle: session.vehicleId, hours_enabled: form.get('enabled') === 'on', hours_week: week,
  });
  if (error) return { error: 'Operating hours could not be saved.' };
  if (form.get('returnTo')==='live-map') redirect(`/admin/${encodeURIComponent(operatorId)}/live-map?view=hours&result=hours-saved`);
  redirect(`/admin/${encodeURIComponent(operatorId)}/products?tab=tracking-hours&result=hours-saved`);
}
