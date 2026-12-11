"use client";

import { PublicText } from '@/components/public/public-locale';
import { useState } from "react";
import { downloadTicketPdf } from "./ticket-pdf";

export function DownloadBookingPass() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  return <>
    <button type="button" className="p-button p-button-booking" disabled={busy}
      onClick={async event => {
        const ticket = event.currentTarget.closest<HTMLElement>(".p-compact-boarding-pass");
        if (!ticket) return;
        setBusy(true);
        setError(false);
        try { await downloadTicketPdf(ticket); }
        catch { setError(true); }
        finally { setBusy(false); }
      }}><PublicText text={busy ? "Preparing PDF…" : "Download PDF"}/></button>
    {error && <small role="status"><PublicText text={"PDF unavailable. You can still screenshot this ticket."}/></small>}
  </>;
}
