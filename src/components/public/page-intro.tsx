import { PublicText } from './public-locale';
import type { WebsiteContent } from '@/modules/content/website-schema';
export function PageIntro({content:c,prefix}:{content:WebsiteContent;prefix:'bookPage'|'dayPage'}){return <><p className="p-eyebrow"><PublicText text={c[`${prefix}.eyebrow`]}/></p><h1><PublicText text={c[`${prefix}.title`]}/></h1></>;}
