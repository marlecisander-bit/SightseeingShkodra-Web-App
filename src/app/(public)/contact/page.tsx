import { ActionCard, ActionCardGrid } from '@/components/public/action-card';
import { VisitorGuidance } from '@/components/public/visitor-guidance';
import { PublicText } from '@/components/public/public-locale';
import { localizedMetadata } from '@/modules/content/public-locales/metadata';
import { pageMetadata } from '@/modules/content/seo';

const title = 'Contact Sightseeing Shkodra';
const description = 'Email us about a tour or an existing booking. Please leave payment details out of your message.';
const email = 'sightseeingshkodra@gmail.com';

export function generateMetadata() {
  return localizedMetadata(pageMetadata('/contact', title, description));
}

export default function Contact() {
  return <main id="main-content" className="p-subpage p-container p-contact-page">
    <p className="p-eyebrow">Sightseeing Shkodra</p>
    <h1><PublicText text="Contact us" /></h1>
    <p className="p-lead"><PublicText text={description} /></p>
    <ActionCard href={`mailto:${email}`} icon="mail" label={email}/>
    <h2><PublicText text="Booking help" /></h2>
    <ActionCardGrid>
      <ActionCard href="/faq" icon="help" label={<PublicText text="Frequently asked questions"/>}/>
      <ActionCard href="/booking/manage" icon="ticket" highlight label={<PublicText text="Manage your booking"/>}/>
    </ActionCardGrid>
    {<VisitorGuidance page="contact" />}
  </main>;
}
