import { PublicAnchor, PublicText } from "./public-locale";
import type { MeetingPoint } from "@/modules/booking/meeting-point";
import { passengerKeys, type PassengerCounts, type PassengerSnapshot } from "@/modules/booking/passengers";
import { BookingPriceBreakdown } from "./booking-controls";
import { bookingDate, passengerCaption } from "./booking-presentation";
import { RouteControlIcon } from "./route-control-icon";

const shapes = {
  date: "M4 6h16v14H4zM8 3v6m8-6v6M4 10h16",
  passengers: "M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9a7 7 0 0 1 14 0",
  payment: "M3 6h18v12H3zM3 10h18m-14 4h3",
};

function ReviewIcon({ name }: { name: keyof typeof shapes }) {
  return <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round">
    <path d={shapes[name]}/>
  </svg>;
}

export function MobileBookingReview({date,time,counts,meetingPoint,snapshot}:{
  date:string;time:string;counts:PassengerCounts;meetingPoint?:MeetingPoint|null;snapshot?:PassengerSnapshot;
}) {
  return <div className="p-mobile-booking-review">
    <ul className="p-mobile-review-list">
      <li><ReviewIcon name="date"/><span>{bookingDate(date,true)} · {time}</span></li>
      <li><ReviewIcon name="passengers"/><span>{passengerKeys.filter(key=>counts[key]>0).map(key=>passengerCaption(key,counts[key])).join(" · ")}</span></li>
      {meetingPoint && <li><RouteControlIcon name="stops"/><span>
        <strong>{meetingPoint.name}</strong>
        <a href={meetingPoint.url} target="_blank" rel="noopener noreferrer"><PublicText text={"Open in Google Maps"}/></a>
      </span></li>}
      <li><ReviewIcon name="payment"/><strong><PublicText text={"Pay at the van · Cash or card"}/></strong></li>
    </ul>
    {snapshot && <details className="p-ticket-price-details">
      <summary><PublicText text={"Price details"}/></summary>
      <BookingPriceBreakdown snapshot={snapshot} showTotal={false}/>
    </details>}
    <PublicAnchor className="p-mobile-review-terms" href="/terms-and-conditions" target="_blank" rel="noopener noreferrer"><PublicText text={"Booking terms"}/></PublicAnchor>
  </div>;
}
