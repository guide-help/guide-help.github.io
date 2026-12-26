import { Fragment, useEffect, useMemo, useState } from "react";
import { ChevronRight, FileText, Menu, PanelLeftClose, ExternalLink, Link as LinkIcon } from "lucide-react";

type RichRun = {
  plain_text?: string;
  href?: string | null;
  text?: { content?: string; link?: { url: string } | null };
  annotations?: { bold?: boolean; italic?: boolean; strikethrough?: boolean; underline?: boolean; code?: boolean; color?: string };
  emojiUrl?: string;
};
type Block = {
  id?: string; type: string; text?: string; rich_text?: RichRun[]; language?: string;
  url?: string; caption?: string; checked?: boolean; children?: Block[];
  page_id?: string; title?: string; cells?: RichRun[][]; width?: number;
};
type PageGroup = { id: string; title: string; pages: Page[]; groups?: PageGroup[] };
type Page = { id: string; title: string; slug?: string; icon?: string; iconUrl?: string; blocks: Block[]; children?: Page[]; groups?: PageGroup[] };
type Site = { title: string; pages: Page[] };
const emptySite: Site = { title: "База знаний", pages: [] };

// Convert old mirror-generated page/block URLs to their original Notion URLs.
function originalNotionUrl(value?: string | null): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (!["guide-help.github.io", "www.guide-help.github.io"].includes(url.hostname.toLowerCase())) return value;
    const pageId = url.pathname.split("/").filter(Boolean)[0]?.replace(/-/g, "");
    if (!pageId || !/^[a-f0-9]{32}$/i.test(pageId)) return value;
    const notionUrl = new URL(`https://help-guide.notion.site/${pageId}`);
    notionUrl.hash = url.hash;
    notionUrl.search = url.search;
    return notionUrl.toString();
  } catch {
    return value;
  }
}


function blockDomId(id?: string) { return id?.replace(/-/g, "") || undefined; }

function collectHeadings(blocks: Block[]): { id: string; title: string; rich_text?: RichRun[]; level: number }[] {
  return blocks.flatMap(block => {
    const title = block.text ?? block.rich_text?.map(run => run.plain_text ?? run.text?.content ?? "").join("") ?? "";
    const hasEmojiImage = block.rich_text?.some(run => !!run.emojiUrl) ?? false;
    const own = block.type === "heading_1" && block.id && (title.trim() || hasEmojiImage)
      ? [{ id: blockDomId(block.id)!, title: title.trim(), rich_text: block.rich_text, level: Math.min(3, Math.max(1, (title.trim().match(/^\\s*\\d+(?:\\.\\d+)+/)?.[0].match(/\\./g)?.length ?? 0) + 1)) }]
      : [];
    // Headings inside Notion toggles are hidden until expanded, so keep them out of the TOC.
    const nested = block.type === "toggle" ? [] : collectHeadings(block.children ?? []);
    return [...own, ...nested];
  });
}

function mirrorNotionHref(value: string | null | undefined, pagesById: Map<string, Page>, currentPageId?: string): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value, window.location.origin);
    const host = url.hostname.toLowerCase();
    const isNotion = host === "notion.so" || host.endsWith(".notion.so") || host === "notion.site" || host.endsWith(".notion.site") || host === "app.notion.com" || host === "guide-help.github.io" || host === "www.guide-help.github.io";
    if (!isNotion) return value;
    const pathMatch = url.pathname.match(/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}|[a-f0-9]{32}/i);
    const rawPageId = pathMatch?.[0] || url.searchParams.get("page");
    const pathSlug = decodeURIComponent(url.pathname.replace(/^\/+|\/+$/g, ""));
    const isMirrorHost = host === "guide-help.github.io" || host === "www.guide-help.github.io";
    const page = rawPageId
      ? [...pagesById.values()].find(item => item.id.replace(/-/g, "").toLowerCase() === rawPageId.replace(/-/g, "").toLowerCase())
      : pathSlug
        ? [...pagesById.values()].find(item => item.slug === pathSlug)
        : isMirrorHost
          ? [...pagesById.values()].find(item => item.slug === "")
          : currentPageId ? pagesById.get(currentPageId) : undefined;
    if (!page) return value;
    const route = page.slug ? `/${encodeURIComponent(page.slug)}/` : "/";
    return route + url.hash;
  } catch {
    return value;
  }
}

function flatten(pages: Page[]): Page[] { return pages.flatMap(page => [page, ...flatten(page.children ?? []), ...(page.groups ?? []).flatMap(group => flatten(group.pages))]); }
function findPagePath(pages: Page[], targetId: string, parents: Page[] = []): Page[] {
  for (const page of pages) {
    const path = [...parents, page];
    if (page.id === targetId) return path;
    const nested = findPagePath(page.children ?? [], targetId, path);
    if (nested.length) return nested;
    for (const group of page.groups ?? []) {
      const grouped = findPagePath(group.pages, targetId, path);
      if (grouped.length) return grouped;
      for (const nestedGroup of group.groups ?? []) {
        const nestedGrouped = findPagePath(nestedGroup.pages, targetId, path);
        if (nestedGrouped.length) return nestedGrouped;
      }
    }
  }
  return [];
}

function RichText({ runs, fallback = "", pagesById, currentPageId }: { runs?: RichRun[]; fallback?: string; pagesById: Map<string, Page>; currentPageId?: string }) {
  if (!runs?.length) return <>{fallback}</>;
  return <>{runs.map((run, i) => {
    const a = run.annotations ?? {};
    const style: React.CSSProperties = {};
    if (a.bold) style.fontWeight = 600;
    if (a.italic) style.fontStyle = "italic";
    if (a.underline) style.textDecoration = "underline";
    if (a.strikethrough) style.textDecoration = style.textDecoration ? style.textDecoration + " line-through" : "line-through";
    if (a.code) style.fontFamily = "ui-monospace, SFMono-Regular, Menlo, monospace";
    if (a.color && a.color !== "default") {
      const colors: Record<string, string> = { gray:"#9b9a97", brown:"#9f6b53", orange:"#d9730d", yellow:"#cb912f", green:"#448361", blue:"#337ea9", purple:"#9065b0", pink:"#c14c8a", red:"#d44c47", gray_background:"#f1f1ef", brown_background:"#f4eeee", orange_background:"#faebdd", yellow_background:"#fbf3db", green_background:"#edf3ec", blue_background:"#e7f3f8", purple_background:"#f6f3f9", pink_background:"#f9f0f5", red_background:"#fbe4e4" };
      if (a.color.endsWith("_background")) style.backgroundColor = colors[a.color];
      else style.color = colors[a.color] ?? "inherit";
    }
    const content = run.plain_text ?? run.text?.content ?? "";
    const textWithBreaks = content.split(/\r\n|\n|\r/).flatMap((part, index) =>
      index === 0 ? [part] : [<br key={`br-${i}-${index}`} />, part]
    );
    const node = run.emojiUrl
      ? <img key={i} className="inline-custom-emoji" src={run.emojiUrl} alt={content || "emoji"} title={content} />
      : a.code
        ? <code key={i} className="notion-inline-code" style={style}>{textWithBreaks}</code>
        : <span key={i} style={style}>{textWithBreaks}</span>;
    const href = mirrorNotionHref(run.href ?? run.text?.link?.url, pagesById, currentPageId);
    return href ? <a key={i} href={href}>{node}</a> : node;
  })}</>;
}

function pageShareUrl(page: Page) {
  const route = page.slug ? `/${encodeURIComponent(page.slug)}/` : "/";
  return new URL(route, window.location.origin).toString();
}
function PageTree({ pages, activeId, onSelect, depth = 0 }: { pages: Page[]; activeId: string; onSelect: (id: string) => void; depth?: number }) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  return <div className="tree">{pages.map(page => {
    const hasChildren = !!page.children?.length || !!page.groups?.length;
    const isExpanded = expanded[page.id] ?? !!(page.icon || page.iconUrl);
    return <div key={page.id}>
      <div className={`tree-row ${activeId === page.id ? "active" : ""} ${page.slug === "amnezia-premium" ? "premium-row" : ""}`} style={{paddingLeft: 5 + depth * 14}}>
        {hasChildren ? <button className="tree-chevron" aria-label={isExpanded ? "Свернуть" : "Развернуть"} onClick={() => setExpanded(old => ({...old,[page.id]:!isExpanded}))}><ChevronRight size={14} style={{transform:isExpanded ? "rotate(90deg)" : undefined}}/></button> : <span className="chevron-spacer"/>}
        <button className="tree-page" onClick={() => onSelect(page.id)}><PageIcon page={page}/><span>{page.slug === "amnezia-premium" && page.title.toLowerCase().endsWith("premium") ? <>{page.title.slice(0, -7)}<span className="premium-word">{page.title.slice(-7)}</span></> : page.title}</span></button>
        <button className="tree-share" type="button" title="Скопировать ссылку на страницу" aria-label={`Скопировать ссылку на страницу «${page.title}»`} onClick={() => { const url = pageShareUrl(page); if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url).catch(() => window.prompt("Скопируйте ссылку на страницу:", url)); else window.prompt("Скопируйте ссылку на страницу:", url); }}><LinkIcon size={13}/></button>
      </div>
      {hasChildren && isExpanded && <div className="tree-children">
        {page.children?.length ? <PageTree pages={page.children} activeId={activeId} onSelect={onSelect} depth={depth + 1}/> : null}
        {page.groups?.length ? <PageGroups groups={page.groups} activeId={activeId} onSelect={onSelect} depth={depth + 1}/> : null}
      </div>}
    </div>;
  })}</div>;
}
function PageGroups({ groups, activeId, onSelect, depth }: { groups: PageGroup[]; activeId: string; onSelect: (id: string) => void; depth: number }) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  return <div className="tree">{groups.map(group => {
    const isExpanded = expanded[group.id] ?? false;
    const hasContents = !!group.pages.length || !!group.groups?.length;
    return <div key={group.id}>
      <div className="tree-row" style={{paddingLeft:5 + depth * 14 + 23}}>
        {hasContents ? <button className="tree-chevron" aria-label={isExpanded ? "Свернуть" : "Развернуть"} onClick={() => setExpanded(old => ({...old,[group.id]:!isExpanded}))}><ChevronRight size={14} style={{transform:isExpanded ? "rotate(90deg)" : undefined}}/></button> : <span className="chevron-spacer"/>}
        <button className="tree-page" onClick={() => setExpanded(old => ({...old,[group.id]:!isExpanded}))}><span>{group.title}</span></button>
      </div>
      {hasContents && isExpanded && <div className="tree-children">
        {group.pages.length ? <PageTree pages={group.pages} activeId={activeId} onSelect={onSelect} depth={depth + 1}/> : null}
        {group.groups?.length ? <PageGroups groups={group.groups} activeId={activeId} onSelect={onSelect} depth={depth + 1}/> : null}
      </div>}
    </div>;
  })}</div>;
}

function PageIcon({ page, fallback = "📄" }: { page?: Page; fallback?: string }) {
  return page?.iconUrl ? <img className="page-icon-image" src={page.iconUrl} alt="" /> : <span className="page-icon">{page?.icon || fallback}</span>;
}

function renderBlock(block: Block, index: number, pagesById: Map<string, Page>, onSelect: (id: string) => void, currentPageId?: string): React.ReactNode {
  const key = block.id ?? index;
  const anchorId = blockDomId(block.id);
  const content = <RichText runs={block.rich_text} fallback={block.text ?? ""} pagesById={pagesById} currentPageId={currentPageId} />;
  const isEmpty = !(block.text?.trim() || block.rich_text?.some(run => (run.plain_text ?? run.text?.content ?? "").trim() || run.emojiUrl) || block.children?.length);
  const emptyClass = isEmpty ? "empty-block" : "";
  switch (block.type) {
    case "paragraph": return <p id={anchorId} key={key} className={emptyClass}>{content}</p>;
    case "heading_1": return <h1 id={anchorId} key={key} className={emptyClass}>{content}</h1>;
    case "heading_2": return <h2 id={anchorId} key={key} className={emptyClass}>{content}</h2>;
    case "heading_3": return <h3 id={anchorId} key={key} className={emptyClass}>{content}</h3>;
    case "bulleted_list_item": return <li key={key} id={anchorId} className="bullet">{content}{block.children?.map((b,i)=>renderBlock(b,i,pagesById,onSelect,currentPageId))}</li>;
    case "numbered_list_item": return <li key={key} id={anchorId} className="numbered">{content}{block.children?.map((b,i)=>renderBlock(b,i,pagesById,onSelect,currentPageId))}</li>;
    case "quote": return <blockquote key={key} id={anchorId}>{content}</blockquote>;
    case "callout": return <aside key={key} id={anchorId} className="callout"><span>💡</span><div>{content}{block.children?.map((b,i)=>renderBlock(b,i,pagesById,onSelect,currentPageId))}</div></aside>;
    case "code": return <pre key={key} id={anchorId}><code>{block.text ?? ""}</code></pre>;
    case "divider": return <hr key={key} id={anchorId} />;
    case "image": return <figure key={key} id={anchorId} className="notion-image"><img src={block.url} alt={block.caption ?? ""} style={block.width ? { width: block.width <= 1 ? `${block.width * 100}%` : `${block.width}px` } : undefined} />{block.caption && <figcaption>{block.caption}</figcaption>}</figure>;
    case "column_list": return <div key={key} id={anchorId} className="notion-columns">{block.children?.map((b,i)=>renderBlock(b,i,pagesById,onSelect,currentPageId))}</div>;
    case "column": return <div key={key} id={anchorId} className="notion-column">{block.children?.map((b,i)=>renderBlock(b,i,pagesById,onSelect,currentPageId))}</div>;
    case "child_page": {
      const page = pagesById.get(block.page_id ?? "");
      return <button key={key} id={anchorId} className={`page-link-block ${page?.slug === "amnezia-premium" ? "premium-page-link" : ""}`} onClick={() => block.page_id && onSelect(block.page_id)}><PageIcon page={page}/><span>{page?.title ?? block.title ?? block.text ?? "Открыть страницу"}</span><ChevronRight size={16}/></button>;
    }
    case "file": return <p key={key} id={anchorId} className="file-block"><a href={originalNotionUrl(block.url)} target="_blank" rel="noreferrer">📎 {block.caption || "Открыть файл"} <ExternalLink size={13}/></a></p>;
    case "to_do": return <div key={key} id={anchorId} className="todo"><input type="checkbox" checked={!!block.checked} readOnly /><span>{content}</span></div>;
    case "toggle": return <details key={key} id={anchorId} className="toggle-block"><summary>{content}</summary><div className="toggle-content">{block.children?.map((b,i)=>renderBlock(b,i,pagesById,onSelect,currentPageId))}</div></details>;
    case "link_to_page": {
      const page = pagesById.get(block.page_id ?? "");
      return <button key={key} id={anchorId} className={`page-link-block ${page?.slug === "amnezia-premium" ? "premium-page-link" : ""}`} onClick={() => block.page_id && onSelect(block.page_id)}><PageIcon page={page}/><span>{page?.title ?? block.title ?? "Открыть страницу"}</span><ChevronRight size={16}/></button>;
    }
    case "bookmark": case "embed": case "link_preview":
      return <a key={key} className="bookmark-block" href={mirrorNotionHref(block.url, pagesById, currentPageId) ?? originalNotionUrl(block.url)} target="_blank" rel="noreferrer"><span>🔗</span><span>{block.caption || block.url}</span><ExternalLink size={14}/></a>;
    case "table_row": return <div key={key} id={anchorId} className="table-row">{block.cells?.map((cell,i)=><span key={i}><RichText runs={cell} pagesById={pagesById} currentPageId={currentPageId}/></span>)}</div>;
    case "equation": return <p key={key} id={anchorId} className="equation">{block.text}</p>;
    case "child_database": return <div key={key} id={anchorId} className="page-link-block">▦ {block.text || "База данных"}</div>;
    default: return <p key={key} id={anchorId}>{content}{block.children?.map((b,i)=>renderBlock(b,i,pagesById,onSelect,currentPageId))}</p>;
  }
}

export default function App() {
  const [site, setSite] = useState<Site>(emptySite); const [activeId, setActiveId] = useState("");
  const [loading, setLoading] = useState(true); const [sidebarOpen, setSidebarOpen] = useState(true);
  useEffect(() => {
    const previousRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    fetch(`${import.meta.env.BASE_URL}content/site.json`).then(r => r.ok ? r.json() as Promise<Site> : emptySite).then(data => {
      setSite(data);
      const pages = flatten(data.pages);
      const requestedId = new URLSearchParams(window.location.search).get("page");
      const pathSlug = decodeURIComponent(window.location.pathname.replace(/^\/+|\/+$/g, ""));
      const requestedPage = pages.find(page => page.slug === pathSlug) || (requestedId && pages.find(page => page.id === requestedId));
      const first = requestedPage ?? pages[0];
      if (first) setActiveId(first.id);
      if (!window.location.hash) window.scrollTo({ top: 0, left: 0, behavior: "auto" });
    }).catch(() => setSite(emptySite)).finally(() => setLoading(false));
    return () => { window.history.scrollRestoration = previousRestoration; };
  }, []);
  const allPages = useMemo(() => flatten(site.pages), [site.pages]);
  const pagesById = useMemo(() => new Map(allPages.map(p => [p.id,p])), [allPages]);
  useEffect(() => {
    const syncFromUrl = () => {
      const requestedId = new URLSearchParams(window.location.search).get("page");
      const pathSlug = decodeURIComponent(window.location.pathname.replace(/^\/+|\/+$/g, ""));
      const matched = allPages.find(page => page.slug === pathSlug) || (requestedId ? allPages.find(page => page.id === requestedId) : undefined);
      if (matched) {
        setActiveId(matched.id);
        if (!window.location.hash) window.scrollTo({ top: 0, left: 0, behavior: "auto" });
      }
    };
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, [allPages]);
  const activePage = pagesById.get(activeId);
  const headings = useMemo(() => activePage ? collectHeadings(activePage.blocks) : [], [activePage]);
  const [activeHeadingId, setActiveHeadingId] = useState("");
  useEffect(() => {
    setActiveHeadingId(headings[0]?.id ?? "");
    if (!headings.length) return;
    const elements = headings.map(item => document.getElementById(item.id)).filter((item): item is HTMLElement => !!item);
    if (!("IntersectionObserver" in window)) return;
    const observer = new IntersectionObserver(entries => {
      const visible = entries.filter(entry => entry.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
      if (visible[0]?.target.id) setActiveHeadingId(visible[0].target.id);
    }, { rootMargin: "-90px 0px -72% 0px", threshold: 0 });
    elements.forEach(element => observer.observe(element));
    return () => observer.disconnect();
  }, [headings, activeId, loading]);
  useEffect(() => {
    document.title = activePage?.title || site.title || "Гайд по ускорению";
    const favicon = document.querySelector<HTMLLinkElement>('link[rel="icon"]');
    if (favicon && activePage) {
      const emoji = activePage.icon || "📄";
      const svgData = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><text x="50%" y="50%" dominant-baseline="central" text-anchor="middle" font-size="54">${emoji}</text></svg>`;
      favicon.href = activePage.iconUrl || `data:image/svg+xml,${encodeURIComponent(svgData)}`;
      favicon.type = activePage.iconUrl ? "image/svg+xml" : "image/svg+xml";
    }
  }, [activePage, site.title]);
  useEffect(() => {
    if (loading || !activePage || !window.location.hash) return;
    let cancelled = false;
    const targetId = decodeURIComponent(window.location.hash.slice(1)).replace(/-/g, "");
    if (!targetId) return;
    const scrollToTarget = () => {
      if (cancelled) return;
      const target = document.getElementById(targetId);
      if (target) target.scrollIntoView({ behavior: "auto", block: "start" });
    };
    const positionAfterImagesLoad = async () => {
      const images = Array.from(document.querySelectorAll<HTMLImageElement>(".document-content img"));
      await Promise.all(images.map(image => {
        if (image.complete) return image.decode?.().catch(() => undefined);
        return new Promise<void>(resolve => {
          image.addEventListener("load", () => resolve(), { once: true });
          image.addEventListener("error", () => resolve(), { once: true });
        });
      }));
      if (cancelled) return;
      requestAnimationFrame(() => requestAnimationFrame(scrollToTarget));
    };
    void positionAfterImagesLoad();
    return () => { cancelled = true; };
  }, [loading, activeId, activePage]);
  const selectPage = (id: string) => {
    setActiveId(id);
    const selected = pagesById.get(id);
    const route = selected?.slug ? `/${encodeURIComponent(selected.slug)}/` : "/";
    window.history.pushState({ pageId: id }, "", route);
    window.scrollTo({ top: 0, left: 0, behavior: "auto" });
  };
  const activePath = activePage ? findPagePath(site.pages, activePage.id) : [];

  return <div className="app-shell">
    <aside className={`sidebar ${sidebarOpen ? "sidebar-open" : "sidebar-closed"}`} aria-hidden={!sidebarOpen}><button className="quiet-button sidebar-hide" onClick={() => setSidebarOpen(false)} aria-label="Скрыть левую панель" tabIndex={sidebarOpen ? 0 : -1}><PanelLeftClose size={18}/><span>Скрыть левую панель</span></button><PageTree pages={site.pages} activeId={activeId} onSelect={selectPage}/></aside>
    {sidebarOpen && <button className="sidebar-backdrop" aria-label="Скрыть левую панель" onClick={() => setSidebarOpen(false)} />}
    <main className="main-area"><header className="topbar"><div className="breadcrumbs">{!sidebarOpen && <button className="icon-button" onClick={()=>setSidebarOpen(true)} aria-label="Показать панель"><Menu size={18}/></button>}{activePath.length ? activePath.map((page, index) => <Fragment key={page.id}>{index > 0 && <span className="slash">/</span>}<button type="button" className={`crumb-item ${index === activePath.length - 1 ? "crumb-current" : ""}`} onClick={() => selectPage(page.id)} aria-current={index === activePath.length - 1 ? "page" : undefined}><PageIcon page={page}/><span>{page.title}</span></button></Fragment>) : <span>Главная</span>}</div><div className="topbar-right"></div></header>
      <article className="document">{loading ? <div className="loading">Загружаем страницы…</div> : activePage ? <><div className="document-icon"><PageIcon page={activePage}/></div><h1 className="document-title">{activePage.title}</h1><div className="document-content">{activePage.blocks.map((b,i)=>renderBlock(b,i,pagesById,selectPage,activePage.id))}</div></> : <><div className="empty-icon"><FileText size={30}/></div><h1 className="document-title">Зеркало Notion</h1><p className="empty-lead">Сайт подготовлен. Здесь появятся страницы из вашей базы знаний.</p><div className="setup-note"><FileText size={17}/><div><strong>Следующий шаг — подключить Notion</strong><p>После настройки интеграции страницы и вложенные блоки будут загружаться сюда автоматически.</p></div></div></>}</article>
      {headings.length > 0 && <nav className="table-of-contents" aria-label="Содержание страницы">
        <div className="toc-title">Содержание</div>
        {headings.map(item => <a key={item.id} href={`#${item.id}`} className={`toc-link toc-level-${item.level} ${activeHeadingId === item.id ? "toc-active" : ""}`} onClick={event => {
          event.preventDefault();
          const target = document.getElementById(item.id);
          if (target) {
            target.scrollIntoView({ behavior: "smooth", block: "start" });
            window.history.replaceState(null, "", `#${item.id}`);
            setActiveHeadingId(item.id);
          }
        }}><RichText runs={item.rich_text} fallback={item.title} pagesById={pagesById} currentPageId={activePage?.id} /></a>)}
      </nav>}
    </main>
  </div>;
}
