import Link from 'next/link';
import type {ComponentProps, ReactNode} from 'react';
import {Button} from '@/components/ui/button';
import styles from './admin-controls.module.css';

export type AdminAction = 'primary' | 'secondary' | 'quiet' | 'danger-outline' | 'danger';

export function AdminButton({variant = 'primary', ...props}: ComponentProps<'button'> & {variant?: AdminAction}) {
 return <Button type="button" {...props} size="sm" data-control-action={variant}/>;
}

export function AdminActionLink({variant = 'secondary', ...props}: ComponentProps<typeof Link> & {variant?: AdminAction}) {
 return <Link prefetch={false} {...props} data-control-action={variant}/>;
}

export function AdminButtonGroup({children, align = 'start'}: {children: ReactNode; align?: 'start' | 'end' | 'fill'}) {
 return <div className={styles.group} data-align={align}>{children}</div>;
}
