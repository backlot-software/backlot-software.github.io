import type { Source } from './markdown';

/** Renders source links from the `SourceTemplate` component. */
export const renderSources = (sources: Source[]) => {
  const template = document.querySelector<HTMLTemplateElement>('template[data-source-template]')!;
  return sources.map(({ title, href }) => {
    const link = template.content.firstElementChild!.cloneNode(true) as HTMLAnchorElement;
    link.href = href;
    link.querySelector('[data-source-title]')!.textContent = title;
    return link;
  });
};
