'use client';

import {useState} from 'react';
import {SubmitButton} from '../../submit-button';

type Route = {id:number; name:string; slugs:string[]};
type Product = {
  id:string;
  slug:string;
  title:string;
  schedules:{id:string; start_date:string; end_date:string}[];
};

export function SeasonRouteFields({routes,products,initialVersion}:{routes:Route[]; products:Product[]; initialVersion?:string}) {
  const [version,setVersion] = useState(initialVersion ?? '');
  const matchingProducts = products.filter(product => product.schedules.length);
  const choices = routes.filter(route => matchingProducts.some(product => route.slugs.includes(product.slug)));
  const selected = choices.find(route => String(route.id) === version);
  if (!choices.length) return <p>No published routes with matching active schedules are available.</p>;

  return <>
    <fieldset>
      <legend>Published route</legend>
      {choices.map(route=><div key={route.id}>
        <label>
          <input type="radio" name="version" value={route.id} required
            checked={selected?.id === route.id} onChange={event=>setVersion(event.target.value)}/>
          {' '}{route.name} · Version {route.id}
        </label>
      </div>)}
    </fieldset>
    {selected && <fieldset key={selected.id}>
      <legend>Offers and schedules</legend>
      {matchingProducts.filter(product=>selected.slugs.includes(product.slug)).map(product=><label key={product.id}>
        {product.title}
        <select name="offers" defaultValue={product.schedules.length === 1 ? `${product.id}:${product.schedules[0].id}` : ''}>
          <option value="">Exclude offer</option>
          {product.schedules.map(schedule=><option key={schedule.id} value={`${product.id}:${schedule.id}`}>
            {schedule.start_date} to {schedule.end_date}
          </option>)}
        </select>
      </label>)}
    </fieldset>}
    <SubmitButton disabled={!selected}>Save draft and preview</SubmitButton>
  </>;
}
