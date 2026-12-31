'use client';

import { usePublicLocale } from './public-locale';
import guidance from './visitor-guidance.json';
import { ActionCard, ActionCardGrid, actionIconForPath } from './action-card';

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
      <ActionCardGrid>
        {links.map(([href, label]) => (
          <ActionCard key={href} href={href} icon={actionIconForPath(href)} label={label}/>
        ))}
      </ActionCardGrid>
    </section>
  );
}
