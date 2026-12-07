'use client';

import {useRef} from 'react';
import {AdminDialog} from './admin-dialog';
import {AdminButton,AdminButtonGroup} from './admin-controls';
import {MutationForm,type MutationFailure} from './mutation-form';
import {SubmitButton} from './submit-button';

export function BookingDeletionForm({reference,name,departure,seats,passengers,financial,action}:{
 reference:string;name:string;departure:string;seats:number;passengers:number;financial:boolean;
 action:(form:FormData)=>Promise<MutationFailure|void>;
}){
 const dialog=useRef<HTMLDialogElement>(null);
 const keep=useRef<HTMLButtonElement>(null);
 const warning=`This booking will be permanently deleted. ${seats>0?'Any occupied seats will be released. ':''}This action cannot be undone.`;
 return <>
  <AdminButton variant="danger-outline" aria-haspopup="dialog" onClick={()=>{
   dialog.current?.showModal();
   keep.current?.focus();
  }}>Delete permanently</AdminButton>
  <AdminDialog dialogRef={dialog} size="small" title="Delete this booking?" description={warning}
   onCancel={()=>{if(!dialog.current?.querySelector('form[aria-busy="true"]'))dialog.current?.close();}}>
   <p><strong>{name}</strong> · {reference}</p>
   <p>{departure} · {passengers} {passengers===1?'passenger':'passengers'}</p>
   {financial&&<p>Payment and refund records are kept. Deleting this booking does not issue a refund.</p>}
   <MutationForm action={action}>
    <input type="hidden" name="confirm" value="yes"/>
    <AdminButtonGroup align="end">
     <AdminButton ref={keep} variant="secondary" onClick={()=>dialog.current?.close()}>Keep booking</AdminButton>
     <SubmitButton variant="danger">Delete permanently</SubmitButton>
    </AdminButtonGroup>
   </MutationForm>
  </AdminDialog>
 </>;
}
