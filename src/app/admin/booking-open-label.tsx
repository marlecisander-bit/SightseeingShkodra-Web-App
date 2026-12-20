'use client';
import {useLinkStatus} from 'next/link';
export function BookingOpenLabel(){
 const {pending}=useLinkStatus();
 return <span role="status">{pending?'Opening…':'View booking'}</span>;
}
