'use client';

import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { usePathname } from 'next/navigation';
import { PublicLanguageSelector, PublicLink as Link, PublicText, usePublicCopy } from './public-locale';
import { localizedPath, splitPublicPath } from '@/modules/content/public-locales/routing';
import { activeNavigation, publicNavigation } from '@/modules/content/navigation';
import { visibleWebsiteLink, homepageVisible, initialWebsiteContent, type WebsiteContent } from '@/modules/content/website-schema';
import { BrandLogo } from './brand-logo';
import { ActionIconGraphic, actionIconForPath } from './action-card';

/** Keep link styling and direct/new-tab access; ordinary booking activation opens the shared dialog. */
export function PublicBookingLink({ href, onClick, ...props }: ComponentProps<typeof Link>) {
  const booking = href === "/book";
  return <Link {...props} className={`${props.className ?? ""}${booking && props.className?.includes("p-button") ? " p-button-booking" : ""}`} href={href} onClick={onClick}/>;
}

function HeaderLink({prefetch, ...props}: ComponentProps<typeof Link>) {
  const [intent, setIntent] = useState(false);
  const warm = () => setIntent(true);
  return <PublicBookingLink {...props} prefetch={intent ? prefetch ?? null : false}
    onPointerEnter={warm} onFocus={warm} />;
}

export function Header({ content: c = initialWebsiteContent, showTours=false, previewPathname }: { showTours?: boolean; content?: WebsiteContent; previewPathname?:string }) {
  const publicT = usePublicCopy();
  const currentPathname = usePathname();
  const { locale, path } = splitPublicPath(currentPathname);
  const pathname = previewPathname ?? path;
  const inBooking = pathname === "/book" || pathname.startsWith("/booking/");
  const [heroVisible, setHeroVisible] = useState(true);
  const [hash, setHash] = useState("");
  const headerRef = useRef<HTMLElement>(null);
  const [mobileHeadlineCovered,setMobileHeadlineCovered]=useState(false);
  const scrolled = pathname !== "/" || !heroVisible || mobileHeadlineCovered;
  const items = publicNavigation(c);
  if (showTours && !items.some(item => item.href === '/tours')) items.splice(1, 0, {href:'/tours',label:'Tours'});
  const links = items.map(item=>item.href);
  const active = activeNavigation(pathname,hash,links);
  const [menu, setMenu] = useState(false);
  const menuToggle = useRef<HTMLButtonElement>(null);
  const navigation = useRef<HTMLElement>(null);
  useEffect(() => {
    if (!menu) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    navigation.current?.querySelector<HTMLAnchorElement>("a")?.focus();
    const desktop = window.matchMedia("(min-width:1101px)");
    const closeOnDesktop = () => { if (desktop.matches) setMenu(false); };
    desktop.addEventListener("change", closeOnDesktop);
    return () => {
      document.body.style.overflow = previousOverflow;
      desktop.removeEventListener("change", closeOnDesktop);
    };
  }, [menu]);
  const returnHome = useRef(false);
  useEffect(() => {
    if (pathname === "/" && returnHome.current) {
      returnHome.current = false;
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  }, [pathname]);
  useEffect(() => {
    const updateHash = () => setHash(window.location.hash);
    updateHash();window.addEventListener('hashchange',updateHash);window.addEventListener('popstate',updateHash);
    const hero = pathname === '/' ? document.getElementById('home-hero') : null;

    let observer: IntersectionObserver | undefined;
    let headerResize: ResizeObserver | undefined;
    if(pathname === '/' && hero){
      let measuredHeight = -1;
      const observeHero = () => {
        const headerHeight=headerRef.current?.getBoundingClientRect().height??76;
        if (headerHeight === measuredHeight) return;
        measuredHeight = headerHeight;
        observer?.disconnect();
        observer=new IntersectionObserver(entries=>{
          for(const entry of entries){
            if(entry.target===hero)setHeroVisible(entry.isIntersecting && entry.intersectionRatio > 0.2);

          }
        },{rootMargin:'-'+headerHeight+'px 0px 0px 0px',threshold:[0,0.2]});
        observer.observe(hero);

      };
      observeHero();
      // Breakpoints and safe areas can change the fixed header's actual height.
      headerResize = new ResizeObserver(observeHero);
      if (headerRef.current) headerResize.observe(headerRef.current);
    }
    return ()=>{observer?.disconnect();headerResize?.disconnect();window.removeEventListener('hashchange',updateHash);window.removeEventListener('popstate',updateHash);};
  }, [pathname]);
  useEffect(() => {
    const hero = pathname === '/' ? document.getElementById('home-hero') : null;
    const header = headerRef.current;
    if (!hero || !header) return;
    let frame = 0;
    const measure = () => {
      frame = 0;
      const height = header.getBoundingClientRect().height;
      hero.style.setProperty('--hero-header-offset', `${height}px`);
      // The announcement occupies normal flow above the photo, not another viewport.
      const ribbon = header.closest('[data-seasonal-announcement]');
      hero.style.setProperty('--hero-seasonal-height', `${ribbon?.getBoundingClientRect().height ?? 0}px`);
      const heading = hero.querySelector('h1');
      setMobileHeadlineCovered(window.matchMedia('(max-width:900px)').matches && !!heading && heading.getBoundingClientRect().top < height);
    };
    const queue = () => { if (!frame) frame = requestAnimationFrame(measure); };
    const resize = new ResizeObserver(queue);
    resize.observe(header);
    const ribbon = header.closest('[data-seasonal-announcement]');
    if (ribbon) resize.observe(ribbon);
    window.addEventListener('scroll',queue,{passive:true});
    window.addEventListener('resize',queue);
    measure();
    return () => { resize.disconnect();cancelAnimationFrame(frame);window.removeEventListener('scroll',queue);window.removeEventListener('resize',queue); };
  },[pathname]);
  if (inBooking) return <header className="p-ticket-header">
    <Link href="/" data-checkout-back><PublicText text={"Back"}/></Link>
    <Link href="/" aria-label={publicT("Sightseeing Shkodra homepage")} data-checkout-back><BrandLogo light/></Link>
    <span className="p-ticket-language"><PublicLanguageSelector/><Link href="/faq" target="_blank" rel="noopener noreferrer"><PublicText text={"Help"}/></Link></span>
  </header>;
  return (
    <>
      <header ref={headerRef}
        className={`p-header ${pathname === "/" ? "p-header-home" : ""} ${pathname !== "/" || !homepageVisible(c, "hero") || scrolled || menu ? "p-header-solid" : ""}`}
        onKeyDown={(event) => {
          if (event.key === "Tab" && menu) {
            const controls = Array.from(headerRef.current?.querySelectorAll<HTMLElement>('a, button') ?? []).filter(node => node.getClientRects().length && getComputedStyle(node).visibility !== "hidden");
            const first = controls[0], last = controls[controls.length - 1];
            if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
            else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
          }
          if (event.key === "Escape" && menu) {
            setMenu(false);
            menuToggle.current?.focus();
          }
        }}
      >
        <div className="p-header-inner">
        <HeaderLink prefetch={pathname === "/route" ? false : undefined} className="p-wordmark" href="/" scroll aria-label={publicT("Go to Sightseeing Shkodra homepage")} onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          setMenu(false);
          if (pathname === "/") {
            event.preventDefault();
            window.history.replaceState(window.history.state, "", localizedPath("/", locale));
            setHash("");
            window.scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" });
          } else returnHome.current = true;
        }}>
          <BrandLogo light />
        </HeaderLink>

        <nav
          ref={navigation}
          id="public-navigation"
          className={menu ? "p-navigation is-open" : "p-navigation"}
          aria-label={publicT("Main navigation")}
        >
          {links.map((href,i)=>visibleWebsiteLink(href,c) ? <HeaderLink prefetch={pathname === "/route" ? false : undefined} key={i} href={href} aria-current={active===i ? (href.includes("#") ? "location" : "page") : undefined} onClick={()=>{if(menu)menuToggle.current?.focus();setMenu(false);setHash(href.includes("#")?"#"+href.split("#")[1]:"");}}><span className="p-nav-icon"><ActionIconGraphic name={actionIconForPath(href)}/></span><span className="p-nav-label"><PublicText text={items[i].label}/></span><span className="p-nav-arrow"><ActionIconGraphic name="arrow"/></span></HeaderLink> : null)}
          {inBooking && <Link className="p-menu-back" href="/" onClick={() => setMenu(false)}><PublicText text={"Back to website"}/></Link>}
        </nav>
        <PublicLanguageSelector fallback={<span className="p-language" title="More languages coming soon">EN</span>} />
        {inBooking && <Link className="p-header-back" href="/"><PublicText text={"Back to website"}/></Link>}
        <button
          ref={menuToggle}
          className="p-menu-toggle"
          aria-expanded={menu}
          aria-controls="public-navigation"
          aria-label={menu ? "Close menu" : "Open menu"}
          onClick={() => setMenu(!menu)}
        >
          <span aria-hidden="true">{menu ? "×" : "☰"}</span>
        </button>
        </div>
      </header>
      {menu && <button type="button" className="p-menu-backdrop" tabIndex={-1} aria-label={publicT("Close navigation backdrop")} onClick={() => { setMenu(false); menuToggle.current?.focus(); }} />}
    </>
  );
}
