'use client';
import {useState, type ReactNode} from 'react';
import {MutationForm, useMutationPending, type MutationFailure} from './mutation-form';
import {SubmitButton} from './submit-button';

function DateInput({date,changed}:{date:string;changed:(value:string)=>void}) {
  const pending=useMutationPending();
  return <>
    <label>Service date<input type="date" name="date" defaultValue={date} required min="2000-01-01" max="9999-12-31"
      onChange={event=>{
        const input=event.currentTarget;
        changed(input.value);
        if(input.validity.valid && input.value) input.form?.requestSubmit();
      }}/></label>
    <SubmitButton variant="secondary">Load departures</SubmitButton>
    {pending&&<p role="status">Loading departures…</p>}
  </>;
}

export function BookingDate({date,action,children}:{date:string;action:(form:FormData)=>Promise<MutationFailure|void>;children:ReactNode}) {
  const [choice,setChoice]=useState(date);
  return <>
    <MutationForm action={action}><DateInput date={date} changed={setChoice}/></MutationForm>
    <fieldset disabled={choice!==date} hidden={choice!==date} style={{border:0,padding:0,margin:0,minWidth:0}}>
      {children}
    </fieldset>
  </>;
}
