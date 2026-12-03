'use client';

import {useState,useTransition,type FormEvent} from 'react';
import type {FeatureCollection,Feature,Point,LineString} from 'geojson';
import {PublishedRoutePreview} from '@/modules/tracking/shared-map';
import {projectPublishedMap,type Coordinate} from '@/modules/tracking/published-map';
import {routeItinerary} from '@/modules/tracking/route-itinerary';

import Link from 'next/link';
import {saveRouteDraft,publishRouteDraft} from './route-draft-actions';

type SharedDraft = {revision:number;map_data:unknown;published_version:number|null};
type Props = {draftKey:string;version:number;source:unknown;operatorId:string;sharedAvailable:boolean;sharedDraft?:SharedDraft|null};

function asDraft(value: unknown): FeatureCollection | null {
  const map = projectPublishedMap(value);
  if (map.state !== 'ready' || map.routes.length !== 1 || !map.points.some(point=>point.kind === 'stop')) return null;
  const draft = value as FeatureCollection;
  const features = draft.features.filter(feature => feature.properties?.active !== false);
  return features.filter(feature => feature.geometry.type === 'LineString').length === 1 ? draft : null;
}

function startingDraft(source:unknown,version:number) {
  const draft=asDraft(source);
  if (!draft || version!==121) return draft;
  return {...draft,features:draft.features.map(feature=>feature.geometry.type==='LineString' &&
    feature.properties?.active!==false && !feature.properties?.productSlug ?
    {...feature,properties:{...feature.properties,productSlug:'hop-on-hop-off-daily-ticket'}} : feature)};
}

export function RouteDraftEditor({draftKey,version,source,operatorId,sharedAvailable,sharedDraft}:Props) {
  const [draft,setDraft] = useState(()=>startingDraft(sharedDraft?.map_data??source,version));
  const [savedDraft,setSavedDraft] = useState(draft);
  const [revision,setRevision] = useState(sharedDraft?.revision??null);
  const [publishedVersion,setPublishedVersion] = useState(sharedDraft?.published_version??null);
  const [busy,startTransition] = useTransition();
  const [selected,setSelected] = useState<string>();
  const [message,setMessage] = useState('');
  if (!draft) return <p>This route cannot be opened as a native draft.</p>;

  const map = projectPublishedMap(draft);
  const {stops} = routeItinerary(null,map,[]);
  const current = draft.features.find((feature):feature is Feature<Point> =>
    feature.geometry.type === 'Point' && feature.properties?.objectId === selected);
  const line = draft.features.find((feature):feature is Feature<LineString> =>
    feature.geometry.type === 'LineString' && feature.properties?.active !== false);

  function replaceStops(order:string[], changed?:Feature<Point>, removed?:string) {
    if (!draft || !line) return;
    const numbers = new Map(order.map((id,index)=>[id,index+1]));
    const closesInSequence = line.properties?.productSlug !== 'sightseeing-tour-loop';
    const features = draft.features.filter(feature=>!removed || feature.properties?.objectId !== removed)
      .map(feature=>feature.properties?.objectId === changed?.properties?.objectId && changed ? changed : feature);
    if (changed && !features.includes(changed)) features.push(changed);
    setDraft({...draft,features:features.map(feature=>{
      if (feature === line) return {...line,properties:{...line.properties,
        stopSequence:closesInSequence ? [...order,order[0]] : order}};
      const number = numbers.get(feature.properties?.objectId);
      return number ? {...feature,properties:{...feature.properties,stopNumber:number}} : feature;
    })});
  }

  function applyStop(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft) return;
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get('name')).trim();
    const [longitude,latitude] = ['longitude','latitude'].map(key => Number(fields.get(key)));
    if (!name || !Number.isFinite(longitude) || !Number.isFinite(latitude) || Math.abs(longitude)>180 || Math.abs(latitude)>90) {
      setMessage('Enter a stop name and valid coordinates.'); return;
    }
    const id = current?.properties?.objectId ?? `point_${crypto.randomUUID()}`;
    const point:Feature<Point> = {type:'Feature',properties:{...current?.properties,objectId:id,
      objectType:'point',pointType:'stop',name,stopType:fields.get('role') || undefined},
    geometry:{type:'Point',coordinates:[longitude,latitude,...current?.geometry.coordinates.slice(2)??[]]}};
    const order=stops.map(stop=>stop.id);
    replaceStops(current ? order : [...order,id],point);
    setSelected(id);
    setMessage(current ? 'Stop updated in the draft.' : 'Stop added to the draft.');
  }

  function moveStop(offset:number) {
    const order = stops.map(stop=>stop.id);
    const index = order.indexOf(selected ?? '');
    const next = index+offset;
    if (index<0 || next<0 || next>=order.length) return;
    [order[index],order[next]] = [order[next],order[index]];
    replaceStops(order);
    setMessage('Stop order updated in the draft.');
  }

  function removeStop() {
    if (!selected || stops.length<=1) return;
    replaceStops(stops.filter(stop=>stop.id!==selected).map(stop=>stop.id),undefined,selected);
    setSelected(undefined);
    setMessage('Stop removed from the draft.');
  }

  function moveStopOnMap(id:string,[latitude,longitude]:Coordinate) {
    const feature = draft?.features.find((item):item is Feature<Point> =>
      item.geometry.type==='Point' && item.properties?.objectId===id);
    if (!feature) return;
    replaceStops(stops.map(stop=>stop.id),{...feature,geometry:{...feature.geometry,
      coordinates:[longitude,latitude,...feature.geometry.coordinates.slice(2)]}});
    setSelected(undefined);
    setMessage('Stop moved in the draft.');
  }

  async function importRoad(file:File | undefined) {
    if (!file || !line || !draft) return;
    if (file.size > 5_000_000) { setMessage('Choose a GeoJSON file smaller than 5 MB.'); return; }
    try {
      const data = JSON.parse(await file.text());
      const geometry = data?.type === 'Feature' ? data.geometry : data;
      if (geometry?.type !== 'LineString') throw Error();
      const updated = {...draft,features:draft.features.map(feature=>feature===line ? {...line,geometry} : feature)};
      if (!asDraft(updated)) throw Error();
      setDraft(currentDraft=>currentDraft === draft ? updated : currentDraft);
      setMessage('Imported road trace. Check that the stops still line up with the route.');
    } catch { setMessage('Choose a valid GeoJSON LineString or LineString feature.'); }
  }

  function saveLocal() {
    try {
      localStorage.setItem(draftKey,JSON.stringify(draft));
      setMessage('Draft saved in this browser.');
    } catch { setMessage('Browser storage is unavailable. Download the GeoJSON to keep this draft.'); }
  }

  function loadLocal() {
    try {
      const saved = asDraft(JSON.parse(localStorage.getItem(draftKey) ?? 'null'));
      if (!saved) { setMessage('No valid draft is saved for this version in this browser.'); return; }
      setDraft(startingDraft(saved,version));setSelected(undefined);setMessage('Saved draft loaded.');
    } catch { setMessage('The saved draft could not be opened.'); }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(draft,null,2)],{type:'application/geo+json'}));
    const link = document.createElement('a');
    link.href=url;link.download=`route-${version}-draft.geojson`;link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  function saveShared() {
    startTransition(async()=>{
      const result=await saveRouteDraft(operatorId,version,revision,draft);
      if (result.error) { setMessage(result.error); return; }
      setRevision(result.revision??null);
      setSavedDraft(draft);
      setPublishedVersion(null);
      setMessage('Shared draft saved.');
    });
  }

  function publishShared() {
    if (revision===null || draft!==savedDraft || !window.confirm('Publish this saved route version for season selection? The public default will stay in place.')) return;
    startTransition(async()=>{
      const result=await publishRouteDraft(operatorId,version,revision);
      if (result.error) { setMessage(result.error); return; }
      setPublishedVersion(result.publishedVersion??null);
      setMessage('Published for season selection.');
    });
  }

  return <div>
    <h3>Edit draft from version {version}</h3>
    <p>{sharedAvailable ? 'Save a shared draft for other tracking administrators.' : 'Connect a tracking account to use shared drafts. Changes can also be saved in this browser.'}</p>
    <PublishedRoutePreview map={map} onStopMove={moveStopOnMap}/>
    <p>Drag a marker on the map or choose a stop to edit its details.</p>
    <label>Stop to edit <select value={selected ?? ''} onChange={event=>setSelected(event.target.value || undefined)}>
      <option value="">Choose a stop</option><option value="new">Add a stop</option>
      {stops.map(stop=><option value={stop.id} key={stop.id}>{stop.name}</option>)}
    </select></label>
    {(current || selected==='new') && <form key={selected} onSubmit={applyStop}>
      <label>Name <input name="name" required maxLength={100} defaultValue={current?.properties?.name}/></label>
      <label>Role <select name="role" defaultValue={current?.properties?.stopType ?? ''}>
        <option value="">Unspecified</option><option value="boarding">Boarding</option>
        <option value="photo_stop">Photo stop</option><option value="pass_by">Pass-by</option>
      </select></label>
      <label>Latitude <input name="latitude" type="number" required min={-90} max={90} step="any" defaultValue={current?.geometry.coordinates[1]}/></label>
      <label>Longitude <input name="longitude" type="number" required min={-180} max={180} step="any" defaultValue={current?.geometry.coordinates[0]}/></label>
      <button type="submit">{current ? 'Apply stop changes' : 'Add stop'}</button>
      {current && <div>
        <button type="button" disabled={stops[0]?.id===selected} onClick={()=>moveStop(-1)}>Move stop up</button>{' '}
        <button type="button" disabled={stops.at(-1)?.id===selected} onClick={()=>moveStop(1)}>Move stop down</button>{' '}
        <button type="button" disabled={stops.length<=1} onClick={removeStop}>Remove stop from draft</button>
      </div>}
    </form>}
    <label>Replace road trace <input type="file" accept=".geojson,.json" onChange={event=>{
      void importRoad(event.target.files?.[0]);event.target.value='';
    }}/></label>
    <div>
      <button type="button" onClick={saveLocal}>Save in this browser</button>{' '}
      <button type="button" onClick={loadLocal}>Load saved draft</button>{' '}
      <button type="button" onClick={download}>Download draft GeoJSON</button>
    </div>
    {sharedAvailable && <div>
      <button type="button" disabled={busy || (revision!==null && draft===savedDraft)} onClick={saveShared}>Save shared draft</button>{' '}
      <button type="button" disabled={busy || revision===null || draft!==savedDraft || publishedVersion!==null} onClick={publishShared}>Publish route version</button>
    </div>}
    {publishedVersion!==null && <p>Published version {publishedVersion}. <Link href={`/admin/${operatorId}/seasons?route=${publishedVersion}`}>Use in a season plan</Link></p>}
    <p role="status">{message}</p>
  </div>;
}
