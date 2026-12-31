import { ActionCard } from './action-card';
import { PublicText } from './public-locale';
import type {MeetingPoint} from "@/modules/booking/meeting-point";
export function MeetingPointSummary({value}:{value:MeetingPoint|null|undefined}){
 if(!value)return null;
 return <div><p><strong><PublicText text={value.name}/></strong>{value.directions&&<><br/><PublicText text={value.directions}/></>}</p><ActionCard href={value.url} icon="pin" target="_blank" rel="noopener noreferrer" label={<PublicText text={value.label}/>}/></div>;
}
