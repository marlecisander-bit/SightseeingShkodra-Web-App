import { headers } from 'next/headers';
import { publicTours } from '@/modules/content/tours';
import { PublicLocaleProvider, PublicText } from '@/components/public/public-locale';
import { publicLocale, publicLocaleHeader } from '@/modules/content/public-locales/routing';
import {SeasonalAnnouncement} from '@/components/public/seasonal-announcement';
import {seasonalActive} from '@/modules/content/seasonal-announcement';
import {activePublicOffer} from '@/modules/booking/products';
import {getBookableProducts} from '@/modules/booking/products-server';
import { PublicAnalytics } from "@/components/public/analytics";
import {getCurrentMeetingPoint} from "@/modules/booking/meeting-point-server";
import { BookingProvider, Header } from "@/components/public/booking";
import { Footer } from "@/components/public/ui";
import "./public.css";
import { getPublicShellContent } from "@/modules/content/website-server";
import {whatsappLink} from '@/modules/content/whatsapp';
import {CheckoutChrome} from "@/components/public/checkout-chrome";
import {WhatsAppContact} from '@/components/public/whatsapp-contact';

import {getPublicReviewSettings} from "@/modules/content/reviews-server";

export default async function PublicLayout({
  children,
  booking,
}: {
  children: React.ReactNode;
  booking: React.ReactNode;
}) {
  const locale = publicLocale((await headers()).get(publicLocaleHeader));
  const [content,reviews,currentMeetingPoint,products] = await Promise.all([getPublicShellContent(),getPublicReviewSettings(),getCurrentMeetingPoint(),getBookableProducts().catch(()=>[])]);
  const season = products.some(product=>product.seasonRouteVersion);
  const primary = season ? activePublicOffer(products) : products.find(p=>p.slug===process.env.PUBLIC_HOMEPAGE_PRODUCT_SLUG);
  return (
    <PublicLocaleProvider initial={locale}><div className="public-site">
      <BookingProvider products={products} product={primary} content={content} currentMeetingPoint={currentMeetingPoint}>
        <a className="p-skip" href="#main-content">
          <PublicText text={"Skip to content"}/>
        </a>
        <SeasonalAnnouncement content={season?{"seasonal.enabled":"false"}:content} initialActive={!season&&seasonalActive(content)}><Header content={content} showTours={publicTours(products).length > 0} /></SeasonalAnnouncement>
        <PublicAnalytics enabled={process.env.GA4_ENABLED === "true" && process.env.APP_ENV === "production" && process.env.VERCEL_ENV !== "preview" && ["https://sightseeingshkodra.app","https://www.sightseeingshkodra.com"].includes(process.env.NEXT_PUBLIC_SITE_URL ?? "")}>
        {children}
        {booking}
        <CheckoutChrome><Footer content={content} googleReviewsUrl={reviews.google_reviews_url} /></CheckoutChrome>
        </PublicAnalytics>
        <WhatsAppContact excludePaths={["/route","/book","/booking/manage"]} href={whatsappLink(content)} label={content['whatsapp.label']??''} desktop={content['whatsapp.desktop']==='true'} mobile={content['whatsapp.mobile']==='true'}/>
      </BookingProvider>
    </div></PublicLocaleProvider>
  );
}
