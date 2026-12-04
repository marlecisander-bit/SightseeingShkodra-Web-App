'use client';

import { useEffect, useRef, type ReactNode } from 'react';
import { AdminDialog } from '../../../admin-dialog';

export function TrackingSignInDialog({ autoOpen, children }: { autoOpen: boolean; children: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (autoOpen && element && !element.open) element.showModal();
  }, [autoOpen]);

  return <>
    <button type="button" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
      Sign in to Live Map
    </button>
    <AdminDialog
      dialogRef={dialog}
      title="Sign in to Live Map"
      description="Use your existing Live Map account."
      size="small"
      actions={<button type="button" onClick={() => dialog.current?.close()}>Close</button>}
    >
      {children}
    </AdminDialog>
  </>;
}
