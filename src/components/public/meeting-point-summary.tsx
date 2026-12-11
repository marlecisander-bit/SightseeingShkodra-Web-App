import { PublicText } from './public-locale';
import type {MeetingPoint} from "@/modules/booking/meeting-point";
export function MeetingPointSummary({value}:{value:MeetingPoint|null|undefined}){
 if(!value)return null;
 return <p><strong><PublicText text={value.name}/></strong>{value.directions&&<><br/><PublicText text={value.directions}/></>}<br/><a href={value.url} target="_blank" rel="noopener noreferrer"><PublicText text={value.label}/></a></p>;
}
