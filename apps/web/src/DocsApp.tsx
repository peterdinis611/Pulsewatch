import { Activity, AlertTriangle, BookOpen, Braces, Mail, Menu, Shield, Terminal, Users } from "pulsoicon-react";
import { useEffect, useMemo, useState, type ComponentType, type ReactNode } from "react";
import { Link, NavLink, useParams } from "react-router-dom";
import type { TOCItemType } from "fumadocs-core/toc";
import { getMDXComponents } from "./mdx-components";
import { docs, docsFileFromSlugs, docsPages, type DocsPageMeta } from "./lib/source";
import { fuzzySearch } from "./search";
import { NotFoundPage } from "./ErrorPages";
import { Sheet } from "./Sheet";
import { Spinner } from "./feedback";
import { ThemeToggle } from "./theme";
import "./docs.css";

type LoadedDoc = {
  title: string;
  description?: string;
  toc?: TOCItemType[];
  body: ComponentType<{ components?: ReturnType<typeof getMDXComponents> }>;
};

const pageIcons: Record<DocsPageMeta["path"], ReactNode> = {
  "index.mdx": <BookOpen size={18} />,
  "monitory.mdx": <Activity size={18} />,
  "stavy.mdx": <AlertTriangle size={18} />,
  "emaily.mdx": <Mail size={18} />,
  "pristup.mdx": <Shield size={18} />,
  "tim.mdx": <Users size={18} />,
  "graphql.mdx": <Braces size={18} />,
  "priklady.mdx": <Terminal size={18} />,
};

function DocsNav({
  query,
  onQuery,
  hits,
  onNavigate,
}: {
  query: string;
  onQuery: (value: string) => void;
  hits: DocsPageMeta[];
  onNavigate?: () => void;
}) {
  return (
    <>
      <Link to="/docs" className="docs-brand" onClick={onNavigate}>
        <span className="docs-mark">P</span>
        <span>
          <strong>Pulsewatch</strong>
          <small>Dokumentácia</small>
        </span>
      </Link>
      <label className="docs-search">
        <span className="sr-only">Hľadať v dokumentácii</span>
        <input
          className="w-full appearance-none"
          value={query}
          onChange={(event) => onQuery(event.target.value)}
          placeholder="Hľadať v dokumentácii"
        />
      </label>
      {hits.length > 0 ? (
        <div className="docs-hits">
          {hits.map((hit) => (
            <Link
              key={hit.url}
              to={hit.url}
              onClick={() => {
                onQuery("");
                onNavigate?.();
              }}
            >
              {hit.title}
            </Link>
          ))}
        </div>
      ) : null}
      <p className="docs-kicker">Obsah</p>
      <nav className="docs-nav" aria-label="Dokumentácia">
        {docsPages.map((page) => (
          <NavLink key={page.url} to={page.url} end={page.url === "/docs"} onClick={onNavigate}>
            {pageIcons[page.path]}
            <span>{page.title}</span>
          </NavLink>
        ))}
      </nav>
      <div className="docs-side-foot">
        <Link to="/app" onClick={onNavigate}>
          Dashboard
        </Link>
        <Link to="/" onClick={onNavigate}>
          Úvod webu
        </Link>
      </div>
    </>
  );
}

export function DocsApp() {
  const params = useParams();
  const slugs = (params["*"] ?? "").split("/").filter(Boolean);
  const file = docsFileFromSlugs(slugs);
  const page = docs.getPage(file);
  const meta = docsPages.find((item) => item.path === file);
  const [doc, setDoc] = useState<LoadedDoc | null>(null);
  const [missing, setMissing] = useState(false);
  const [query, setQuery] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [compact, setCompact] = useState(() => window.matchMedia("(max-width: 980px)").matches);

  useEffect(() => {
    const media = window.matchMedia("(max-width: 980px)");
    const sync = () => {
      setCompact(media.matches);
      if (!media.matches) {
        setMenuOpen(false);
      }
    };
    sync();
    media.addEventListener("change", sync);
    return () => media.removeEventListener("change", sync);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setDoc(null);
    setMissing(false);
    if (!page || !meta) {
      setMissing(true);
      return;
    }
    void page.load().then((loaded) => {
      if (cancelled) {
        return;
      }
      const next: LoadedDoc = {
        title: meta.title,
        body: page.body,
      };
      if (meta.description) {
        next.description = meta.description;
      }
      if (loaded.toc) {
        next.toc = loaded.toc;
      }
      setDoc(next);
    });
    return () => {
      cancelled = true;
    };
  }, [file, meta, page]);

  const hits = useMemo(() => {
    if (!query.trim()) {
      return [];
    }
    return fuzzySearch(docsPages, query, ["title", "description"], 6);
  }, [query]);

  const MDX = doc?.body;
  const index = docsPages.findIndex((item) => item.path === file);
  const previous = index > 0 ? docsPages[index - 1] : undefined;
  const next = index >= 0 ? docsPages[index + 1] : undefined;

  return (
    <div className="docs-app min-h-screen">
      {compact ? null : (
        <aside className="docs-side">
          <DocsNav query={query} onQuery={setQuery} hits={hits} />
        </aside>
      )}
      <div className="docs-main">
        <header className="docs-top">
          {compact ? (
            <button
              type="button"
              className="docs-menu"
              aria-label={menuOpen ? "Zavrieť menu" : "Otvoriť menu"}
              aria-expanded={menuOpen}
              onClick={() => setMenuOpen((open) => !open)}
            >
              <Menu size={20} />
            </button>
          ) : null}
          <p className="docs-crumb">
            Dokumentácia
            <span>/</span>
            {missing ? "Nenájdené" : (meta?.title ?? "Úvod")}
          </p>
          <ThemeToggle />
        </header>
        <div className="docs-body">
          <article className="docs-article">
            {missing ? (
              <NotFoundPage
                embedded
                kicker="Dokumentácia"
                title="Táto kapitola tu nie je."
                copy="Skontroluj odkaz, alebo vyber stránku v obsahu dokumentácie."
              />
            ) : doc && MDX ? (
              <>
                <p className="kicker">
                  {String(index + 1).padStart(2, "0")} / {String(docsPages.length).padStart(2, "0")}
                </p>
                <h1>{doc.title}</h1>
                {doc.description ? <p className="docs-lead">{doc.description}</p> : null}
                <div className="docs-prose">
                  <MDX components={getMDXComponents()} />
                </div>
                <div className="docs-pager">
                  {previous ? (
                    <Link to={previous.url} className="docs-pager-card">
                      <small>Predošlá</small>
                      <strong>{previous.title}</strong>
                    </Link>
                  ) : (
                    <span />
                  )}
                  {next ? (
                    <Link to={next.url} className="docs-pager-card next">
                      <small>Ďalšia</small>
                      <strong>{next.title}</strong>
                    </Link>
                  ) : null}
                </div>
              </>
            ) : (
              <div className="docs-loading" role="status">
                <Spinner label="Načítavam dokumentáciu" />
                <p className="kicker">Načítavam dokumentáciu</p>
                <div className="docs-skeleton" />
                <div className="docs-skeleton short" />
                <div className="docs-skeleton" />
              </div>
            )}
          </article>
          {!missing && doc?.toc && doc.toc.length > 0 ? (
            <nav className="docs-toc" aria-label="Na tejto stránke">
              <p className="docs-kicker">Na tejto stránke</p>
              {doc.toc.map((item) => (
                <a key={item.url} href={item.url} className={item.depth > 2 ? "deep" : undefined}>
                  {item.title}
                </a>
              ))}
            </nav>
          ) : null}
        </div>
      </div>
      <Sheet open={compact && menuOpen} onOpenChange={setMenuOpen} title="Dokumentácia" tone="side" id="docs-menu">
        <div className="docs-sheet">
          <DocsNav query={query} onQuery={setQuery} hits={hits} onNavigate={() => setMenuOpen(false)} />
        </div>
      </Sheet>
    </div>
  );
}
