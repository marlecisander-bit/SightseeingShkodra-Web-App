'use client';

import {useRef, type FormEvent, type ReactNode} from 'react';
import {AdminButton, AdminButtonGroup} from './admin-controls';
import {AdminDialog} from './admin-dialog';

type Submission = {form: HTMLFormElement; submitter: HTMLElement | null};

/** Review a valid submission, then pass it back through the original form. */
export function BookingConfirmation({message, children, destructive = false, size = 'small', title = 'Confirm action', confirmLabel = 'Confirm'}: {message:string; children:ReactNode; destructive?:boolean; size?:'small'|'standard'; title?:string; confirmLabel?:string}) {
 const dialog=useRef<HTMLDialogElement>(null);
 const cancelButton=useRef<HTMLButtonElement>(null);
 const pending=useRef<Submission|null>(null);
 const confirmed=useRef<HTMLFormElement|null>(null);

 function review(event:FormEvent<HTMLDivElement>) {
  const form=event.target;
  if(!(form instanceof HTMLFormElement)||confirmed.current===form||event.defaultPrevented)return;
  event.preventDefault();
  event.stopPropagation();
  if(!dialog.current||dialog.current.open)return;
  pending.current={form,submitter:(event.nativeEvent as SubmitEvent).submitter??null};
  dialog.current.showModal();
  cancelButton.current?.focus({preventScroll:true});
 }

 function dismiss() {
  pending.current=null;
  dialog.current?.close();
 }

 function confirm() {
  const submission=pending.current;
  dismiss();
  if(!submission?.form.isConnected)return;
  const {form,submitter}=submission;
  confirmed.current=form;
  try {
   form.requestSubmit(submitter?.isConnected?submitter:undefined);
  } finally {
   confirmed.current=null;
  }
 }

 return <div onSubmitCapture={review}>
  {children}
  <AdminDialog dialogRef={dialog} title={title} description={message} size={size} onCancel={dismiss}
   actions={<AdminButtonGroup align="end">
    <AdminButton variant="secondary" ref={cancelButton} onClick={dismiss}>Go back</AdminButton>
    <AdminButton variant={destructive?'danger':'primary'} onClick={confirm}>{confirmLabel}</AdminButton>
   </AdminButtonGroup>}/>
 </div>;
}
