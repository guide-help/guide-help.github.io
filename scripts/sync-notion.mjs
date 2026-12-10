const API = "https://api.notion.com/v1";
const VERSION = "2025-09-03";
const ROOT_ID = (process.env.NOTION_ROOT_PAGE_ID || "1f72684dab0d8092a582ed6328632d06").replace(/-/g, "");
const TOKEN = process.env.NOTION_TOKEN;
if (!TOKEN) throw new Error("Missing NOTION_TOKEN");
if (!ROOT_ID) throw new Error("Missing NOTION_ROOT_PAGE_ID");
const EXPLICIT_TITLE_SLUGS = {
  "warp": "WARP",
  "protonvpn": "ProtonVPN",
  "bpb-worker-panel": "bpb",
  "amnezia-premium-(платно)": "amnezia-premium",
  "конечные-точки-warp": "WARP-endpooints",
  "список-подписок": "subscriptions-list",
  "как-получить-zero-trust-устарело": "zero-trust",
  "сканер-конечных-точек": "WarpScout",
  "zapret-от-flowseal": "Zapret",
  "список-клиентов-с-awg-1.5-2.0": "AWG-clients",
  "подписки": "subscriptions",
  "генерация-warp-через-консоль": "console-generator",
  "настройки-генератора": "generator-settings",
  "warp-in-warp-устарело": "warp-in-warp"
};
function pageSlug(title, isRoot = false) {
  if (isRoot) return "";
  const key = String(title || "").trim().toLowerCase().replace(/\s+/g, "-");
  if (EXPLICIT_TITLE_SLUGS[key]) return EXPLICIT_TITLE_SLUGS[key];
  const transliteration = { а:"a",б:"b",в:"v",г:"g",д:"d",е:"e",ё:"e",ж:"zh",з:"z",и:"i",й:"y",к:"k",л:"l",м:"m",н:"n",о:"o",п:"p",р:"r",с:"s",т:"t",у:"u",ф:"f",х:"kh",ц:"ts",ч:"ch",ш:"sh",щ:"shch",ъ:"",ы:"y",ь:"",э:"e",ю:"yu",я:"ya" };
  return key.split("").map(char => transliteration[char] ?? char).join("").replace(/[^a-z0-9-]+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
}

const headers = { Authorization: `Bearer ${TOKEN}`, "Notion-Version": VERSION, "Content-Type": "application/json" };
const customEmojiByName = new Map();
async function loadCustomEmojis() {
  let cursor;
  do {
    const query = new URLSearchParams({ page_size: "100" });
    if (cursor) query.set("start_cursor", cursor);
    const data = await notion(`/custom_emojis?${query}`);
    for (const emoji of data.results || []) if (emoji.name && emoji.url) customEmojiByName.set(emoji.name, emoji.url);
    cursor = data.has_more ? data.next_cursor : undefined;
  } while (cursor);
}

function originalNotionUrl(value) {
  if (typeof value !== "string" || !value) return value;
  try {
    const url = new URL(value);
    const host = url.hostname.toLowerCase();
    if (host !== "guide-help.github.io" && host !== "www.guide-help.github.io") return value;
    const pageId = url.pathname.split("/").filter(Boolean)[0]?.replace(/-/g, "");
    if (!pageId || !/^[a-f0-9]{32}$/i.test(pageId)) return value;
    return `https://help-guide.notion.site/${pageId}${url.search}${url.hash}`;
  } catch {
    return value;
  }
}


async function notion(path) {
  const response = await fetch(`${API}${path}`, { headers });
  if (!response.ok) throw new Error(`Notion API ${response.status}: ${await response.text()}`);
  return response.json();
}
async function allChildren(blockId) {
  const results = []; let cursor;
  do {
    const query = new URLSearchParams({ page_size:"100" }); if (cursor) query.set("start_cursor",cursor);
    const data = await notion(`/blocks/${blockId}/children?${query}`);
    results.push(...data.results); cursor = data.has_more ? data.next_cursor : undefined;
  } while(cursor);
  return results;
}
async function richText(items = [], assetId = "emoji") {
  if (typeof items === "string") return items;
  if (!Array.isArray(items)) return [];
  const output = [];
  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    const emoji = item.type === "mention" && item.mention?.type === "custom_emoji" ? item.mention.custom_emoji : item.type === "custom_emoji" ? item.custom_emoji : null;
    const content = item.plain_text || item.text?.content || emoji?.name || "";
    const annotations = { bold: !!item.annotations?.bold, italic: !!item.annotations?.italic, strikethrough: !!item.annotations?.strikethrough, underline: !!item.annotations?.underline, code: !!item.annotations?.code, color: item.annotations?.color || "default" };
    const href = item.type === "text" && item.text?.link?.url ? (item.text.link.url.startsWith("/") ? `https://help-guide.notion.site${item.text.link.url}` : item.text.link.url.replace("https://guide-help.github.io", "https://help-guide.notion.site").replace("http://guide-help.github.io", "https://help-guide.notion.site")) : null;
    const addEmoji = async (name, url, suffix) => {
      const asset = url ? await downloadAsset(url, `${assetId}-emoji-${index}-${suffix}`) : null;
      output.push({ plain_text: name, href: null, emojiUrl: asset, annotations });
    };
    if (emoji?.url) { await addEmoji(content, emoji.url, "mention"); continue; }
    const tokenPattern = /:([A-Za-z0-9_-]+):/g;
    let last = 0, match, found = false;
    while ((match = tokenPattern.exec(content)) !== null) {
      const emojiUrl = customEmojiByName.get(match[1]);
      if (!emojiUrl) continue;
      found = true;
      if (match.index > last) output.push({ plain_text: content.slice(last, match.index), href, annotations });
      await addEmoji(match[1], emojiUrl, match.index);
      last = match.index + match[0].length;
    }
    if (found) { if (last < content.length) output.push({ plain_text: content.slice(last), href, annotations }); }
    else output.push({ plain_text: content, href, emojiUrl: null, annotations });
  }
  return output;
}
function plain(items = []) {
  if (typeof items === "string") return items;
  if (!Array.isArray(items)) return "";
  return items.map(item => item.plain_text || item.text?.content || item.mention?.custom_emoji?.name || item.custom_emoji?.name || "").join("");
}
function titleOf(page) {
  for (const value of Object.values(page.properties || {})) if (value?.type === "title") return plain(value.title) || "Без названия";
  return "Без названия";
}
async function downloadAsset(url,id) {
  if (!url) return "";
  try {
    const response = await fetch(url); if (!response.ok) return url;
    const type = response.headers.get("content-type") || "";
    const ext = type.includes("svg") ? "svg" : type.includes("png") ? "png" : type.includes("jpeg") ? "jpg" : type.includes("gif") ? "gif" : type.includes("webp") ? "webp" : "bin";
    const bytes = new Uint8Array(await response.arrayBuffer()); if (bytes.byteLength > 15*1024*1024) return url;
    const fs = await import("node:fs/promises"); const path = await import("node:path");
    await fs.mkdir("public/assets",{recursive:true}); const filename = `${id.replace(/-/g,"")}.${ext}`;
    await fs.writeFile(path.join("public/assets",filename),bytes); return `/assets/${filename}`;
  } catch { return url; }
}
async function normalizeBlock(block) {
  const type = block.type; const data = block[type] || {};
  const out = { id:block.id, type, text: plain(data.rich_text || data.title || []) };
  if (data.rich_text) out.rich_text = await richText(data.rich_text, block.id);
  if (type === "image" || type === "file" || type === "pdf") {
    const file = data.file || data.external; out.type = type === "image" ? "image" : "file";
    out.url = file?.url ? await downloadAsset(file.url,block.id) : ""; out.caption = plain(data.caption || []);
  } else if (type === "code") { out.language = data.language || "plain text";
  } else if (type === "to_do") { out.checked = !!data.checked;
  } else if (type === "child_page") { out.text = data.title || "Без названия"; out.title = data.title || "Без названия"; out.page_id = block.id;
  } else if (type === "bookmark" || type === "embed" || type === "link_preview") {
    out.url = originalNotionUrl(data.url || ""); out.caption = plain(data.caption || []);
  } else if (type === "table_row") { out.cells = await Promise.all((data.cells || []).map(cell => richText(cell, block.id)));
  } else if (type === "equation") { out.text = data.expression || "";
  } else if (type === "child_database") { out.text = data.title || "База данных";
  } else if (type === "link_to_page") {
    out.page_id = data.page_id || data.database_id || "";
    out.title = data.type === "database_id" ? "База данных" : "Открыть страницу";
  }
  if (block.has_children && type !== "child_page" && type !== "child_database") out.children = await normalizeBlocks(await allChildren(block.id));
  if (type === "image") { if (typeof block.width === "number") out.width = block.width; else if (typeof data.width === "number") out.width = data.width; }
  return out;
}
async function normalizeBlocks(blocks) { const output=[]; for (const block of blocks) output.push(await normalizeBlock(block)); return output; }
async function buildPage(pageId,suppliedTitle) {
  const page = await notion(`/pages/${pageId}`); const title = suppliedTitle || titleOf(page);
  const blocks = await allChildren(pageId); const children=[]; const groups=[]; const normalized=[];
  const discoveredPageIds = new Set();
  async function collectNestedPages(items, targetPages, targetGroups) {
    for (const block of items) {
      if (block.type === "child_page" && !discoveredPageIds.has(block.id)) {
        discoveredPageIds.add(block.id);
        targetPages.push(await buildPage(block.id, block.child_page?.title || "Без названия"));
      } else if (block.type === "toggle" && block.has_children) {
        const groupPages=[]; const nestedGroups=[];
        await collectNestedPages(await allChildren(block.id), groupPages, nestedGroups);
        if (groupPages.length || nestedGroups.length) {
          targetGroups.push({ id:block.id, title:plain(block.toggle?.rich_text || []) || "Без названия", pages:groupPages, groups:nestedGroups });
        }
      } else if (block.has_children && block.type !== "child_page" && block.type !== "child_database") {
        await collectNestedPages(await allChildren(block.id), targetPages, targetGroups);
      }
    }
  }
  await collectNestedPages(blocks, children, groups);
  for (const block of blocks) normalized.push(await normalizeBlock(block));
  let icon, iconUrl;
  if (page.icon?.type === "emoji") icon = page.icon.emoji;
  else if (page.icon?.type === "external") iconUrl = page.icon.external.url;
  else if (page.icon?.type === "file") iconUrl = await downloadAsset(page.icon.file.url, `${page.id}-icon`);
  else if (page.icon?.type === "custom_emoji") { icon = page.icon.custom_emoji.name; iconUrl = await downloadAsset(page.icon.custom_emoji.url, `${page.id}-custom-icon`); }
  if (pageId.replace(/-/g, "").toLowerCase() === ROOT_ID.toLowerCase()) {
    icon = "🕵️";
    iconUrl = "/detective.svg";
  }
  return { id:page.id, title, slug:pageSlug(title, pageId.replace(/-/g, "").toLowerCase() === ROOT_ID.toLowerCase()), icon, iconUrl, blocks:normalized, children, groups };
}
await loadCustomEmojis();
const root = await buildPage(ROOT_ID); const site = { title:root.title, pages:[root] };
const fs = await import("node:fs/promises"); await fs.mkdir("public/content",{recursive:true});
await fs.writeFile("public/content/site.json",JSON.stringify(site,null,2)+"\n");
console.log(`Synced Notion root "${root.title}" with ${countPages([root])} pages.`);
function countPages(pages) { return pages.reduce((sum,page)=>sum+1+countPages(page.children||[]),0); }
