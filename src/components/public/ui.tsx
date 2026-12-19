import { PublicText } from '@/components/public/public-locale';
import { ButtonContent } from "@/components/ui/button";
import Image, {getImageProps} from "next/image";
import {preload} from "react-dom";
import { PublicBookingLink as Link } from "./booking";
import { BrandLogo } from "./brand-logo";
import { HomeLink } from "./home-link";
import type { ComponentProps, ReactNode } from "react";
import { safeSocialUrl, footerDefaults, initialWebsiteContent, type WebsiteContent } from "@/modules/content/website-schema";

export function ActionLink({
  children,
  className = "",
  ...props
}: ComponentProps<typeof Link>) {
  return (
    <Link className={`p-button ${className}`} {...props}>
      <ButtonContent>{children}</ButtonContent>
    </Link>
  );
}
export function SectionHeading({
  eyebrow,
  title,
  children,
}: {
  eyebrow: string;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="p-section-heading">
      <div>
        <p className="p-eyebrow"><PublicText text={eyebrow}/></p>
        <h2>{title.replaceAll("\\n", "\n")}</h2>
      </div>
      {children && <div className="p-heading-copy">{children}</div>}
    </div>
  );
}
export function preloadMedia(src:string, alt:string, sizes?:string, quality?:number) {
    const image = getImageProps({src,alt,fill:true,quality,sizes:sizes ?? "(max-width: 700px) 100vw, 50vw",
      unoptimized:src.startsWith("https://") && !/^https:\/\/[^/]+\.supabase\.co\/storage\/v1\/object\/public\/website-media\/[^?]+$/.test(src)}).props;
    preload(image.src,{as:'image',imageSrcSet:image.srcSet,imageSizes:image.sizes,fetchPriority:'high'});
}

export function Media({
  src,
  alt,
  hero = false,
  priority = false,
  className = "",
  mobileSrc,
  sizes,
  quality,
}: {
  src: string;
  alt: string;
  hero?: boolean;
  priority?: boolean;
  className?: string;
  mobileSrc?: string;
  sizes?: string;
  quality?: number;
}) {
  // The first experience can be the mobile LCP instead of the background.
  // Share Next's exact candidates so the head hint and img reuse one request.
  if (priority && !mobileSrc) {
    preloadMedia(src, alt, sizes, quality);
  }
  return (
    <div className={`p-media ${className}`}>
      {mobileSrc ? (
        <picture>
          <source media="(max-width: 700px)" srcSet={mobileSrc} />
          {/* Uploaded images retain their original quality; picture selects one source. */}
          <img src={src} alt={alt} fetchPriority={hero ? "high" : "auto"} loading={hero ? "eager" : "lazy"} style={{ position: "absolute", width: "100%", height: "100%", objectFit: "cover" }} />
        </picture>
      ) : (
      <Image
        src={src}
        alt={alt}
        fill
        quality={quality}
        sizes={sizes ?? (hero ? "100vw" : "(max-width: 700px) 100vw, 50vw")}
        preload={hero}
        fetchPriority={priority?"high":undefined}
        loading={priority?"eager":undefined}
        unoptimized={src.startsWith("https://") && !/^https:\/\/[^/]+\.supabase\.co\/storage\/v1\/object\/public\/website-media\/[^?]+$/.test(src)}
        style={{ objectFit: "cover" }}
      />
      )}
    </div>
  );
}
export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="p-field">
      <span><PublicText text={label}/></span>
      {children}
    </label>
  );
}
export function Footer({ content = initialWebsiteContent, googleReviewsUrl = '' }: { content?: WebsiteContent; googleReviewsUrl?:string|null; }) {
 const c={...footerDefaults,...content};
 const socials=[['instagram','Instagram',c['footer.social.instagram']],['facebook','Facebook',c['footer.social.facebook']],['getyourguide','GetYourGuide',c['footer.social.getYourGuide']],['tripadvisor','Tripadvisor',c['footer.social.tripadvisor']],['google','Google Reviews',googleReviewsUrl??'']].filter(([, ,url])=>url&&safeSocialUrl(url));
  return (
    <>
      <footer className="p-global-footer" data-floating-obstacle>
       <div className="p-footer-inner">
         <HomeLink className="p-footer-logo" aria-label="Sightseeing Shkodra homepage"><BrandLogo /></HomeLink>
         {socials.length>0&&<div className="p-footer-social" aria-label="Social and review platforms">{socials.map(([id,label,url])=><a key={id} href={url} aria-label={label} title={label} target="_blank" rel="noopener noreferrer"><Image src={'/brand/social/'+id+'.svg'} alt="" width={32} height={32} unoptimized className={id==='getyourguide'?'p-social-wide':undefined}/></a>)}</div>}
         <Link prefetch={false} className="ss-button p-footer-staff" href="/admin"><ButtonContent><PublicText text={"Staff Login"}/></ButtonContent></Link>
         <p className="p-footer-identity"><span>© <PublicText text={c['footer.year']}/> <PublicText text={c['footer.business']}/></span><span><PublicText text={"VAT: "}/><PublicText text={c['footer.vat']}/></span></p>
         <nav className="p-footer-legal" aria-label="Legal"><Link prefetch={false} href="/contact"><PublicText text="Contact us"/></Link><Link prefetch={false} href="/privacy-policy"><PublicText text={"Privacy Policy"}/></Link><Link prefetch={false} href="/terms-and-conditions"><PublicText text={"Terms & Conditions"}/></Link></nav>
       </div>
      </footer>
    </>
  );
}
