import { NextRequest, NextResponse } from "next/server";
import { enforceNextApiRateLimit } from "@/lib/apiSecurity";

export interface NewsArticleItem {
  id: string;
  title: string;
  summary: string;
  link: string;
  pubDate: string;
  source: string;
  category: string;
  lang: "ja" | "en";
  image?: string;
}

interface FeedConfig {
  id: string;
  label: string;
  source: string;
  url: string;
}

const JA_FEEDS: FeedConfig[] = [
  { id: "top", label: "Tin nổi bật", source: "NHK News", url: "https://www.nhk.or.jp/rss/news/cat0.xml" },
  { id: "society", label: "Xã hội", source: "NHK News", url: "https://www.nhk.or.jp/rss/news/cat1.xml" },
  { id: "culture", label: "Đời sống & Văn hóa", source: "NHK News", url: "https://www.nhk.or.jp/rss/news/cat2.xml" },
  { id: "science", label: "Khoa học & Y tế", source: "NHK News", url: "https://www.nhk.or.jp/rss/news/cat3.xml" },
  { id: "economy", label: "Kinh tế", source: "NHK News", url: "https://www.nhk.or.jp/rss/news/cat5.xml" },
  { id: "world", label: "Quốc tế", source: "NHK News", url: "https://www.nhk.or.jp/rss/news/cat6.xml" },
  { id: "sports", label: "Thể thao", source: "NHK News", url: "https://www.nhk.or.jp/rss/news/cat7.xml" },
  { id: "yahoo", label: "Yahoo News JP", source: "Yahoo! Japan", url: "https://news.yahoo.co.jp/rss/topics/top-picks.xml" },
];

const EN_FEEDS: FeedConfig[] = [
  { id: "top", label: "World", source: "BBC News", url: "https://feeds.bbci.co.uk/news/world/rss.xml" },
  { id: "tech", label: "Technology", source: "BBC News", url: "https://feeds.bbci.co.uk/news/technology/rss.xml" },
  { id: "business", label: "Business", source: "BBC News", url: "https://feeds.bbci.co.uk/news/business/rss.xml" },
  { id: "science", label: "Science", source: "BBC News", url: "https://feeds.bbci.co.uk/news/science_and_environment/rss.xml" },
  { id: "culture", label: "Culture & Arts", source: "BBC News", url: "https://feeds.bbci.co.uk/news/entertainment_and_arts/rss.xml" },
];

// 5-minute in-memory cache per (lang:category)
const feedCache = new Map<string, { expiresAt: number; items: NewsArticleItem[] }>();
const CACHE_TTL_MS = 5 * 60 * 1000;

function decodeXmlEntities(str: string): string {
  return str
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, num) => String.fromCharCode(Number(num)))
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function extractTag(block: string, tag: string): string {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i");
  const m = re.exec(block);
  return m ? decodeXmlEntities(m[1]) : "";
}

function extractThumbnail(block: string): string | undefined {
  const mediaMatch = /<media:thumbnail[^>]+url=["']([^"']+)["']/i.exec(block);
  if (mediaMatch?.[1]) return mediaMatch[1];
  const encMatch = /<enclosure[^>]+url=["']([^"']+)["'][^>]*type=["']image\//i.exec(block);
  if (encMatch?.[1]) return encMatch[1];
  return undefined;
}

function parseRssXml(xml: string, feed: FeedConfig, lang: "ja" | "en"): NewsArticleItem[] {
  const items: NewsArticleItem[] = [];
  const itemMatches = xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi);
  let idx = 0;

  for (const m of itemMatches) {
    const block = m[1];
    const title = extractTag(block, "title");
    const link = extractTag(block, "link");
    const description = extractTag(block, "description");
    const pubDate = extractTag(block, "pubDate");
    const guid = extractTag(block, "guid");
    const image = extractThumbnail(block);

    if (!title || !link) continue;
    idx++;
    items.push({
      id: `${lang}-${feed.id}-${idx}-${Buffer.from(guid || link).toString("base64url").slice(0, 12)}`,
      title,
      summary: description || title,
      link,
      pubDate,
      source: feed.source,
      category: feed.label,
      lang,
      image,
    });
    if (items.length >= 25) break;
  }

  return items;
}

export async function GET(req: NextRequest) {
  const rateLimited = enforceNextApiRateLimit(req, {
    key: "next:news-feed",
    limit: 60,
    windowMs: 60 * 1000,
    message: "Bạn tải tin tức quá nhanh. Vui lòng thử lại sau 1 phút.",
  });
  if (rateLimited) return rateLimited;

  const { searchParams } = new URL(req.url);
  const langParam = (searchParams.get("lang") || "ja").toLowerCase();
  const lang: "ja" | "en" = langParam === "en" ? "en" : "ja";
  const feeds = lang === "en" ? EN_FEEDS : JA_FEEDS;
  const catParam = (searchParams.get("category") || feeds[0].id).toLowerCase();
  const activeFeed = feeds.find((f) => f.id === catParam) || feeds[0];

  const cacheKey = `${lang}:${activeFeed.id}`;
  const cached = feedCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json({
      lang,
      category: activeFeed.id,
      categories: feeds.map((f) => ({ id: f.id, label: f.label, source: f.source })),
      items: cached.items,
      cached: true,
    });
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 9000);
    const res = await fetch(activeFeed.url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; LearnDNewsReader/1.0)",
        Accept: "application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
      },
      signal: controller.signal,
      cache: "no-store",
    });
    clearTimeout(timer);

    if (!res.ok) {
      throw new Error(`RSS upstream returned HTTP ${res.status}`);
    }

    const xml = await res.text();
    const items = parseRssXml(xml, activeFeed, lang);
    feedCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, items });

    return NextResponse.json({
      lang,
      category: activeFeed.id,
      categories: feeds.map((f) => ({ id: f.id, label: f.label, source: f.source })),
      items,
      cached: false,
    });
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : "Không thể tải nguồn tin tức.";
    return NextResponse.json(
      {
        error: `Không thể kết nối nguồn tin (${activeFeed.source}): ${msg}`,
        lang,
        category: activeFeed.id,
        categories: feeds.map((f) => ({ id: f.id, label: f.label, source: f.source })),
        items: cached?.items || [],
      },
      { status: 502 }
    );
  }
}
