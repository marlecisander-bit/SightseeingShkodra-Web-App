"use client";

export function PrintBookingPass() {
 return <button type="button" className="p-button p-ticket-print" onClick={()=>window.print()}>Print or save ticket as PDF</button>;
}
