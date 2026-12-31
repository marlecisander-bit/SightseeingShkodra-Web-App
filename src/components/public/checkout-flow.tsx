"use client";
import { tourFor } from '@/modules/content/tours';
import { PublicAnchor, PublicText, usePublicLocale, usePublicCopy } from "./public-locale";
import { bookYourDay } from '@/modules/content/website-schema';
import { reservationLabel } from '@/modules/booking/products';
import { normalizeCustomerPhone } from "@/modules/booking/customer-phone";
import { trackBookingEvent } from "@/modules/analytics/browser";
import { bookingDate } from "./booking-presentation";
import { checkoutStorageKey } from "@/modules/booking/checkout-browser-state";

import { BookingProgress, BookingAction, BookingSummary, BookingPriceBreakdown } from "./booking-controls";
import { MobileBookingReview } from "./mobile-booking-review";
import { BookingPassCard, CompactBookingPass } from "./booking-pass";
import { Button } from "@/components/ui/button";
import { useEffect, useEffectEvent, useRef, useState, useId } from "react";
import { BookingFields, useBooking } from "./booking";
import { Field } from "./ui";
import type { Hold, PendingOrder } from "@/modules/booking/contracts";
import type { BookingSelection } from "@/modules/public-preview/contracts";

type Attempt = {
  requestId: string;
  selection: BookingSelection;
  time: string;
  total: number;
  hold?: Hold;
};

async function send(body: object) {
  const response = await fetch("/api/public/checkout", {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? "UNAVAILABLE");
  return result;
}
const messages: Record<string, string> = {
  RESERVATION_CONFIRMED:
    "These seats are already confirmed. Check your reservation below; staff can help with cancellation.",
  ADULT_REQUIRED:"At least one adult is required when booking for children or infants.",
  SOLD_OUT:
    "Those seats are no longer available. Please choose another departure.",
  HOLD_INACTIVE:
    "Your reserved time has ended. Please choose your seats again.",
  NOT_FOUND: "This reservation is no longer available in this browser.",
  NOT_PUBLISHED: "This tour is not available for booking yet.",
  INVALID_PHONE: "Enter your phone number with + and country code.",
  INVALID_REQUEST: "Please check your details and try again.",
  CONFLICT:
    "This request was already submitted with different details. Keep your original details when retrying.",
  RESERVATION_UNCERTAIN: "Retry the seat request before leaving so we can safely release any seats it reserved.",
  RATE_LIMITED: "Too many booking attempts. Please wait a few minutes and try again.",
  HOLD_EXISTS: "You already have seats on hold. Return to that booking or wait for the hold to expire.",
  SESSION_REQUIRED: "Your booking session has ended. Please start again.",
};
export function CheckoutFlow({productHeading=true,mobileDialog=false,dedicated=false,compactTickets=false,onDialogStateChange}: {productHeading?:boolean;mobileDialog?:boolean;dedicated?:boolean;compactTickets?:boolean;onDialogStateChange?:(value:{dirty:boolean;busy:boolean})=>void} = {}) {
  const publicT = usePublicCopy();
  const locale = usePublicLocale();
  const { selection, setSelection, availability, reset, product,currentMeetingPoint } = useBooking();
  const checkoutFormId = useId();
  const storageKey = product&&!product.primary ? `${checkoutStorageKey}:${product.id}` : checkoutStorageKey;
  const [attempt, setAttempt] = useState<Attempt | null>(null);
  const [order, setOrder] = useState<PendingOrder | null>(null);
  useEffect(() => {
    const report = () => { if (order?.bookingStatus === "confirmed") trackBookingEvent('purchase', order.orderId, order.total, order.currency); };
    report();
    window.addEventListener('ss-analytics-ready', report);
    return () => window.removeEventListener('ss-analytics-ready', report);
  }, [order]);
  const [customer, setCustomer] = useState({ name: "", email: "", phone: "" });
  const [review, setReview] = useState(false);
  const [selectionStep, setSelectionStep] = useState<1 | 2>(1);
  const [submitted, setSubmitted] = useState<typeof customer | null>(null);
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);
  const [error, setError] = useState("");
  const [remaining, setRemaining] = useState(0);
  const [restoring, setRestoring] = useState(true);
  useEffect(()=>{onDialogStateChange?.({dirty:!order&&Boolean(customer.name||customer.email||customer.phone),busy});},[onDialogStateChange,order,customer.name,customer.email,customer.phone,busy]);
  useEffect(()=>()=>onDialogStateChange?.({dirty:false,busy:false}),[onDialogStateChange]);
  const deadline = useRef(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const flow = useRef<HTMLDivElement>(null);
  const selectingTickets = compactTickets && !attempt?.hold;
  const reviewingTickets = compactTickets && review;
  const step=dedicated?(order?3:attempt?.hold?2:1):(order||attempt?.hold?3:selectionStep);
  useEffect(()=>{if(!restoring){heading.current?.focus({preventScroll:true});if(!selectingTickets)heading.current?.scrollIntoView({block:"start",behavior:"instant"});}},[step,restoring,selectingTickets,reviewingTickets]);
  function save(value: Attempt | null) {
    setAttempt(value);
    try {
      if (value) sessionStorage.setItem(storageKey, JSON.stringify(value));
      else sessionStorage.removeItem(storageKey);
    } catch {
      /* In-memory checkout still works. */
    }
  }
  function updateHold(
    value: Attempt,
    hold: Hold,
    serverNow: string,
    now: number,
  ) {
    deadline.current =
      now + Math.max(0, Date.parse(hold.expires_at) - Date.parse(serverNow));
    setRemaining(Math.max(0, Math.ceil((deadline.current - now) / 1000)));
    save({ ...value, hold,total:hold.passengerSnapshot?.total??value.total });
  }
  useEffect(() => {
    let live = true;
    Promise.resolve().then(async () => {
      try {
        const saved = JSON.parse(
          sessionStorage.getItem(storageKey) ?? "null",
        ) as Attempt | null;
        if (!saved || !saved.requestId || !saved.selection || !live) return;
        setAttempt(saved);
        setSelection(saved.selection);
        if (saved.hold) {
          const result = await send({ action: "read", holdId: saved.hold.id });
          if (live) {
            if (result.order?.status === "cancelled" || result.order?.bookingStatus === "cancelled") { reset(); return; }
            deadline.current =
              performance.now() +
              Math.max(
                0,
                Date.parse(result.hold.expires_at) -
                  Date.parse(result.serverNow),
              );
            setAttempt({ ...saved, hold: result.hold });
            setOrder(result.order ?? null);
            setRemaining(
              Math.max(
                0,
                Math.ceil((deadline.current - performance.now()) / 1000),
              ),
            );
          }
        }
      } catch {
        if (live)
          setError(
            "We could not restore your reservation. Retry or wait for its reserved time to end.",
          );
      } finally {
        if (live) setRestoring(false);
      }
    });
    return () => {
      live = false;
    };
  }, [setSelection, reset, storageKey]);
  useEffect(() => {
    const timer = setInterval(
      () =>
        setRemaining(
          Math.max(0, Math.ceil((deadline.current - performance.now()) / 1000)),
        ),
      1000,
    );
    return () => clearInterval(timer);
  }, []);
  async function perform(action: () => Promise<void>) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setError("");
    try {
      await action();
      requestAnimationFrame(() =>
        heading.current?.focus(),
      );
    } catch (e) {
      if (e instanceof Error && e.message === "HOLD_INACTIVE") {
        deadline.current = 0;
        setRemaining(0);
      }
      if (e instanceof Error && ["INVALID_REQUEST", "INVALID_PHONE"].includes(e.message))
        setSubmitted(null);
      setError(
        messages[e instanceof Error ? e.message : ""] ??
          "We could not confirm the result. Retry the same request; your details have been kept.",
      );
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }
  const departures = availability.quote?.departures ?? [];
  const displayDepartures = availability.pendingQuote?.departures ?? departures;
  const dailyDeparture = compactTickets && product?.mode === "whole_day" && displayDepartures.length === 1
    ? displayDepartures[0]
    : undefined;
  const selected = departures.find(
    (departure) => departure.id === (dailyDeparture?.id ?? selection.departureId) && departure.available,
  );
  // The compact footer can guide a visitor back to the missing field.
  // Keep this separate from reserve so navigation never creates a hold.
  const guideSelection = selectingTickets && !attempt && !busy &&
    !availability.loading && !availability.error && !selected;
  const noOpenDepartures = availability.quote && !departures.some(departure => departure.available);
  const chooseDate = guideSelection && (!selection.date || noOpenDepartures);
  const chooseDeparture = guideSelection && !!selection.date && !dailyDeparture &&
    departures.some(departure => departure.available);

  function focusSelection() {
    const field = flow.current?.querySelector<HTMLElement>(chooseDate
      ? '.p-booking-fields input[type="date"], [data-booking-date-toggle]'
      : '[data-booking-departures] button:enabled');
    if (!field) return;
    field.scrollIntoView({block:"center"});
    field.focus({preventScroll:true});
    if (chooseDate && field.getAttribute("aria-expanded") !== "true") field.click();
  }

  const selectedTotal = selected?.passengerQuote?.total ?? (compactTickets && selected ? availability.quote?.total : undefined);
  const priceSnapshot = selected?.passengerQuote ?? availability.pendingQuote?.departures.find(
    (departure) => departure.id === (dailyDeparture?.id ?? selection.departureId),
  )?.passengerQuote;
  const active = attempt?.hold?.status === "active" && remaining > 0;
  async function reserve() {
    const value =
      attempt ??
      (selected && availability.quote
        ? {
            requestId: crypto.randomUUID(),
            selection: { ...selection, departureId: selected.id },
            time: selected.startTime.slice(0, 5),
            total: selected.passengerQuote?.total??availability.quote.total,
          }
        : null);
    if (!value) return;
    save(value);
    await send({ action: "session" });
    try {
      const result = await send({
        action: "hold",
        ...(product?{productId:product.id}:{}),
        date: value.selection.date,
        guests: value.selection.guests,passengers:value.selection.passengers??{adult:value.selection.guests,child:0,infant:0},
        departureId: value.selection.departureId,
        requestId: value.requestId,
      });
      // Called only after the reserve button's awaited request, never during render.
      updateHold(value, result.hold, result.serverNow, performance.now());
    } catch (e) {
      if (
        e instanceof Error &&
        ["SOLD_OUT", "NOT_FOUND", "NOT_PUBLISHED", "INVALID_REQUEST"].includes(
          e.message,
        )
      ) {
        save(null);
        availability.refresh();
      }
      throw e;
    }
  }
  async function restart() {
    if (attempt?.hold) {
      try {
        await send({ action: "release", holdId: attempt.hold.id });
      } catch (e) {
        // An expired/missing capability cannot release a hold; its database TTL
        // still frees capacity. Network uncertainty must retain the retry state.
        if (
          !(e instanceof Error) ||
          !["SESSION_REQUIRED", "NOT_FOUND"].includes(e.message)
        )
          throw e;
      }
    }
    save(null);
    setOrder(null);
    setSubmitted(null);
    setReview(false);
    setSelectionStep(2);
    setRemaining(0);
    availability.refresh();
  }
  const leaveCheckout=useEffectEvent((event:MouseEvent)=>{
    const target=(event.target as Element|null)?.closest<HTMLElement>("[data-checkout-back], [data-checkout-close], [data-checkout-switch]");
    if(!dedicated||!target||order||(!attempt&&!busyRef.current)||event.button!==0||event.metaKey||event.ctrlKey||event.shiftKey||event.altKey)return;
    const dialog=target.closest("dialog");
    if(dialog!==flow.current?.closest("dialog"))return;
    event.preventDefault();
    void perform(async()=>{
      if(submitted&&active)throw Error("CONFLICT");
      if(attempt&&!attempt.hold)throw Error("RESERVATION_UNCERTAIN");
      await restart();
      if(dialog) dialog.dispatchEvent(new CustomEvent("booking:released",{detail:target instanceof HTMLAnchorElement ? target.getAttribute("href") : null}));
      else if(target instanceof HTMLAnchorElement) window.location.assign(target.href);
    });
  });
  useEffect(()=>{
    const handle=(event:MouseEvent)=>leaveCheckout(event);
    document.addEventListener("click",handle,true);
    return()=>document.removeEventListener("click",handle,true);
  },[]);
  const chosen = attempt?.selection ?? selection;
  const phoneHelpId = checkoutFormId + "-phone-help";
  const selectionLabel = [chosen.date ? bookingDate(chosen.date,mobileDialog,locale) : "", (attempt?.time ?? selected?.startTime)?.slice(0,5)].filter(Boolean).join(" · ");
  if (restoring) return <p className="p-ticket-loading" role="status"><PublicText text={"Restoring your selection…"}/></p>;
  return (
    <div ref={flow} data-mobile-booking={mobileDialog||undefined} data-step={step} data-ticket-selection={selectingTickets || undefined} className={`p-flow${order ? " p-flow-complete" : !attempt?.hold ? " p-flow-when" : ""}`}>
      {productHeading && product && <p className="p-booking-product"><strong>{mobileDialog?publicT(tourFor(product)?.title ?? product.title).replace(/ - /g," · "):publicT(tourFor(product)?.title ?? product.title)}</strong></p>}
      {!compactTickets && !order && product && <p><PublicText text={reservationLabel(product)}/></p>}
      {!compactTickets && <BookingProgress step={step} complete={Boolean(order)} dedicated={dedicated}/>}
      <h2 ref={heading} tabIndex={-1} className={order || selectingTickets ? "p-screen-reader-only" : undefined}>
        <PublicText text={order
          ? order.bookingStatus === "confirmed"
            ? "Your seats are confirmed."
            : order.status === "cancelled"
              ? "Your booking was cancelled."
              : "Your order needs attention."
          : dedicated ? attempt?.hold ? compactTickets ? reviewingTickets ? "Review booking" : "Contact details" : "Contact & review" : "Choose seats"
          : attempt?.hold
            ? review && !mobileDialog ? "Review and confirm" : "Contact details"
            : selectionStep === 1 ? "Date and departure" : "Passengers"}/>
      </h2>

      <div className="p-flow-layout"><div className="p-flow-main">
      {error && <p role="alert"><PublicText text={error}/></p>}
      {error && attempt?.hold && (
        <Button
          className="p-text-button"
          disabled={busy}
          onClick={() =>
            void perform(async () => {
              const result = await send({
                action: "read",
                holdId: attempt.hold!.id,
              });
              updateHold(
                attempt,
                result.hold,
                result.serverNow,
                performance.now(),
              );
              setOrder(result.order ?? null);
            })
          }
        ><PublicText text={"Retry reservation check"}/></Button>
      )}
      {attempt?.hold ? (
        <>
          {!order && (!compactTickets || !active) && (
            <p role="timer" aria-label={publicT("Time remaining")}>
              {active
                ? publicT("Seats held for {time}", {time: `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`})
                : publicT("Seat hold expired. Choose a departure again.")}
            </p>
          )}
          {!order&&dedicated&&!compactTickets&&<p className="p-ticket-policy"><strong><PublicText text={"Pay at the van by cash or card."}/></strong> <PublicText text=" No payment is taken online. Online changes and cancellation close 15 minutes before departure. Your booking is confirmed when your ticket appears. "/><PublicAnchor href="/terms-and-conditions" target="_blank" rel="noopener noreferrer"><PublicText text={"Booking terms"}/></PublicAnchor></p>}
          {!order && !compactTickets && attempt.hold.passengerSnapshot && <details className="p-ticket-price-details"><summary><PublicText text={"Price breakdown"}/></summary><BookingPriceBreakdown snapshot={attempt.hold.passengerSnapshot} showTotal={false}/></details>}
          {order ? (
            <>
              {order.bookingStatus === "confirmed"
                ? <CompactBookingPass order={order} title={product?.title} customerName={submitted?.name??customer.name}/>
                : <BookingPassCard order={order}/>}
              {(!compactTickets || order.bookingStatus !== "confirmed") && <Button className="p-button p-button-booking" onClick={reset}><PublicText text={bookYourDay}/></Button>}
            </>
          ) : active ? (
            <form id={checkoutFormId}
              onSubmit={(event) => {
                event.preventDefault();
                const phone = normalizeCustomerPhone(customer.phone);
                if (!phone) { setError("Enter your phone number with + and country code, for example +355 69 123 4567."); setReview(false); return; }
                if (!review && (compactTickets || (!mobileDialog && !dedicated))) {
                  setError("");
                  setReview(true);
                  if (!compactTickets) requestAnimationFrame(()=>heading.current?.focus());
                  return;
                }
                void perform(async () => {
                  const details = submitted ?? { ...customer, phone };
                  setSubmitted(details);
                  const result = await send({
                    action: "order",
                    holdId: attempt.hold!.id,
                    customer: details,
                  });
                  setOrder(result.order);
                });
              }}
            >
              {(compactTickets ? !review : !review||mobileDialog||dedicated) && <div className="p-contact-fields"><Field label="Full name">
                <input
                  required
                  maxLength={200}
                  autoComplete="name"
                  value={customer.name}
                  disabled={busy || Boolean(submitted)}
                  onChange={(e) =>
                    setCustomer({ ...customer, name: e.target.value })
                  }
                />
              </Field>
              <Field label="Email address">
                <input
                  type="email"
                  required
                  maxLength={254}
                  autoComplete="email"
                  value={customer.email}
                  disabled={busy || Boolean(submitted)}
                  onChange={(e) =>
                    setCustomer({ ...customer, email: e.target.value })
                  }
                />
              </Field>
              <Field label="Phone number">
                <input
                  type="tel"
                  required
                  pattern={"\\+[1-9][0-9 \\(\\)\\-]{5,48}[0-9]"}
                  title={publicT("Include + and country code, for example +355 69 123 4567")}
                  maxLength={50}
                  autoComplete="tel"
                  inputMode="tel"
                  placeholder="+355 69 123 4567"
                  aria-label={publicT("Phone number")}
                  aria-describedby={phoneHelpId}
                  value={customer.phone}
                  disabled={busy || Boolean(submitted)}
                  onChange={(e) =>
                    setCustomer({ ...customer, phone: e.target.value })
                  }
                />
              <small id={phoneHelpId}><PublicText text={compactTickets ? "Include your country code. A number with WhatsApp is preferred." : "Include your country code. The operator may contact you about your booking or departure. WhatsApp is preferred."}/></small>
              </Field>
              </div>}
              {mobileDialog&&<p className="p-mobile-confirmation-terms"><PublicText text={"Pay at the van by cash or card. Change or cancel online up to 15 minutes before departure."}/></p>}
              {review && !mobileDialog && !compactTickets && <div className="p-review-contact"><h3><PublicText text={"Contact details"}/></h3><p>{customer.name}<br/>{customer.email}{customer.phone && <><br/>{customer.phone}</>}</p><Button type="button" className="p-text-button" disabled={busy || Boolean(submitted)} onClick={()=>setReview(false)}><PublicText text={"Edit contact details"}/></Button><p><PublicText text={"Pay at the van by cash or card. Change or cancel online up to 15 minutes before departure."}/></p></div>}
              {reviewingTickets && <MobileBookingReview
                date={chosen.date} time={attempt.time}
                counts={chosen.passengers??{adult:chosen.guests,child:0,infant:0}}
                meetingPoint={currentMeetingPoint} snapshot={attempt.hold.passengerSnapshot}/>}
              <BookingAction form={checkoutFormId} total={compactTickets && !reviewingTickets ? undefined : attempt.total} currency={attempt.hold.passengerSnapshot?.currency??availability.quote?.currency??"EUR"}>
                <Button type="button" className="p-text-button p-booking-back" disabled={busy || Boolean(submitted)} onClick={() => { if(review&&(compactTickets||(!mobileDialog&&!dedicated))) setReview(false); else void perform(restart); }}><PublicText text={dedicated&&!compactTickets?"Edit seats":"Back"}/></Button><Button className={`p-button p-button-booking p-transaction-action`} disabled={busy || !active}>
                <PublicText text={busy
                  ? review||mobileDialog||dedicated ? "Confirming booking…" : "Saving…"
                  : submitted
                    ? "Retry confirming reservation"
                    : compactTickets && !reviewingTickets ? "Review booking" : review||mobileDialog||dedicated ? "Confirm booking" : "Review booking"}/>
              </Button></BookingAction>
            </form>
          ) : null}
          {!order && (!active || (review && !mobileDialog && !compactTickets)) && (
            <Button
              className="p-text-button"
              disabled={busy}
              onClick={() => void perform(restart)}
            >
              <PublicText text={dedicated&&!active?"Check departures again":"Change trip details"}/>
            </Button>
          )}
        </>
      ) : (
        <>
          {!attempt && <BookingFields mobileDialog={mobileDialog} dedicated={dedicated} compactTickets={compactTickets} hideDeparture={Boolean(dailyDeparture)} stage={dedicated?"all":selectionStep===1?"when":"who"}/>}
          {selectingTickets && !attempt && priceSnapshot && (
            <details className="p-ticket-price-details">
              <summary><PublicText text={"Price details"}/></summary>
              <div data-price-refresh={!selected || undefined} aria-hidden={!selected || undefined}>
                <BookingPriceBreakdown snapshot={priceSnapshot} showTotal={false}/>
              </div>
            </details>
          )}
          {(selectingTickets||!dedicated||selected||attempt)&&<BookingAction compact={selectingTickets} selectionLabel={selectingTickets ? undefined : selectionLabel} total={attempt?.total??selectedTotal} currency={availability.quote?.currency??"EUR"}>
          {!dedicated && !attempt && selectionStep === 1 && selection.passengers && <Button type="button" className="p-text-button p-booking-back" onClick={() => setSelectionStep(2)}><PublicText text={"Edit passengers"}/></Button>}
          {!dedicated && !attempt && selectionStep === 2 && <Button type="button" className="p-text-button p-booking-back" onClick={() => setSelectionStep(1)}><PublicText text={"Back"}/></Button>}
          {chooseDate || chooseDeparture ? (
            <Button type="button" className="p-button p-button-booking p-transaction-action" onClick={focusSelection}>
              <PublicText text={chooseDate ? (selection.date ? "Choose another date" : "Choose a date") : "Choose a departure"}/>
            </Button>
          ) : <Button
            className="p-button p-button-booking p-transaction-action"
            disabled={busy || (!attempt && (!selected || availability.loading || Boolean(availability.error)))}
            onClick={() => { if (!dedicated && !attempt && selectionStep === 1) setSelectionStep(2); else void perform(reserve); }}
          >
            <PublicText text={busy
              ? "Reserving seats…"
              : attempt
                ? "Retry reserving these seats"
                : selectingTickets && selected ? "Hold seats" : "Continue"}/>
          </Button>}</BookingAction>}
        </>
      )}
      </div>

      {!order && !compactTickets && (!dedicated||attempt?.hold) && <BookingSummary compact={!dedicated} experience={dedicated && product ? publicT(tourFor(product)?.title ?? product.title) : undefined} meetingPoint={dedicated||mobileDialog&&step===3?currentMeetingPoint:undefined} date={chosen.date} time={attempt?.time??selected?.startTime} counts={chosen.passengers??{adult:chosen.guests,child:0,infant:0}} total={attempt?.total??selected?.passengerQuote?.total} currency={availability.quote?.currency}/>}
      </div>

    </div>
  );
}
