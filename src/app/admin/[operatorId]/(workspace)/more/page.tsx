import {AdminSectionContext} from '../../../admin-workspace-context';
import {MeetingPointPanel} from '../../../meeting-point-panel';
import {hasPermission} from '@/modules/identity/roles';
import {MorePanel} from '../../../more-panel';
import {sectionAccess,type SectionProps} from '../../../section-access';
export default async function Page(props:SectionProps){const context=await sectionAccess('more',props);return <><MorePanel operatorId={context.operatorId} role={context.role} meetingPoint={hasPermission(context.role,'operator.manage')?<MeetingPointPanel operatorId={context.operatorId}/>:undefined}/><AdminSectionContext identity={context}/></>;}
