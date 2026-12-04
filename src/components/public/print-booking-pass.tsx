"use client";

export function PrintBookingPass({label="Print or save ticket as PDF"}:{label?:string}={}) {
 return <button type="button" className="p-button p-ticket-print" onClick={()=>window.print()}>{label}</button>;
}
