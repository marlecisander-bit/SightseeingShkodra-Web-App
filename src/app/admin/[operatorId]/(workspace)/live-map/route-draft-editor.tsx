'use client';

import {useState,type FormEvent} from 'react';
import type {FeatureCollection,Feature,Point,LineString} from 'geojson';
import {PublishedRoutePreview} from '@/modules/tracking/shared-map';
import {projectPublishedMap} from '@/modules/tracking/published-map';
import {routeItinerary} from '@/modules/tracking/route-itinerary';

type Props = {draftKey:string;version:number;source:unknown};

function asDraft(value: unknown): FeatureCollection | null {
  const map = projectPublishedMap(value);
  if (map.state !== 'ready' || map.routes.length !== 1 || !map.points.some(point=>point.kind === 'stop')) return null;
  const draft = value as FeatureCollection;
  const features = draft.features.filter(feature => feature.properties?.active !== false);
  return features.filter(feature => feature.geometry.type === 'LineString').length === 1 ? draft : null;
}

export function RouteDraftEditor({draftKey,version,source}:Props) {
  const [draft,setDraft] = useState(()=>asDraft(source));
  const [selected,setSelected] = useState<string>();
  const [message,setMessage] = useState('');
  if (!draft) return <p>This route cannot be opened as a native draft.</p>;

  const map = projectPublishedMap(draft);
  const {stops} = routeItinerary(null,map,[]);
  const current = draft.features.find((feature):feature is Feature<Point> =>
    feature.geometry.type === 'Point' && feature.properties?.objectId === selected);
  const line = draft.features.find((feature):feature is Feature<LineString> =>
    feature.geometry.type === 'LineString' && feature.properties?.active !== false);

  function applyStop(event:FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!current || !draft) return;
    const fields = new FormData(event.currentTarget);
    const name = String(fields.get('name')).trim();
    const [longitude,latitude] = ['longitude','latitude'].map(key => Number(fields.get(key)));
    if (!name || !Number.isFinite(longitude) || !Number.isFinite(latitude) || Math.abs(longitude)>180 || Math.abs(latitude)>90) {
      setMessage('Enter a stop name and valid coordinates.'); return;
    }
    const properties = {...current.properties,name};
    const role = fields.get('role');
    const point = {...properties,stopType:role || undefined};
    const coordinates = [longitude,latitude,...current.geometry.coordinates.slice(2)];
    setDraft({...draft,features:draft.features.map(feature=>feature===current ?
      {...current,properties:point,geometry:{...current.geometry,coordinates}} : feature)});
    setMessage('Stop updated in the draft.');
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
      setDraft(saved);setSelected(undefined);setMessage('Saved draft loaded.');
    } catch { setMessage('The saved draft could not be opened.'); }
  }

  function download() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(draft,null,2)],{type:'application/geo+json'}));
    const link = document.createElement('a');
    link.href=url;link.download=`route-${version}-draft.geojson`;link.click();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }

  return <div>
    <h3>Edit draft from version {version}</h3>
    <p>Draft changes stay in this browser until you download them.</p>
    <PublishedRoutePreview map={map}/>
    <label>Stop to edit <select value={selected ?? ''} onChange={event=>setSelected(event.target.value || undefined)}>
      <option value="">Choose a stop</option>
      {stops.map(stop=><option value={stop.id} key={stop.id}>{stop.name}</option>)}
    </select></label>
    {current && <form key={selected} onSubmit={applyStop}>
      <label>Name <input name="name" required maxLength={100} defaultValue={current.properties?.name}/></label>
      <label>Role <select name="role" defaultValue={current.properties?.stopType ?? ''}>
        <option value="">Unspecified</option><option value="boarding">Boarding</option>
        <option value="photo_stop">Photo stop</option><option value="pass_by">Pass-by</option>
      </select></label>
      <label>Latitude <input name="latitude" type="number" required min={-90} max={90} step="any" defaultValue={current.geometry.coordinates[1]}/></label>
      <label>Longitude <input name="longitude" type="number" required min={-180} max={180} step="any" defaultValue={current.geometry.coordinates[0]}/></label>
      <button type="submit">Apply stop changes</button>
    </form>}
    <label>Replace road trace <input type="file" accept=".geojson,.json" onChange={event=>{
      void importRoad(event.target.files?.[0]);event.target.value='';
    }}/></label>
    <div>
      <button type="button" onClick={saveLocal}>Save in this browser</button>{' '}
      <button type="button" onClick={loadLocal}>Load saved draft</button>{' '}
      <button type="button" onClick={download}>Download draft GeoJSON</button>
    </div>
    <p role="status">{message}</p>
  </div>;
}
