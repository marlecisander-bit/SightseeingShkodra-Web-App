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

export function SeasonRouteFields({routes,products}:{routes:Route[]; products:Product[]}) {
  const [version,setVersion] = useState('');
  const matchingProducts = products.filter(product => product.schedules.length);
  const choices = routes.filter(route => matchingProducts.some(product => route.slugs.includes(product.slug)));
  const selected = choices.find(route => String(route.id) === version);
  if (!choices.length) return <p>No published routes with matching active schedules are available.</p>;

  return <>
    <label>Published route
      <select name="version" required value={version} onChange={event=>setVersion(event.target.value)}>
        <option value="">Select a route</option>
        {choices.map(route=><option key={route.id} value={route.id}>{route.name} · Version {route.id}</option>)}
      </select>
    </label>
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
