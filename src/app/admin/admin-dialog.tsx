'use client';

import {useId, useRef, type ReactNode, type Ref} from 'react';
import {SubmitButton} from './submit-button';
import {MutationForm,type MutationFailure} from './mutation-form';
import {AdminButton,AdminButtonGroup} from './admin-controls';
import styles from './admin-dialog.module.css';

export function AdminDialog({dialogRef, title, description, size = 'standard', mobile = 'sheet', actions, onCancel, form = false, children}: {
 dialogRef: Ref<HTMLDialogElement>; title: string; description?: string;
 size?: 'small' | 'standard' | 'wide'; mobile?: 'sheet' | 'screen';
 actions?: ReactNode; onCancel?: () => void; form?: boolean; children?: ReactNode;
}) {
 const id=useId();
 return <dialog ref={dialogRef} className={styles.dialog} data-size={size} data-mobile={mobile}
  aria-labelledby={id} aria-describedby={description ? id+'-description' : undefined}
  onCancel={onCancel ? event=>{event.preventDefault();onCancel();} : undefined}>
  <header className={styles.heading}><h2 id={id}>{title}</h2></header>
  <div className={form ? styles.formBody : styles.body}>
   {description&&<p id={id+'-description'}>{description}</p>}
   {children}
  </div>
  {actions&&<footer className={styles.footer}>{actions}</footer>}
 </dialog>;
}

export function AdminFormDialog({label, title = label, size = 'standard', action, submitLabel, successMessage, children}: {
 label:string; title?:string; size?:'standard'|'wide';
 action:(data:FormData)=>Promise<MutationFailure|void>; submitLabel:string; successMessage?:string; children:ReactNode;
}) {
 const dialog=useRef<HTMLDialogElement>(null);
 const back=useRef<HTMLButtonElement>(null);
 function open() {
  dialog.current?.showModal();
  back.current?.focus({preventScroll:true});
 }
 return <>
  <AdminButton variant="secondary" aria-haspopup="dialog" onClick={open}>{label}</AdminButton>
  <AdminDialog dialogRef={dialog} title={title} size={size} mobile="screen" form>
   <MutationForm action={action} className={styles.form} successMessage={successMessage} footer={
    <footer className={styles.footer}><AdminButtonGroup align="end">
     <AdminButton variant="secondary" ref={back} onClick={()=>dialog.current?.close()}>Close</AdminButton>
     <SubmitButton variant="primary">{submitLabel}</SubmitButton>
    </AdminButtonGroup></footer>
   }>
    {children}
   </MutationForm>
  </AdminDialog>
 </>;
}
