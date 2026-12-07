'use client';

import {useState} from 'react';

export function BookingCopyReference({reference}:{reference:string}){
 const [status,setStatus]=useState('');
 return <>
  <button type="button" onClick={async()=>{
   try{
    await navigator.clipboard.writeText(reference);
    setStatus('Booking reference copied.');
   }catch{setStatus('Copy the reference from the booking header.');}
  }}>Copy booking reference</button>
  <span role="status">{status}</span>
 </>;
}
