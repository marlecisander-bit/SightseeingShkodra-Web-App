"use client";
import type {BookableProduct} from "@/modules/booking/products";
import { analyticsSessionIdentity, trackBookingEvent } from "@/modules/analytics/browser";
import type {MeetingPoint} from "@/modules/booking/meeting-point";
import { lowestQuotedFare } from "./booking-presentation";

import { clearCheckoutSession, freshBookingSelection } from "@/modules/booking/checkout-browser-state";
import styles from "./booking-dialog.module.css";
import { passengerCount, type PassengerCounts } from "@/modules/booking/passengers";

import { PublicLanguageSelector, PublicLink as Link, PublicText, replacePublicLanguage, usePublicCopy } from "./public-locale";
import { localizedPath, splitPublicPath } from "@/modules/content/public-locales/routing";
import { activeNavigation, publicNavigation } from "@/modules/content/navigation";
import { bookYourDay, visibleWebsiteLink, homepageVisible, initialWebsiteContent, type WebsiteContent } from "@/modules/content/website-schema";
import { BrandLogo } from "./brand-logo";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
  type ComponentProps,

  type Dispatch,
  type SetStateAction,
} from "react";
import { usePathname } from "next/navigation";
import {
  type BookingSelection,
} from "@/modules/public-preview/contracts";
import { BookingPriceBreakdown, BookingDateSelector, PassengerSelector, DepartureSelector, BookingPriceIndicator } from "./booking-controls";
import dynamic from "next/dynamic";
import {MobileBookingDate,MobileTicketDate} from './mobile-booking-date';
import { useAvailability, displayMoney } from "./use-availability";

const CheckoutFlow = dynamic(
  () => import("./checkout-flow").then((module) => module.CheckoutFlow),
  { loading: () => <p role="status"><PublicText text={"Loading your booking selection..."}/></p> },
);

type BookingContextValue = {
  preview: boolean;
  content: WebsiteContent;
  product?: BookableProduct;
  currentMeetingPoint?:MeetingPoint|null;
  selection: BookingSelection;
  setSelection: Dispatch<SetStateAction<BookingSelection>>;
  open: (trigger?: HTMLElement, chooseProduct?: boolean) => void;
  products: BookableProduct[];
  close: () => void;
  reset: () => void;
  generation: number;
  availability: ReturnType<typeof useAvailability>;
};
const BookingContext = createContext<BookingContextValue | null>(null);
export function useBooking() {
  const value = useContext(BookingContext);
  if (!value) throw new Error("BookingProvider is required");
  return value;
}
export function BookingProvider({ children, content: suppliedContent, preview = false, currentMeetingPoint, product, products: suppliedProducts, initialSelection }: { children: ReactNode; content?: WebsiteContent; preview?:boolean;currentMeetingPoint?:MeetingPoint|null; product?:BookableProduct; products?:BookableProduct[];initialSelection?:BookingSelection }) {
  const parent=useContext(BookingContext);
  const products=suppliedProducts??parent?.products??[];
  const [chooseProduct,setChooseProduct]=useState(false);
  const content=suppliedContent??parent?.content??initialWebsiteContent;
  const [selection, setSelection] = useState<BookingSelection>(initialSelection??{
    productId: product?.id,
    date: "",
    guests: 1,
    departureId: "",
  });
  const [generation, setGeneration] = useState(0);
  const reset = useCallback(() => { clearCheckoutSession(product?.primary?undefined:product?.id); setSelection({...freshBookingSelection(),productId:product?.id}); setGeneration(value=>value+1); }, [product?.id,product?.primary]);
  const dialogTitle=useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const [opened, setOpened] = useState(false);
  const [confirmClose,setConfirmClose] = useState(false);
  const [dialogBusy,setDialogBusy] = useState(false);
  const [closeNotice,setCloseNotice] = useState("");
  const dialogState = useRef({dirty:false,busy:false});
  const beforeClosePrompt = useRef<HTMLElement|null>(null);
  const requestCloseRef = useRef<() => void>(()=>{});
  const historyMarker = "ssBookingDialog";
  const reportDialogState = useCallback((value:{dirty:boolean;busy:boolean})=>{
    dialogState.current=value;
    setDialogBusy(value.busy);
    if(!value.busy)setCloseNotice("");
  },[]);
  const finishClose = () => {setConfirmClose(false);dialog.current?.close();};
  const requestClose = () => {
    if(dialogState.current.busy){setCloseNotice("Please wait for the current booking request to finish before closing.");return;}
    if(dialogState.current.dirty){
      if(!confirmClose)beforeClosePrompt.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
      setConfirmClose(true);return;
    }
    finishClose();
  };
  useEffect(()=>{requestCloseRef.current=requestClose;});
  useEffect(()=>{
    if(!opened)return;
    const back=()=>{
      if(!dialog.current?.open || window.history.state?.[historyMarker]===dialogTitle)return;
      // Back first removes only the same-URL dialog entry. Restore it while a
      // discard decision or an in-flight mutation still needs this surface.
      if(dialogState.current.dirty||dialogState.current.busy)window.history.pushState({...window.history.state,[historyMarker]:dialogTitle},"");
      requestCloseRef.current();
    };
    window.addEventListener("popstate",back);
    return()=>window.removeEventListener("popstate",back);
  },[opened,dialogTitle]);
  useEffect(()=>()=>{
    if(window.history.state?.[historyMarker]===dialogTitle){
      const state={...window.history.state};delete state[historyMarker];window.history.replaceState(state,"");
    }
  },[dialogTitle]);
  useEffect(() => {
    if (!opened) return;
    const y = window.scrollY;
    // Preserve the current border-box; the root gutter is already accounted for.
    const width = document.body.getBoundingClientRect().width;
    const previous = {position: document.body.style.position, top: document.body.style.top, width: document.body.style.width};
    Object.assign(document.body.style, {position:"fixed", top:`-${y}px`, width:`${width}px`});
    return () => { Object.assign(document.body.style, previous); window.scrollTo(0,y); };
  }, [opened]);
  useEffect(() => {
    const viewport = window.visualViewport;
    const node = dialog.current;
    if (!opened || !viewport || !node) return;
    const fit = () => {
      node.style.setProperty("--booking-viewport-height", `${viewport.height}px`);
      node.style.setProperty("--booking-viewport-top", `${viewport.offsetTop}px`);
      node.style.setProperty("--booking-viewport-width", `${viewport.width}px`);
      node.style.setProperty("--booking-viewport-left", `${viewport.offsetLeft}px`);
    };
    fit();
    viewport.addEventListener("resize", fit);
    viewport.addEventListener("scroll", fit);
    return () => {
      viewport.removeEventListener("resize", fit);
      viewport.removeEventListener("scroll", fit);
      node.style.removeProperty("--booking-viewport-height");
      node.style.removeProperty("--booking-viewport-top");
      node.style.removeProperty("--booking-viewport-width");
      node.style.removeProperty("--booking-viewport-left");
    };
  }, [opened]);
  const availability = useAvailability(preview?'':selection.date, selection.guests,selection.passengers,generation,product?.id);
  return (
    <BookingContext.Provider
      value={{
        preview,
        selection,
        content,
        product,
        products,
        currentMeetingPoint:currentMeetingPoint===undefined?parent?.currentMeetingPoint:currentMeetingPoint,
        reset,
        generation,
        setSelection,
        availability,
        open: (trigger, general = false) => {
          if ((!general && product?.active===false) || !dialog.current || dialog.current.open) return;
          setChooseProduct(general || !product);
          opener.current = trigger ?? (document.activeElement instanceof HTMLElement ? document.activeElement : null);
          const state={...window.history.state,[historyMarker]:dialogTitle};
          if(window.history.state?.[historyMarker])window.history.replaceState(state,"");
          else window.history.pushState(state,"");
          dialog.current.showModal();
          if(!preview)trackBookingEvent('begin_checkout', 'checkout:' + analyticsSessionIdentity());
          setOpened(true);
        },
        close: requestClose,
      }}
    >
      {children}
      <dialog
        ref={dialog}
        className={`p-booking-dialog ${styles.dialog}`}
        onClose={() => {
          setOpened(false);setConfirmClose(false);setCloseNotice("");
          if(window.history.state?.[historyMarker]===dialogTitle) {
            const { locale, path } = splitPublicPath(window.location.pathname);
            const { search, hash } = window.location;
            window.addEventListener("popstate", () => {
              if (splitPublicPath(window.location.pathname).path === path &&
                  window.location.search === search && window.location.hash === hash) {
                replacePublicLanguage(window.location.pathname + search + hash, locale);
              }
            }, { once: true });
            window.history.back();
          }
          opener.current?.focus({preventScroll:true});
        }}
        onCancel={event=>{
          event.preventDefault();
          if(confirmClose){setConfirmClose(false);requestAnimationFrame(()=>beforeClosePrompt.current?.focus({preventScroll:true}));}
          else requestClose();
        }}
        aria-labelledby={opened?dialogTitle:undefined}
        aria-label={opened?undefined:product?`Book ${product.title}`:"Booking"}
        onKeyDown={(event) => {
          if (event.key !== "Tab") return;
          const controls = Array.from(event.currentTarget.querySelectorAll<HTMLElement>(
            "button:not(:disabled), input:not(:disabled), select:not(:disabled), a[href], summary",
          )).filter(control => control.getClientRects().length > 0 && !control.closest("[inert], [hidden]"));
          const first = controls[0];
          const last = controls[controls.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last?.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first?.focus();
          }
        }}
      >
        {opened && <BookingDialogContent chooseProduct={chooseProduct} titleId={dialogTitle} key={generation} content={content} preview={preview} busy={dialogBusy} confirmClose={confirmClose} closeNotice={closeNotice} onStateChange={reportDialogState} onDiscard={finishClose} onKeep={()=>{setConfirmClose(false);requestAnimationFrame(()=>beforeClosePrompt.current?.focus({preventScroll:true}));}} />}
      </dialog>
    </BookingContext.Provider>
  );
}

const subscribeMobileBooking=(notify:()=>void)=>{if(typeof window.matchMedia!=='function')return()=>{};const media=window.matchMedia('(max-width:767px)');media.addEventListener('change',notify);return()=>media.removeEventListener('change',notify);};
function BookingDialogContent({content,chooseProduct,preview=false,titleId,busy,confirmClose,closeNotice,onStateChange,onKeep,onDiscard}: {
  titleId:string;content:WebsiteContent;chooseProduct:boolean;preview?:boolean;busy:boolean;confirmClose:boolean;closeNotice:string;
  onStateChange:(value:{dirty:boolean;busy:boolean})=>void;onKeep:()=>void;onDiscard:()=>void;
}) {
  const publicT = usePublicCopy();
  const {close}=useBooking();
  const mobile=useSyncExternalStore(subscribeMobileBooking,()=>typeof window.matchMedia==='function'&&window.matchMedia('(max-width:767px)').matches,()=>false);
  const closeButton = useRef<HTMLButtonElement>(null);
  const keepButton = useRef<HTMLButtonElement>(null);
  const confirmTitle=useId(),confirmDescription=useId();
  useEffect(() => { closeButton.current?.focus({preventScroll:true}); }, []);
  useEffect(()=>{if(confirmClose)keepButton.current?.focus({preventScroll:true});},[confirmClose]);
  return <>
    <header className={styles.header}><div><BrandLogo light/><h2 id={titleId}><PublicText text={mobile?"Book your experience":content["bookingDialog.title"]}/></h2></div><PublicLanguageSelector/><button ref={closeButton} type="button" className={styles.close} aria-label={publicT("Close booking")} disabled={busy||confirmClose} onClick={close}>&times;</button></header>
    {closeNotice&&<p className={styles.closeNotice} role="status"><PublicText text={closeNotice}/></p>}
    {confirmClose&&<section className={styles.discard} role="alertdialog" aria-modal="true" aria-labelledby={confirmTitle} aria-describedby={confirmDescription}>
      <h3 id={confirmTitle}><PublicText text={"Close booking?"}/></h3><p id={confirmDescription}><PublicText text={"Clear your contact details and close? Confirmed bookings stay unchanged."}/></p>
      <div><button ref={keepButton} type="button" className="p-button p-button-booking" onClick={onKeep}><PublicText text={"Keep editing"}/></button><button type="button" className="p-text-button" onClick={onDiscard}><PublicText text={"Close and clear details"}/></button></div>
    </section>}
    <div className={styles.content} hidden={confirmClose}>{preview?<p>Saved editorial preview. Booking actions are unavailable here.</p>:chooseProduct?<BookingEntry mobileDialog={mobile} onDialogStateChange={onStateChange}/>:<CheckoutFlow mobileDialog={mobile} onDialogStateChange={onStateChange}/>}</div>
    <div data-booking-footer className={styles.footer} hidden={confirmClose}/>
  </>;
}

/** Keep link styling and direct/new-tab access; ordinary booking activation opens the shared dialog. */
export function PublicBookingLink({ href, onClick, ...props }: ComponentProps<typeof Link>) {
  const booking = href === "/book";
  return <Link {...props} className={`${props.className ?? ""}${booking && props.className?.includes("p-button") ? " p-button-booking" : ""}`} href={href} onClick={onClick}/>;
}

export function BookButton({
  children, className = "", ariaLabel, onClick,
}: {children?:ReactNode;className?:string;ariaLabel?:string;onClick?:()=>void}) {
  const {product,preview,open}=useBooking();
  const label=children??bookYourDay;
  if(preview)return <button type="button" aria-haspopup="dialog" aria-label={ariaLabel}
    className={`p-button p-button-booking ${className}`} onClick={event=>{onClick?.();open(event.currentTarget,true);}}><PublicText text={label}/></button>;
  return <Link scroll={false} href={product?`/book?productId=${product.id}`:"/book"} aria-label={ariaLabel}
    className={`p-button p-button-booking ${className}`} onClick={onClick}>
    <PublicText text={label}/>
  </Link>;
}

export function QuantityStepper({ preserveDeparture = false,showPrices=false,showLegend=true }: { preserveDeparture?: boolean;showPrices?:boolean;showLegend?:boolean }) {
 const {selection,setSelection,availability}=useBooking();const counts=selection.passengers??{adult:selection.guests,child:0,infant:0};
 function change(key:keyof PassengerCounts,value:number){
  const delta=value-counts[key];
  setSelection(current=>{
   const previous=current.passengers??{adult:current.guests,child:0,infant:0};
   const passengers={...previous,[key]:previous[key]+delta};
   let guests:number;
   try{guests=passengerCount(passengers);}catch{return current;}
   if(guests>100)return current;
   return {...current,passengers,guests,departureId:preserveDeparture?current.departureId:""};
  });
 }
 const quote=availability.quote?.departures.find(d=>d.id===selection.departureId)?.passengerQuote;
 return <PassengerSelector showLegend={showLegend} showPrices={showPrices} priceLines={quote?.lines} currency={quote?.currency} counts={counts} categories={availability.categories} onChange={change} canRemove={key=>counts[key]>(key==="adult"?1:0)} canAdd={k=>!(selection.guests>=100 || (k!=="adult" && counts.adult===0))}/>;
}
export function BookingFields({ stage = "all", mobileDialog=false, dedicated=false, compactTickets=false, hideDeparture=false }: { stage?: "all" | "when" | "who";mobileDialog?:boolean;dedicated?:boolean;compactTickets?:boolean;hideDeparture?:boolean }) {
  const { selection, setSelection, availability } = useBooking();
  const departures = (availability.quote ?? (compactTickets ? availability.pendingQuote : undefined))?.departures ?? [];
  const selected = departures.find(
    (d) => d.id === selection.departureId && d.available,
  );
  function updateDate(date: string,checked=false) {
    if (date !== selection.date&&!checked) availability.refresh();
    setSelection((current) =>
      current.date === date ? current : { ...current, date, departureId: "" },
    );
  }
  if (compactTickets) return (
    <div className="p-booking-fields">
      <MobileTicketDate value={selection.date} onChange={updateDate} quote={availability.quote} checkDate={availability.checkDate}/>
      {!hideDeparture && departures.length > 0 && (
        <DepartureSelector showLocalTime departures={departures} value={selected?.id??""} loading={availability.loading} onChange={departureId=>setSelection({...selection,departureId})}/>
      )}
      <AvailabilityStatus compact updatingInPlace={Boolean(availability.pendingQuote)}/>
      <QuantityStepper preserveDeparture/>
    </div>
  );
  const localDate=new Intl.DateTimeFormat("en-CA",{timeZone:"Europe/Tirane",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());
  const following=new Date(localDate+"T12:00:00Z");following.setUTCDate(following.getUTCDate()+1);
  const tomorrow=following.toISOString().slice(0,10);
  return (
    <div className="p-booking-fields">
      {dedicated&&<div role="group" aria-label="Quick booking date" className="p-ticket-quick-dates">{[["Today",localDate],["Tomorrow",tomorrow]].map(([label,date])=><button className="p-button" key={date} type="button" aria-pressed={selection.date===date} onClick={()=>updateDate(date)}><PublicText text={label}/></button>)}</div>}
      <div className="p-booking-party">{stage !== "who" && <>{mobileDialog?<MobileBookingDate value={selection.date} onChange={updateDate} quote={availability.quote} checkDate={availability.checkDate}/>:<BookingDateSelector value={selection.date} onChange={updateDate}/>}</>} {stage !== "when" && <QuantityStepper preserveDeparture showPrices={mobileDialog || stage === "who"} showLegend={stage === "all"}/>}</div>
      {stage !== "who" && (!dedicated || (selection.date && selection.guests>0 && departures.length>0)) && <DepartureSelector showLocalTime={dedicated||stage !== "all"} showPrices={dedicated||mobileDialog || stage === "when"} currency={availability.quote?.currency} departures={departures} value={selected?.id??""} loading={availability.loading} onChange={departureId=>setSelection({...selection,departureId})}/> }
      <AvailabilityStatus compact={dedicated||mobileDialog || stage !== "all"}/>
    </div>
  );
}
function NoDepartures() {
 const {selection,setSelection,availability}=useBooking();const q=availability.quote;
 return <div><p><PublicText text={q?.businessDate===selection.date?"No more departures available for today.":"No bookable departures on this date. Choose another day."}/><PublicText text={"Booking closes 15 minutes before departure."}/></p><button type="button" className="p-text-button" onClick={event=>{
  const field=event.currentTarget.closest(".p-flow")?.querySelector<HTMLElement>('input[type="date"], [data-booking-date-toggle]');
  field?.focus();
  if(field?.getAttribute("aria-expanded")==="false")field.click();
 }}><PublicText text={"Choose another date"}/></button>{q?.nextOperationalDate&&<button type="button" className="p-text-button" onClick={()=>setSelection({...selection,date:q.nextOperationalDate!,departureId:""})}><PublicText text={"Next operational date: "}/>{q.nextOperationalDate}</button>}</div>;
}
export function AvailabilityStatus({compact=false,updatingInPlace=false}:{compact?:boolean;updatingInPlace?:boolean}={}) {
  const { selection, availability } = useBooking();
  const quote = availability.quote;
  const adultPrices=quote?.departures.filter(d=>d.available).flatMap(d=>d.passengerQuote?.lines.filter(l=>l.category==="adult"&&l.quantity===1).map(l=>l.unitPrice)??[])??[];
  const price=quote?.departures.find(d=>d.id===selection.departureId)?.passengerQuote;
  return (
    <div className="p-availability-status" data-updating-in-place={updatingInPlace || undefined} role="status" aria-live="polite">
      {!selection.date ? (
        compact ? null : <p><PublicText text={"Choose a date."}/></p>
      ) : availability.loading ? (
        <p className={updatingInPlace ? "p-screen-reader-only" : undefined}><PublicText text={"Checking availability…"}/></p>
      ) : availability.error ? (
        <p>{availability.error}</p>
      ) : quote ? (
        <>
          {!compact && !price && quote.guests===1 && adultPrices.length>0 && <BookingPriceIndicator amount={lowestQuotedFare(adultPrices)} date={selection.date}/>}
          {!compact&&<p>
            <strong>{price?`Total: ${displayMoney(price.total,quote.currency)}`:"Select a departure to see your total"}</strong>{" "}
            for {quote.guests} <PublicText text={quote.guests === 1 ? "guest" : "guests"}/><PublicText text={". Times shown in local Shkodra time."}/></p>}
          {!compact&&price&&<BookingPriceBreakdown snapshot={price}/>}
          {quote.departures.length === 0 ? (
            <NoDepartures />
          ) : !quote.departures.some((d) => d.available) ? (
            <p>
              {quote.departures.every(departure=>departure.remaining===0)?"Sold out on this date. Choose another date.":"Not enough seats. Change your date or passenger count."}
            </p>
          ) : null}
          {selection.departureId && quote.departures.some(d => d.available) &&
            !quote.departures.some(
              (d) => d.id === selection.departureId && d.available,
            ) && (
              <p><PublicText text={"This departure is unavailable. Choose another."}/></p>
            )}
          {!compact&&<p><PublicText text={"No seats held yet."}/></p>}
        </>
      ) : null}
      {selection.date && (!compact||availability.error) && (
        <button
          type="button"
          className="p-text-button"
          onClick={availability.refresh}
          disabled={availability.loading}
        ><PublicText text={"Refresh availability"}/></button>
      )}
    </div>
  );
}
export function BookingBar() {
  const { selection } = useBooking();
  return (
    <div className="p-booking-bar" id="booking">
      <BookingFields />
      <BookButton/>
      <p>
        {selection.date
          ? "Selection only. No seats reserved or payment taken."
          : "Choose your date and departure. Pay at the meeting point."}
      </p>
    </div>
  );
}
// The desktop header exposes every destination at once. Warm only the
// link being considered, preserving explicit prefetch opt-outs on the map.
function HeaderLink({prefetch, ...props}: ComponentProps<typeof Link>) {
  const [intent, setIntent] = useState(false);
  const warm = () => setIntent(true);
  return <PublicBookingLink {...props} prefetch={intent ? prefetch ?? null : false}
    onPointerEnter={warm} onFocus={warm} />;
}

export function Header({ content: c = initialWebsiteContent, previewPathname }: { content?: WebsiteContent; previewPathname?:string }) {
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
    <Link href="/" data-checkout-back><PublicText text={"← Back"}/></Link>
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
          {links.map((href,i)=>visibleWebsiteLink(href,c) ? <HeaderLink prefetch={pathname === "/route" ? false : undefined} key={i} href={href} aria-current={active===i ? (href.includes("#") ? "location" : "page") : undefined} onClick={()=>{if(menu)menuToggle.current?.focus();setMenu(false);setHash(href.includes("#")?"#"+href.split("#")[1]:"");}}><span className="p-nav-label"><PublicText text={items[i].label}/></span></HeaderLink> : null)}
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
/** General entry uses the same product directory and checkout as direct product links. */
export function BookingEntry({mobileDialog=false,onDialogStateChange}: {mobileDialog?:boolean;onDialogStateChange?:(value:{dirty:boolean;busy:boolean})=>void} = {}) {
  const {products}=useBooking();
  const [selected,setSelected]=useState<BookableProduct|null>(null);
  if(selected)return <BookingProvider product={selected}><CheckoutFlow mobileDialog={mobileDialog} onDialogStateChange={onDialogStateChange}/></BookingProvider>;
  return <section className={styles.products} aria-labelledby="booking-experience-title"><h2 id="booking-experience-title"><PublicText text={"Choose your experience"}/></h2>
    {products.length ? products.map(product=><button key={product.id} type="button" disabled={product.active===false} onClick={()=>setSelected(product)}><strong><PublicText text={product.title}/></strong><span aria-hidden={product.active!==false}>{product.active===false?product.unavailableMessage||"Unavailable":"→"}</span></button>) : <p role="status"><PublicText text={"Experiences are unavailable right now. Please try again later."}/></p>}
  </section>;
}
export function BookingFlow({productHeading=true,overlay=false}: {productHeading?:boolean;overlay?:boolean} = {}) {
  const {generation,product} = useBooking();
  const mobile=useSyncExternalStore(subscribeMobileBooking,()=>typeof window.matchMedia==='function'&&window.matchMedia('(max-width:767px)').matches,()=>false);
  const footer = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const fit = () => {
      if (footer.current) footer.current.dataset.keyboard = String(window.innerHeight - viewport.height > 120);
    };
    fit();
    viewport.addEventListener("resize", fit);
    viewport.addEventListener("scroll", fit);
    return () => { viewport.removeEventListener("resize", fit); viewport.removeEventListener("scroll", fit); };
  }, []);
  if(product?.active===false)return <p role="status"><PublicText text={"Unavailable for booking · "}/>{product.unavailableMessage||"Temporarily unavailable"}</p>;
  return <><CheckoutFlow key={generation} productHeading={productHeading} dedicated compactTickets={overlay && mobile} /><div ref={footer} data-booking-page-footer/></>;
}
