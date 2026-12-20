import { Button } from "@/components/ui/button";
import Link from 'next/link';
import Image from 'next/image';
import { redirect } from 'next/navigation';
import { createSessionClient } from '../../modules/identity/supabase-server';
import { adminLandingSection } from '@/modules/identity/admin-navigation';
import { isStaffRole } from '../../modules/identity/roles';
import { signOut } from '../auth/actions';
import styles from './admin.module.css';
export default async function AdminHome({searchParams}:{searchParams:Promise<{switch?:string}>}) {
  const client = await createSessionClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) redirect('/auth/sign-in');
  const { data, error } = await client.from('staff_profiles').select('operator_id,role').eq('auth_user_id', user.id).eq('is_active', true);
  const memberships = new Map((data ?? []).flatMap(row =>
    isStaffRole(row.role) ? [[row.operator_id, row.role] as const] : []
  ));
  const { data: operators } = memberships.size ? await client.from('operators').select('id,name').in('id', [...memberships.keys()]) : { data: [] };
  if (!error && memberships.size===1 && operators?.length===1 && (await searchParams).switch!=='1') {
    const operator=operators[0];
    const role=memberships.get(operator.id);
    if (role) redirect(`/admin/${encodeURIComponent(operator.id)}/${adminLandingSection(role)}`);
  }
  return <main className={styles.shell}><header className={styles.header}><Link className={styles.adminBrand} href="/admin"><Image src="/brand/logo-color.svg" alt="Sightseeing Shkodra" width={170} height={51} unoptimized/><span>Administration</span></Link><form action={signOut}><Button>Sign out</Button></form></header>
    <div className={styles.standaloneContent}><h1>Choose your workspace</h1>
      {error ? <p role="alert">Couldn’t load workspaces. Please try again.</p> : <ul className={styles.list}>{(operators ?? []).flatMap(operator => {
        const role = memberships.get(operator.id);
        return role ? [<li key={operator.id}><Link href={`/admin/${encodeURIComponent(operator.id)}/${adminLandingSection(role)}`}>{operator.name}</Link></li>] : [];
      })}</ul>}
      {!error && !operators?.length && <p>No workspace assigned. Contact your administrator.</p>}</div></main>;
}
