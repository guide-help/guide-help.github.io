import fs from "node:fs/promises";
import path from "node:path";

const DIST = "dist";
const BASE = "https://guide-help.github.io";
const site = JSON.parse(await fs.readFile(path.join(DIST, "content/site.json"), "utf8"));
const template = await fs.readFile(path.join(DIST, "index.html"), "utf8");

function escapeHtml(value = "") {
  return String(value).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}
function pageDescription(page) {
  const block = (page.blocks || []).find(item => item.text?.trim() || item.rich_text?.length);
  const text = block ? (block.text || block.rich_text?.map(run => run.plain_text || "").join(" ") || "") : page.title;
  return (text.replace(/\s+/g, " ").trim() || page.title || site.title).slice(0, 160);
}
function setMeta(html, selector, replacement) {
  const pattern = new RegExp(selector, "i");
  return html.replace(pattern, replacement);
}
function makeHtml(page) {
  const title = page.title || site.title || "Гайд по ускорению";
  const description = pageDescription(page);
  const url = BASE + (page.slug ? "/" + encodeURIComponent(page.slug) + "/" : "/");
  let html = template;
  html = setMeta(html, /<title>[^<]*<\/title>/, `<title>${escapeHtml(title)}</title>`);
  html = setMeta(html, /<meta name="description" content="[^"]*"\s*\/>/, `<meta name="description" content="${escapeHtml(description)}" />`);
  html = setMeta(html, /<meta property="og:title" content="[^"]*"\s*\/>/, `<meta property="og:title" content="${escapeHtml(title)}" />`);
  html = setMeta(html, /<meta property="og:description" content="[^"]*"\s*\/>/, `<meta property="og:description" content="${escapeHtml(description)}" />`);
  html = setMeta(html, /<meta property="og:url" content="[^"]*"\s*\/>/, `<meta property="og:url" content="${escapeHtml(url)}" />`);
  html = setMeta(html, /<meta name="twitter:title" content="[^"]*"\s*\/>/, `<meta name="twitter:title" content="${escapeHtml(title)}" />`);
  html = html.replace(/<head>/i, `<head>\n    <meta name="twitter:description" content="${escapeHtml(description)}" />`);
  html = html.replace(/<\/head>/i, `<link rel="canonical" href="${escapeHtml(url)}" />\n  </head>`);
  return html;
}
function collectGroups(groups, output) {
  for (const group of groups || []) {
    collect(group.pages, output);
    collectGroups(group.groups, output);
  }
}
function collect(pages, output = []) {
  for (const page of pages || []) {
    output.push(page);
    collect(page.children, output);
    collectGroups(page.groups, output);
  }
  return output;
}
const pages = collect(site.pages);
for (const page of pages) {
  const route = page.slug ? path.join(DIST, page.slug) : DIST;
  await fs.mkdir(route, { recursive: true });
  await fs.writeFile(path.join(route, "index.html"), makeHtml(page));
  console.log(`Generated /${page.slug ? page.slug + "/" : ""}`);
}
const sitemapUrls = pages.map(page => {
  const url = BASE + (page.slug ? "/" + encodeURIComponent(page.slug) + "/" : "/");
  return `  <url><loc>${escapeHtml(url)}</loc></url>`;
}).join("\\n");
await fs.writeFile(path.join(DIST, "sitemap.xml"), `<?xml version="1.0" encoding="UTF-8"?>\\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\\n${sitemapUrls}\\n</urlset>\\n`);
await fs.writeFile(path.join(DIST, "robots.txt"), `User-agent: *\\nAllow: /\\nSitemap: ${BASE}/sitemap.xml\\n`);
