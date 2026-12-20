"use client";
import {WebsiteHome} from './website-home';
import {sectionConsumers} from "@/modules/content/editorial-fields";

import {adminContext,websiteNavigationContext} from '@/modules/identity/admin-navigation-layout';
import { ownerFieldLabel } from "./presentation";
import { Button, ButtonContent } from "@/components/ui/button";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import Image from "next/image";
import { SectionCardHeader } from "./website-section-card";
import type { WebsiteRecord } from "@/modules/content/website-server";
import { editableWebsiteSections, visibilityScope, websiteEditorGroups, homepageVisible } from "@/modules/content/website-schema";
import { omittedNavigationFields } from "@/modules/content/navigation";
const WebsiteSectionEditor=lazy(()=>import("./website-editor").then(m=>({default:m.WebsiteSectionEditor})));
import styles from "./website-editor.module.css";
import { usePanelHistory } from './use-panel-history';


const publicPageBySection: Record<string,string> = {
  routePage:"route", route:"your-day", bookSeo:"book", faqSeo:"faq", exploreSeo:"explore",
  legalprivacy:"privacy-policy", legalterms:"terms-and-conditions", faq:"faq",
  explorePage:"explore", dayPage:"your-day",
};

export function WebsiteWorkspace({ operatorId, record, publishedChanges, destinationManager, footerGoogleEditor, canPublish = false, canSensitive = false, destinationLinks = [] }: { operatorId: string; record: WebsiteRecord; publishedChanges?:Record<string,string>|null; destinationManager: ReactNode; footerGoogleEditor?:ReactNode; canPublish?:boolean; canSensitive?:boolean; destinationLinks?:{value:string;label:string}[] }) {
  const [values, setValues] = useState(record.body.content);
  const [savedStamp, setSavedStamp] = useState(record.updated_at);
  const [scope, setScope] = useState<keyof typeof websiteEditorGroups>("homepage");
  const websiteSections = websiteEditorGroups[scope].filter(s=>canSensitive || !["footer","whatsapp","legalprivacy","legalterms"].includes(s.id));
  const [home,setHome] = useState(true);
  const [active, setActive] = useState<string | null>(null);
  const [states, setStates] = useState<Record<string, { dirty: boolean; pending: boolean }>>({});
  const [notice, setNotice] = useState("");
  const [feedback, setFeedback] = useState<Record<string, string>>({});
  const onFeedback = useCallback((id: string, message: string) => setFeedback(current => ({...current, [id]: message})), []);
  const onStateChange = useCallback((id: string, dirty: boolean, pending: boolean) => setStates(current => current[id]?.dirty === dirty && current[id]?.pending === pending ? current : { ...current, [id]: { dirty, pending } }), []);
  if (savedStamp !== record.updated_at) { setSavedStamp(record.updated_at); setValues(record.body.content); setStates({}); }
  const content = record.body.content;
  const publishedContent=publishedChanges?{...content,...publishedChanges}:record.published_body?.content;
  const publicationSections=editableWebsiteSections.filter(section=>section.fields.some(field=>values[field.key]!==publishedContent?.[field.key])).map(section=>ownerFieldLabel(section.title));
  const omittedNavigation = omittedNavigationFields(content);
  const editableChanges = editableWebsiteSections
    .filter(section => canSensitive || !["footer","whatsapp","legalprivacy","legalterms"].includes(section.id))
    .flatMap(section => section.fields)
    .filter(field => !omittedNavigation.has(field.key) && values[field.key] !== publishedContent?.[field.key]);
  const savedChangeKeys = Object.keys(content).filter(key => content[key] !== publishedContent?.[key]);
  const changed = savedChangeKeys.length > 0;
  const hasUnlistedChanges = savedChangeKeys.some(key => !editableChanges.some(field => field.key === key));
  const dirtySection = websiteSections.find(s => s.fields.some(f => values[f.key] !== content[f.key]));
  const unsaved = !!dirtySection;
  const pending = Object.values(states).some(s => s.pending);
  const panelHistory = usePanelHistory('website-section', value => { setActive(value); setNotice(''); }, () => {
    if (unsaved || pending) { setNotice('Save or discard your changes before returning to sections.'); return false; }
    return true;
  });
  const appliedNavigation = useRef(false);
  const previousNavigationView = useRef<{scope:typeof scope;section:string|null;home:boolean}|null>(null);
  // Navigation context changes only the visible editor. No content or publication mutation.
  useEffect(() => {
    function apply() {
      const hash = window.location.hash;
      if (!hash.startsWith('#admin-nav=')) {
        if (!hash && previousNavigationView.current && !unsaved && !pending) {
          setHome(previousNavigationView.current.home); setScope(previousNavigationView.current.scope); setActive(previousNavigationView.current.section);
        }
        return;
      }
      if (unsaved || pending) { setNotice('Save or discard your changes before switching editors.'); return; }
      const target = websiteNavigationContext(adminContext(hash));
      setHome(false); setScope(target.scope); setActive(target.section);
    }
    function guard(event: Event) {
      if (unsaved || pending) { event.preventDefault(); setNotice('Save or discard your changes before switching editors.'); }
      else if (!window.location.hash.startsWith('#admin-nav=')) previousNavigationView.current = {scope,section:active,home};
    }
    if (!appliedNavigation.current) { apply(); appliedNavigation.current = true; }
    window.addEventListener('admin:context-changed', apply);
    window.addEventListener('hashchange', apply);
    window.addEventListener('popstate', apply);
    window.addEventListener('admin:navigate-context', guard);
    window.addEventListener('admin:before-navigation', guard);
    return () => {
      window.removeEventListener('admin:context-changed', apply);
      window.removeEventListener('hashchange', apply);
      window.removeEventListener('popstate', apply);
      window.removeEventListener('admin:navigate-context', guard);
      window.removeEventListener('admin:before-navigation', guard);
    };
  }, [unsaved, pending, scope, active, home]);
  function select(id: string, jump = false) {
    if (pending || (dirtySection && dirtySection.id !== id)) { setNotice("Save or discard your current edits before opening another section."); return; }
    setNotice("");
    if(active === id && !jump) panelHistory.close();
    else { panelHistory.open(id); setActive(id); }
    if(window.matchMedia("(max-width: 767px)").matches) requestAnimationFrame(()=>document.getElementById(`cms-${id}`)?.scrollIntoView({block:"start"}));
    if (jump) requestAnimationFrame(() => { const el = document.getElementById(`cms-${id}`); el?.scrollIntoView({ block: "start", behavior: "smooth" }); el?.querySelector("summary")?.focus(); });
  }
  function openHome(scope: keyof typeof websiteEditorGroups,id:string|null) {
    if(unsaved||pending){setNotice('Save or discard your edits before switching content areas.');return;}
    setHome(false);setScope(scope);setActive(id);setNotice('');
    if(id)panelHistory.open(id);
  }
  if(home)return <section className={styles.cms} data-website-workspace><WebsiteHome operatorId={operatorId} content={content} published={publishedContent} canSensitive={canSensitive} onOpen={openHome}/>{notice&&<p role="alert">{notice}</p>}</section>;
  if(scope==="destinations") return <section className={styles.cms} data-editing={!!active}><Button onClick={()=>{if(window.dispatchEvent(new CustomEvent("admin:before-navigation",{cancelable:true}))){setScope("homepage");setHome(true);}}}>Back to Website</Button>{destinationManager}</section>;
  const selected = websiteSections.find(s => s.id === active) ?? websiteSections[0];
  const image = selected.fields.find(f => f.kind === "image");
  const preview = `/admin/${operatorId}/website-preview?page=${publicPageBySection[selected.id]??"home"}`;
  return <section className={styles.cms} data-website-workspace data-editing={!!active}>
    <Button type="button" disabled={pending} onClick={()=>{if(unsaved){setNotice('Save or discard your changes before returning to Website.');return;}if(active){panelHistory.close();}else{setHome(true);}}}>{active?'Back to sections':'Back to Website'}</Button>
    {active&&<div className={styles.editorContext}><p>Website / {({homepage:'Homepage',pages:'Public pages',global:'Shared website',destinations:'Destinations'})[scope]}</p><h1>{ownerFieldLabel(selected.title)}</h1></div>}
    <header className={styles.toolbar}>
      <div><p className={styles.breadcrumb}>Website / {({homepage:"Homepage",destinations:"Destinations",pages:"Public pages",global:"Global"})[scope]}</p><h1>{({homepage:"Homepage content",destinations:"Destination content",pages:"Public page content",global:"Global website content"})[scope]}</h1><p className={styles.subtitle}>Preview changes before publishing.</p></div>
      <div className={styles.toolbarActions}>
        <a className={`${styles.textButton} ss-button`} href="/" target="_blank" rel="noopener noreferrer"><ButtonContent>View Website</ButtonContent></a>
        {unsaved && <Button className={styles.secondary} form={`cms-form-${dirtySection?.id ?? active ?? websiteSections[0].id}`} name="operation" value="draft" disabled={pending}>Save draft</Button>}
        {unsaved ? <Button className={styles.secondary} form={`cms-form-${dirtySection?.id}`} name="operation" value="preview" disabled={pending}>Save &amp; preview</Button> :
          <a className={`${styles.secondary} ss-button`} href={preview} target="_blank" rel="noopener noreferrer"><ButtonContent>Preview saved draft</ButtonContent></a>}
        <Button className={styles.primary} form={`cms-form-${dirtySection?.id ?? active ?? websiteSections[0].id}`} name="operation" value="publish" disabled={pending || !canPublish}>{pending ? "Saving…" : "Review & publish"}</Button>
      </div>
      <div className={styles.toolbarStatus} role="status"><span className={changed || unsaved ? styles.draftBadge : styles.badge}>{unsaved ? "Unsaved changes" : changed ? "Draft changes" : "Published"}</span><span>Last published {record.published_at ? new Date(record.published_at).toISOString().replace("T", " · ").slice(0, 18) + " UTC" : "—"}</span></div>
    </header>
    <div className={styles.sectionNavigation} aria-label="Content area">{(Object.keys(websiteEditorGroups) as Array<keyof typeof websiteEditorGroups>).map(area => <Button key={area} aria-pressed={scope === area} onClick={() => { if (unsaved || pending) { setNotice("Save or discard your edits before switching content areas."); return; } setScope(area); setActive(null); setNotice(""); }}>{({homepage:"Homepage",destinations:"Destinations",pages:"Public pages",global:"Global: contact, navigation & footer"})[area]}</Button>)}</div>
    {notice && <p className={styles.notice} role="alert">{notice}</p>}
    <details><summary>Review pending Website changes</summary>
      <p>Publishing includes this section and all saved website changes.</p>
      {hasUnlistedChanges && <p>There are also saved changes to fields outside this editor.</p>}
      {editableChanges.length > 0 && <ul>{editableChanges.map(({key,label})=><li key={key} style={{overflowWrap:"anywhere"}}><strong>{label}</strong><div>Published: {publishedContent?.[key] ?? "Not published"}</div><div>Next publication: {values[key]}</div></li>)}</ul>}
    </details>
    <div className={styles.columns}>
      <div className={styles.cards}>
        <div className={styles.listHeading}><h2>{scope === "homepage" ? "Homepage sections" : "Website sections"}</h2><span>{websiteSections.length} sections · {scope === "homepage" ? "Homepage order" : "Website content"}</span></div>
        {websiteSections.map((section, index) => {
          const draft = section.fields.some(f => content[f.key] !== publishedContent?.[f.key]);
          return <details className={styles.card} key={section.id} id={`cms-${section.id}`} data-section={section.id} data-hidden={section.fields.some(f => f.kind === "visibility") && !homepageVisible(values, section.id)} open={active === section.id}>
            <summary onClick={event => { event.preventDefault(); select(section.id); }}>
              <SectionCardHeader id={section.id} title={ownerFieldLabel(section.title)} index={index} open={active === section.id} onEdit={() => select(section.id)} draft={states[section.id]?.dirty ? "Unsaved" : draft ? "Draft changes" : undefined} visibility={
              section.fields.some(f => f.kind === "visibility") && <span className={styles.visibilityRow} onClick={event => event.stopPropagation()} onKeyDown={event => event.stopPropagation()}>

                <label><input type="checkbox" role="switch" aria-label={`Show ${section.title} ${visibilityScope(section.id)}`} checked={homepageVisible(values, section.id)} disabled={pending || (!!dirtySection && dirtySection.id !== section.id)} onChange={event => { setActive(null); setValues(current => ({...current, [`${section.id}.showOnHomepage`]: String(event.target.checked)})); }} /><span className={styles.visibilityCopy}><strong>{homepageVisible(values, section.id) ? "Visible" : "Hidden"}</strong><span>{visibilityScope(section.id)}</span></span></label>
                {dirtySection?.id === section.id && active !== section.id && <span className={styles.visibilityActions}><Button form={`cms-form-${section.id}`} name="operation" value="draft" disabled={pending}>Save draft</Button><Button type="button" disabled={pending} onClick={() => setValues(current => ({...current, ...Object.fromEntries(section.fields.map(f => [f.key, content[f.key]]))}))}>Discard</Button></span>}
              </span>} />
              {dirtySection?.id === section.id && section.fields.some(f => f.kind === "visibility" && values[f.key] !== content[f.key]) && <small className={styles.helper}>Unsaved visibility. Last saved: {homepageVisible(content, section.id) ? "Visible" : "Hidden"}. Save draft keeps changes private until you publish.</small>}
              {active !== section.id && feedback[section.id] && <span className={styles.notice} role="status">{feedback[section.id]}</span>}
            </summary>
            {(active===section.id || dirtySection?.id===section.id || (!active&&index===0))&&<Suspense fallback={<p role="status">Loading editor…</p>}><WebsiteSectionEditor key={record.updated_at} publicationSections={publicationSections} previewHref={`/admin/${operatorId}/website-preview?page=${publicPageBySection[section.id]??"home"}`} liveHref={publicPageBySection[section.id] ? `/${publicPageBySection[section.id]}` : "/"} canPublish={canPublish} destinationLinks={destinationLinks} onFeedback={onFeedback} values={values} setValues={setValues} operatorId={operatorId} sectionId={section.id} content={content} stamp={record.updated_at} onStateChange={onStateChange} /></Suspense>}
            {active===section.id&&section.id==="footer"&&footerGoogleEditor}
          </details>;
        })}
      </div>
      <aside className={styles.sidebar} aria-label="Website tools">
        <div className={styles.sideCard}><p className={styles.breadcrumb}>Draft preview</p><h2>{ownerFieldLabel(selected.title)}</h2>
          {image && content[image.key] && <Image unoptimized loading="lazy" width={480} height={270} className={styles.contextImage} src={content[image.key]} alt={`Saved ${selected.title}`} />}
          <p>{sectionConsumers[selected.id]}</p>{!unsaved&&<a className={`${styles.secondary} ss-button`} href={preview} target="_blank" rel="noopener noreferrer"><ButtonContent>Preview saved draft</ButtonContent></a>}
        </div>
        <div className={styles.sideCard}><h2>Page status</h2><dl><div><dt>Content</dt><dd>{changed ? "Saved draft changes" : "Published"}</dd></div><div><dt>Unsaved changes</dt><dd>{unsaved ? "Yes" : "No"}</dd></div></dl><p className={styles.helper}>Publishing includes all saved drafts. Hidden sections stay hidden.</p></div>
        <nav className={`${styles.sideCard} ${styles.quickNavigation}`} aria-label="Website sections"><h2>Quick navigation</h2>{websiteSections.map(s => <button type="button" key={s.id} aria-current={active === s.id ? "true" : undefined} onClick={() => select(s.id, true)}>{ownerFieldLabel(s.title)}</button>)}</nav>
      </aside>
    </div>
  </section>;
}
