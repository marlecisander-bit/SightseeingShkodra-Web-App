import type {BookableProduct} from '@/modules/booking/products';
import type {AmenityIconName} from '@/modules/content/hero-amenities';

type Fact={icon:AmenityIconName;label:string};

export function tourCardFacts({mode,minutes,description,returnLabel}:{
 mode:BookableProduct['mode'];minutes:number;description?:string;returnLabel?:string;
}):Fact[]{
 const facts:Fact[]=[];
 if(mode==='whole_day')facts.push({icon:'ticket',label:'Day pass'});
 else if(Number.isSafeInteger(minutes)&&minutes>0)facts.push({icon:'clock',label:`${minutes} min ride`});

 // The approved description can specify a photo-stop duration. Booking times
 // and ticket validity continue to come from their own published fields.
 const photoStop=mode==='selected_departure'
  ? description?.match(/\b([1-9]\d?)\s*[-–]?\s*(?:minutes?|min)\s+photo[\s-]+stops?\b/i)?.[1]
  : undefined;
 if(photoStop)facts.push({icon:'camera',label:`${photoStop} min photo stops`});
 if(returnLabel)facts.push({icon:'clock',label:returnLabel});
 return facts;
}
