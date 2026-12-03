'use client';
import { Button } from "@/components/ui/button";
import { useFormStatus } from 'react-dom';
import type { ComponentProps } from 'react';
import {AdminButton,type AdminAction} from './admin-controls';
import { useMutationPending } from './mutation-form';
export function SubmitButton({ children, disabled, variant, ...props }: ComponentProps<'button'> & {variant?: AdminAction}) {
  const { pending: actionPending } = useFormStatus();
  const pending = useMutationPending() || actionPending;
  if (variant) return <AdminButton {...props} variant={variant} type="submit" disabled={disabled || pending} aria-busy={pending}>
    <span data-action-labels>
      <span aria-hidden={pending || undefined}>{children}</span>
      <span aria-hidden={!pending || undefined}>Please wait…</span>
    </span>
  </AdminButton>;
  return <Button {...props} type="submit" disabled={disabled || pending} aria-disabled={disabled || pending} aria-busy={pending}>
    {pending ? 'Please wait…' : children}
  </Button>;
}
