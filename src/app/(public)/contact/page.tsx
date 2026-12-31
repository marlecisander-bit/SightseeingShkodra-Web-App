import { VisitorGuidance } from '@/components/public/visitor-guidance';
import { PublicLink, PublicText } from '@/components/public/public-locale';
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
    <p className="p-section-nav"><a style={{overflowWrap:'anywhere',minWidth:0}} href={`mailto:${email}`}>{email}</a></p>
    <h2><PublicText text="Booking help" /></h2>
    <p className="p-section-nav"><PublicLink href="/faq"><PublicText text="Frequently asked questions" /></PublicLink></p>
    <PublicLink className="p-button" href="/booking/manage"><PublicText text="Manage your booking" /></PublicLink>
    {<VisitorGuidance page="contact" />}
  </main>;
}
