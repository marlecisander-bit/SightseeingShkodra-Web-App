"use client";
import {SeasonalPreview} from "./seasonal-preview";
import {sectionConsumers} from "@/modules/content/editorial-fields";
import {EditorActions} from "./editor-action-bar";
import {FaqInput} from './faq-input';
import { ownerFieldLabel, positionLabels, imageUploadMessage } from "./presentation";
import { focalPositions } from "@/modules/content/hero-amenities";

import { Button } from "@/components/ui/button";
import { useEffect, useState, useTransition, type Dispatch, type SetStateAction } from "react";
import { useRouter } from "next/navigation";
import { editableWebsiteSections, resolveWebsiteLink, type WebsiteContent } from "@/modules/content/website-schema";
import { saveWebsiteSection, uploadWebsiteImage } from "./website-actions";
import styles from "./website-editor.module.css";
import { omittedNavigationFields } from "@/modules/content/navigation";
import { NavigationPreview } from "./navigation-preview";
import { prepareWebsiteImage } from "@/modules/content/image-upload";

export function WebsiteSectionEditor({ operatorId, sectionId, content, stamp, values, setValues, onStateChange, onFeedback, canPublish = false, destinationLinks = [], previewHref, liveHref, publicationSections=[] }: { liveHref?:string; publicationSections?:string[]; previewHref?:string; canPublish?:boolean; destinationLinks?:{value:string;label:string}[]; operatorId: string; sectionId: string; content: WebsiteContent; stamp: string; values: WebsiteContent; setValues: Dispatch<SetStateAction<WebsiteContent>>; onStateChange?: (id: string, dirty: boolean, pending: boolean) => void; onFeedback?: (id: string, message: string) => void }) {
  const section = editableWebsiteSections.find(section => section.id === sectionId)!;
  const [reviewed, setReviewed] = useState<string|null>(null);
  const reviewSignature=JSON.stringify([stamp,values,publicationSections]);
  const review=reviewed===reviewSignature;
  function setReview(value:boolean){setReviewed(value?reviewSignature:null);}
  const [message, setMessage] = useState("");
  const [pending, start] = useTransition();
  const router = useRouter();
  const omitted = sectionId === "navigation" ? omittedNavigationFields(content) : new Set<string>();
  const editableFields = section.fields.filter(field => !omitted.has(field.key));
  const groups = sectionId==='whatsapp' ? [{title:'WhatsApp contact',fields:editableFields}] : [
    {title:"Content",fields:editableFields.filter(f=>f.kind!=="visibility" && !["image","position","link"].includes(f.kind) && !f.key.endsWith(".alt") && !/button|link label|scroll link/i.test(f.label))},
    {title:"Images",fields:editableFields.filter(f=>["image","position"].includes(f.kind)||f.key.endsWith(".alt"))},
    {title:"Buttons & links",fields:editableFields.filter(f=>f.kind==="link"||/button|link label|scroll link/i.test(f.label))},
  ];
  const dirty = editableFields.some(f => values[f.key] !== content[f.key]);
  useEffect(() => { onStateChange?.(sectionId, dirty, pending); }, [sectionId, dirty, pending, onStateChange]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  return <form id={`cms-form-${sectionId}`} className={styles.editor} onChange={()=>setReview(false)} onSubmit={event => {
    event.preventDefault();
    const data = new FormData(event.currentTarget, (event.nativeEvent as SubmitEvent).submitter);
    if(data.get('confirm_publication')==='yes')data.set('operation','publish');
    if(data.get('operation')==='publish'&&(data.get('confirm_publication')!=='yes'||!review)){setReview(true);return;}
    const previewAfterSave=data.get('operation')==='preview' && previewHref;
    if (previewAfterSave) data.set('operation','draft');
    // Reserve a tab during the click. Only load the authenticated preview after a successful save.
    const tab=previewAfterSave ? window.open('about:blank','_blank') : null;
    if (tab) {
      tab.opener=null;
      tab.document.title='Saving draft';
      tab.document.body.textContent='Saving draft…';
    }
    setReview(false);
    start(async () => {
      const result = await saveWebsiteSection(operatorId, sectionId, data).catch(()=>({
        error:'Couldn’t verify the save. Check the draft before trying again.',saved:undefined
      }));
      if (result.error) tab?.close();
      else if (previewAfterSave && tab && !tab.closed) tab.location.replace(previewAfterSave);
      setMessage(result.error ?? result.saved ?? "");
      onFeedback?.(sectionId, result.error ?? result.saved ?? "");
      if (!result.error) router.refresh();
    });
  }}>
    <p>Used on: {sectionConsumers[sectionId] ?? "Shared public content"}. {liveHref&&<a href={liveHref} target="_blank" rel="noopener noreferrer">View live page ↗</a>}</p>
    {sectionId === "partners" && <p><a href={`/admin/${operatorId}/partners`}>Manage partners, logos and display order</a>. Only active partners with logos appear. The section stays hidden when empty.</p>}
    {sectionId === "reviews" && <p><a href={`/admin/${operatorId}/reviews`}>Manage guest reviews and ordering</a>. This section is hidden until a review is published.</p>}
    {sectionId==='footer'&&<p>Leave a social link empty to hide it. Manage your Google Reviews link below.</p>}
    {sectionId==='routePage'&&<p>Manage linked destination guides under Website → Stops &amp; destinations. Use Live Map for stop locations, tracking and hours.</p>}
    {sectionId==='route'&&<p>This copy introduces Tour destination stories. The homepage and Route stop overviews use published Live Map stops. The shared visibility switch controls these presentations.</p>}
    {sectionId==='departures'&&<p>On the homepage, this copy appears in the Live Service summary. Scheduled times still come from Calendar &amp; Pricing.</p>}
    {sectionId==='whatsapp'&&<p>Use your WhatsApp Business number with its country code. Save draft keeps changes private; Publish updates the website. Leave the button label empty to show only the icon.</p>}
    {sectionId==='navigation'&&<p>Desktop and mobile share these links. The editor hides saved duplicate and retired links. The preview below shows which links appear on the website.</p>}
    {sectionId.startsWith('legal')&&<p>Plain text only. Add your approved legal wording, set Published, then publish. Unpublished pages show a neutral availability notice.</p>}

    {sectionId === "faq" && <p>Save a draft to preview; publish to update the public FAQ. Questions below appear on the dedicated FAQ page. <a href={`/admin/${operatorId}/website-preview?page=faq`}>Preview saved FAQ draft</a></p>}
    {sectionId === "departures" && <p><a href={`/admin/${operatorId}/catalog`}>Products & suppliers</a> | <a href={`/admin/${operatorId}/departures`}>Operating calendar</a>. Stops and live vehicle information are managed from Live Map.</p>}
    <input type="hidden" name="updated_at" value={stamp} />
    {sectionId === "navigation" && <NavigationPreview content={values}/>}
    {sectionId === "seasonal" && <SeasonalPreview content={values}/>}
    {sectionId === "hero" && <details><summary>Image display help</summary><p>Desktop crop: at widths of 1600px and above, a centered vertical position is displayed from the bottom. Other desktop positions and the mobile setting are preserved. The editor image does not reproduce every screen crop.</p></details>}
    <fieldset disabled={pending}>
      {section.fields.filter(f=>f.kind==="visibility").map(f=><input key={f.key} type="hidden" name={f.key} value={values[f.key]}/>)}
      {groups.filter(group=>group.fields.length).map(group=><fieldset className={styles.fieldGroup} key={group.title}><legend>{group.title}</legend><div className={styles.fieldGrid}>{group.fields.map(field => {
        if (field.kind === "visibility") return <input key={field.key} type="hidden" name={field.key} value={values[field.key]} />;
        const long = field.kind === "faq" || field.kind === "legal" || field.kind === "amenities" || /text|detail|description|alt|message/.test(field.key) || /description/i.test(field.label) || field.initial.includes("\n");
        const heroImage = sectionId === "hero" && field.kind === "image";
        const mobileHero = heroImage && /mobile/i.test(field.key);
        return <div key={field.key} className={`${styles.field} ${long ? styles.fullField : ""} ${field.kind === "image" ? styles.imageField : ""}`}>
          {field.kind === "link" ? <label>{field.label}<select name={field.key} value={resolveWebsiteLink(values[field.key])} onChange={e=>setValues(v=>({...v,[field.key]:e.target.value}))}>{Array.from(new Map([{value:resolveWebsiteLink(values[field.key]),label:"Current: "+resolveWebsiteLink(values[field.key])}, ...["/","/route","/explore","/faq","/book","/credits","/admin","/privacy-policy","/terms-and-conditions"].map(value=>({value,label:value})),...destinationLinks].map(o=>[o.value,o])).values()).map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select></label> : field.kind === "faq" ? <FaqInput value={values[field.key]} onChange={value=>setValues(v=>({...v,[field.key]:value}))}/> : field.kind === "toggle" ? <label>{ownerFieldLabel(field.label)}<select name={field.key} value={values[field.key]} onChange={e=>setValues(v=>({...v,[field.key]:e.target.value}))}><option value="true">On</option><option value="false">Off</option></select></label> : field.kind === "publication" ? <label>{ownerFieldLabel(field.label)}<select name={field.key} value={values[field.key]} onChange={e=>setValues(v=>({...v,[field.key]:e.target.value}))}><option value="unpublished">Unpublished</option><option value="published">Published</option></select></label> : field.kind === "position" ? <label>{ownerFieldLabel(field.label)}<select name={field.key} value={values[field.key]} onChange={e=>setValues(v=>({...v,[field.key]:e.target.value}))}>{focalPositions.map(position=><option key={position} value={position}>{positionLabels[position]}</option>)}</select></label> : field.kind === "image" ? <>
            <strong>{ownerFieldLabel(field.label)}</strong>
            <div className={heroImage ? `${styles.heroPreview} ${mobileHero ? styles.heroPreviewMobile : styles.heroPreviewDesktop}` : undefined} style={heroImage ? {objectPosition: values[mobileHero ? "hero.mobilePosition" : "hero.desktopPosition"]} : undefined}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img loading="lazy" className={styles.imagePreview} src={values[field.key]} alt={`Current ${ownerFieldLabel(field.label)}`} />
            </div>
            <label className={`${styles.replaceButton} ss-button`}>Replace image<input aria-label={`Upload / replace ${ownerFieldLabel(field.label)}`} type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={event => {
              const image = event.target.files?.[0]; if (!image) return;
              event.target.value = "";
              start(async () => {
                try {
                setMessage("Uploading image…");
                const prepared = await prepareWebsiteImage(image, sectionId === "hero");
                const data = new FormData(); data.set("image", prepared);
                const result = await uploadWebsiteImage(operatorId, data);
                if ("url" in result) { setValues(v => ({ ...v, [field.key]: result.url })); setMessage("Image uploaded. Save your draft or publish to use it."); }
                else setMessage(result.error ?? "Upload failed.");
                } catch (error) {
                  console.error("Admin image preparation failed", error);
                  setMessage(imageUploadMessage(error));
                }
              });
            }} /></label>
            <input type="hidden" name={field.key} value={values[field.key]} />
          </> : <label>{ownerFieldLabel(field.label)}
            {long ? <textarea rows={field.key.includes("alt") ? 2 : 3} name={field.key} required={!field.optional} maxLength={field.max} value={values[field.key]} onChange={e => setValues(v => ({ ...v, [field.key]: e.target.value }))} />
              : <input type={field.kind === "external" ? "url" : field.kind === "phone" ? "tel" : ["seasonal.start","seasonal.end"].includes(field.key) ? "date" : "text"} name={field.key} required={!field.optional} maxLength={field.max} value={values[field.key]} onChange={e => setValues(v => ({ ...v, [field.key]: e.target.value }))} />}
          </label>}
        </div>;
      })}</div></fieldset>)}
      {section.fields.some(f=>f.kind === "image") && <details><summary>Technical details</summary><p>For support: replace an existing image link without uploading a new file.</p>{section.fields.filter(f=>f.kind === "image").map(f=><label key={f.key}>{ownerFieldLabel(f.label)} link<input maxLength={f.max} value={values[f.key]} onChange={e=>setValues(v=>({...v,[f.key]:e.target.value}))}/></label>)}</details>}
      <EditorActions dirty={dirty} pending={pending} scope="Drafts stay private until published.">
        <Button className={styles.textButton} type="button" disabled={!dirty} onClick={() => {setValues(current => ({...current, ...Object.fromEntries(section.fields.map(f => [f.key, content[f.key]]))})); setMessage("Unsaved changes discarded.");}}>Discard</Button>
        <Button className={styles.secondary} name="operation" value="draft">{pending ? "Saving…" : "Save draft"}</Button>
        {previewHref&&(!dirty?<a href={previewHref} target="_blank" rel="noopener noreferrer">Preview saved draft</a>:<Button className={styles.secondary} name="operation" value="preview" disabled={pending}>Save &amp; preview</Button>)}
        <Button className={styles.primary} name="operation" value="publish" disabled={!canPublish}>Review &amp; publish</Button>
      </EditorActions>
    </fieldset>
    {review&&<section className={styles.publishReview} role="region" aria-label="Review website publication" tabIndex={-1} ref={node=>{node?.focus();node?.scrollIntoView({block:'nearest'});}}><h2>Publish these website changes?</h2><p>This updates the live website with this form and all saved website drafts:</p><ul>{(publicationSections.length?publicationSections:[section.title]).map(title=><li key={title}>{ownerFieldLabel(title)}</li>)}</ul><p>Product publication is managed separately in Products.</p><Button name="confirm_publication" value="yes" disabled={pending}>Publish these changes</Button><Button type="button" disabled={pending} onClick={()=>setReview(false)}>Keep editing</Button></section>}
    {message && <p className={styles.notice} role="status">{message}</p>}
  </form>;
}
