import {notFound} from 'next/navigation';
import {DeletionPreview} from './preview';

export default function Page(){
 const releasePreview=process.env.VERCEL_ENV==='preview'
  &&process.env.VERCEL_GIT_COMMIT_REF==='preview/admin-booking-details-20261207';
 if(process.env.NODE_ENV!=='development'&&!releasePreview)notFound();
 return <DeletionPreview/>;
}
