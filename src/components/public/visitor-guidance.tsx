'use client';

import { PublicLink, usePublicLocale } from './public-locale';
import guidance from './visitor-guidance.json';

export function VisitorGuidance({ page }: { page: keyof typeof guidance }) {
  const { sections, links } = guidance[page][usePublicLocale()];
  return (
    <section style={{ maxWidth: '65ch', marginBlock: '1.25rem', lineHeight: 1.55 }}>
      {sections.map(([question, answer]) => (
        <details key={question} style={{ paddingBlock: '0.5rem' }}>
          <summary style={{ cursor: 'pointer', fontWeight: 600 }}>{question}</summary>
          <p>{answer}</p>
        </details>
      ))}
      <p style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem 1rem' }}>
        {links.map(([href, label]) => (
          <PublicLink key={href} href={href} prefetch={false} style={{ textDecoration: 'underline' }}>{label}</PublicLink>
        ))}
      </p>
    </section>
  );
}
