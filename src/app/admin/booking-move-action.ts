"use server";
import { withOperatorService } from "@/modules/identity/operator-service";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";

export async function moveStaffBooking(operatorId:string, bookingId:string, version:number, total:number, filters:string, form:FormData) {
  try {
    const departure = form.get('departure');
    const request = form.get('request_id');
    if (form.get('confirm') !== 'yes' || typeof departure !== 'string' || typeof request !== 'string') throw Error();
    await withOperatorService(operatorId,'bookings.create',async(client, context)=>{
      const {error}=await client.rpc('move_staff_booking_v1',{
        p_operator:context.operatorId,p_actor:context.staffProfileId,p_booking:bookingId,
        p_departure:departure,p_version:version,p_expected_total:total,p_request:request,
      });
      if(error) throw error;
    });
  } catch {
    return {error:'The move could not be completed. Check that the new departure has enough seats and the same fare, then refresh the booking before retrying.'};
  }
  const path = `/admin/${encodeURIComponent(operatorId)}/bookings`;
  revalidatePath(`/admin/${encodeURIComponent(operatorId)}`,'layout');
  const params=new URLSearchParams(filters);
  params.set('booking',bookingId);
  params.set('result','moved');
  redirect(`${path}?${params}`);
}
