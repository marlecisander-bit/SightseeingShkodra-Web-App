'use client';

import { PublicLink, usePublicLocale } from './public-locale';
import guidance from './visitor-guidance.json';

export function VisitorGuidance({ page }: { page: keyof typeof guidance }) {
  const { sections, links } = guidance[page][usePublicLocale()];
  return (
    <section className="p-guidance">
      {sections.map(([question, answer]) => (
        <details key={question}>
          <summary>{question}</summary>
          <p>{answer}</p>
        </details>
      ))}
      <p>
        {links.map(([href, label]) => (
          <PublicLink key={href} href={href} prefetch={false}>{label}</PublicLink>
        ))}
      </p>
    </section>
  );
}
