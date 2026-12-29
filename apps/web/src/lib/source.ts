import { defineDocs } from "fumadocs-mdx/macro";
import type { Root } from "fumadocs-core/page-tree";

export const docs = defineDocs({
  dir: "content/docs",
});

export const docsPages = [
  { path: "index.mdx", url: "/docs", title: "Úvod", description: "Ako Pulsewatch sleduje dostupnosť jedného tímu, s ukážkami z lokálneho dema." },
  { path: "monitory.mdx", url: "/docs/monitory", title: "Monitory", description: "Typy kontrol, intervaly, prahy, heartbeat a konkrétne nastavenia z dema." },
  { path: "stavy.mdx", url: "/docs/stavy", title: "Stavy a výpadky", description: "Ako sa počíta UP, DOWN, PAUSED a UNKNOWN a kedy vzniká incident." },
  { path: "emaily.mdx", url: "/docs/emaily", title: "E-maily", description: "Fronta notifikácií, pokusy o odoslanie, stavy doručenia a payloady z dema." },
  { path: "pristup.mdx", url: "/docs/pristup", title: "Prístup", description: "Relácia, role, zatvorená registrácia, onboarding, tím a prihlásenie do lokálneho dema." },
  { path: "tim.mdx", url: "/docs/tim", title: "Tím a audit", description: "Ako admin pridá ľudí do tímu a kde vidieť, kto zmenu spravil." },
  { path: "graphql.mdx", url: "/docs/graphql", title: "GraphQL", description: "Verejné API dashboardu, interné API, heartbeat a query z dema." },
  { path: "priklady.mdx", url: "/docs/priklady", title: "Príklady", description: "Curl, GraphQL, health, TLS, e-mail a heartbeat z lokálneho dema." },
] as const;

export type DocsPageMeta = (typeof docsPages)[number];

export const docsTree: Root = {
  name: "Pulsewatch",
  children: docsPages.map((page) => ({
    type: "page",
    name: page.title,
    url: page.url,
  })),
};

export function docsFileFromSlugs(slugs: string[]): string {
  return slugs.length === 0 ? "index.mdx" : `${slugs.join("/")}.mdx`;
}
