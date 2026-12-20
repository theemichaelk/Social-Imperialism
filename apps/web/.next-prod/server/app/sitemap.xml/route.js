"use strict";(()=>{var e={};e.id=6717,e.ids=[6717],e.modules={20399:e=>{e.exports=require("next/dist/compiled/next-server/app-page.runtime.prod.js")},30517:e=>{e.exports=require("next/dist/compiled/next-server/app-route.runtime.prod.js")},34502:(e,t,r)=>{r.r(t),r.d(t,{originalPathname:()=>u,patchFetch:()=>b,requestAsyncStorage:()=>m,routeModule:()=>d,serverHooks:()=>g,staticGenerationAsyncStorage:()=>c});var a={};r.r(a),r.d(a,{GET:()=>p,dynamic:()=>s});var i=r(63036),l=r(5736),n=r(15262),o=r(99792);let s="force-static";async function p(){return new Response((0,o.Zh)(),{headers:{"Content-Type":"application/xml; charset=utf-8","Cache-Control":"public, max-age=3600"}})}let d=new i.AppRouteRouteModule({definition:{kind:l.x.APP_ROUTE,page:"/sitemap.xml/route",pathname:"/sitemap.xml",filename:"route",bundlePath:"app/sitemap.xml/route"},resolvedPagePath:"E:\\OneDrive\\Documents\\Factory AI.02.20.26\\Social Imperialism\\apps\\web\\src\\app\\sitemap.xml\\route.ts",nextConfigOutput:"",userland:a}),{requestAsyncStorage:m,staticGenerationAsyncStorage:c,serverHooks:g}=d,u="/sitemap.xml/route";function b(){return(0,n.patchFetch)({serverHooks:g,staticGenerationAsyncStorage:c})}},99792:(e,t,r)=>{r.d(t,{OQ:()=>m,Oh:()=>o,Zh:()=>g,us:()=>c});var a=r(97674),i=r(39940);let l=["/","/blog","/download","/founder","/about","/contact","/privacy","/terms","/login","/subscribe","/sitemap.html","/sitemap.xml","/feed.xml","/rss"];function n(e){return String(e||"").replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/'/g,"&apos;")}function o(){return(process.env.WEB_URL||process.env.NEXT_PUBLIC_WEB_URL||"https://www.socialimperialism.com").replace(/\/$/,"")}function s(){let e=o(),t=new Date().toISOString().split("T")[0],r=(0,a.Rr)();return[...new Set([...l,...i.qy.map(e=>e.href),...i.kP.map(e=>e.href),...r.map(e=>`/blog/${e.slug}`)])].sort((e,t)=>"/"===e?-1:"/"===t||e.startsWith("/blog")&&!t.startsWith("/blog")?1:!e.startsWith("/blog")&&t.startsWith("/blog")?-1:e.localeCompare(t)).map(r=>{let l=r.startsWith("/blog/")?r.slice(6):null,n="/"===r,o=!!l,s="/blog"===r;return{loc:`${e}${r}`,lastmod:l?function(e){let t=a.Ec.find(t=>t.slug===e);return t?.updatedAt||t?.publishedAt||new Date().toISOString().split("T")[0]}(l):t,label:function(e){if("/"===e)return"Home";if("/blog"===e)return"Blog index";if("/sitemap.html"===e)return"HTML sitemap";if("/sitemap.xml"===e)return"XML sitemap";if("/feed.xml"===e)return"RSS feed";let t=a.Ec.find(t=>e===`/blog/${t.slug}`);if(t)return t.title;let r=i.qy.find(t=>t.href===e);if(r)return r.label;let l=i.kP.find(t=>t.href===e);return l?l.label:e.replace(/^\//,"").replace(/-/g," ")}(r),group:r.startsWith("/blog")?"blog":i.qy.some(e=>e.href===r)?"legal":"/sitemap.html"===r||"/sitemap.xml"===r||"/feed.xml"===r?"discovery":"marketing",priority:n?"1.0":o?"0.85":s?"0.9":r.includes("sitemap")||r.includes("feed")?"0.4":"0.7",changefreq:o?"monthly":s||n?"weekly":"monthly"}})}function p(){let e=o(),t=(0,a.Rr)(),r=t.map(t=>({slug:t.slug,title:t.title,path:`/blog/${t.slug}`,url:`${e}/blog/${t.slug}`,publishedAt:t.publishedAt,updatedAt:t.updatedAt})),i=s(),l=d(),n=r.filter(e=>!i.some(t=>t.loc===e.url)),p=r.filter(e=>!l.some(t=>t.link===e.url));return{articleCount:r.length,scheduledCount:a.Ec.length-t.length,sitemapTotal:i.length,rssArticleCount:l.length,allInSitemap:0===n.length,allInRss:0===p.length,missingSitemap:n.map(e=>e.slug),missingRss:p.map(e=>e.slug),articles:r}}function d(){let e=o();return(0,a.Rr)().map(t=>({title:t.title,link:`${e}/blog/${t.slug}`,description:t.excerpt||t.description,pubDate:new Date(t.publishedAt).toUTCString(),guid:`${e}/blog/${t.slug}`,category:t.siloLabel}))}function m(){let e=s(),t=p(),r=[{id:"blog",title:"Blog articles"},{id:"marketing",title:"Marketing & product"},{id:"legal",title:"Legal"},{id:"discovery",title:"Discovery feeds"}].map(t=>{let r=e.filter(e=>e.group===t.id);if(!r.length)return"";let a=r.map(e=>`      <li><a href="${n(e.loc)}">${n(e.label)}</a> <span class="date">${n(e.lastmod)}</span></li>`).join("\n");return`  <h2>${n(t.title)} <span class="count">${r.length}</span></h2>
  <ul>
${a}
  </ul>`}).filter(Boolean).join("\n");return`<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${n(i.J.name)} — HTML Sitemap</title>
  <meta name="description" content="Visual HTML sitemap for ${n(i.J.name)} — ${t.articleCount} published blog articles plus public marketing pages." />
  <meta name="robots" content="index,follow" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <link rel="alternate" type="application/rss+xml" title="${n(i.J.name)} RSS" href="/feed.xml" />
  <style>
    :root { --bg:#020617; --card:#0f172a; --line:rgba(56,189,248,.18); --text:#e2e8f0; --muted:#94a3b8; --accent:#38bdf8; --violet:#a855f7; }
    * { box-sizing: border-box; }
    body { margin:0; font-family: ui-sans-serif, system-ui, Segoe UI, sans-serif; background:
      radial-gradient(900px 420px at 10% -10%, rgba(56,189,248,.18), transparent 55%),
      radial-gradient(700px 380px at 90% 0%, rgba(168,85,247,.14), transparent 50%),
      var(--bg); color: var(--text); line-height: 1.5; min-height: 100vh; }
    .wrap { max-width: 960px; margin: 0 auto; padding: 2.5rem 1.25rem 4rem; }
    .hero { border:1px solid var(--line); background: linear-gradient(145deg, rgba(15,23,42,.95), rgba(15,23,42,.7)); border-radius: 20px; padding: 1.75rem 1.5rem; box-shadow: 0 20px 60px rgba(0,0,0,.35); }
    h1 { font-size: clamp(1.5rem, 3vw, 2rem); margin: 0 0 .5rem; letter-spacing: -0.02em; }
    .lead { color: var(--muted); margin: 0 0 1rem; max-width: 62ch; }
    .badges { display:flex; flex-wrap:wrap; gap:.45rem; margin-bottom: 1rem; }
    .badge { display:inline-flex; align-items:center; gap:.35rem; background: rgba(34,197,94,.1); color:#86efac; border:1px solid rgba(34,197,94,.35); border-radius:999px; padding:.25rem .7rem; font-size:.78rem; font-weight:600; }
    .badge.alt { background: rgba(56,189,248,.1); color:#7dd3fc; border-color: rgba(56,189,248,.35); }
    nav { display:flex; flex-wrap:wrap; gap:.65rem; }
    nav a { color: var(--accent); text-decoration:none; font-size:.9rem; padding:.35rem .7rem; border-radius:999px; border:1px solid var(--line); background: rgba(15,23,42,.6); }
    nav a:hover { border-color: var(--accent); background: rgba(56,189,248,.08); }
    h2 { font-size: 1.05rem; margin: 2rem 0 .75rem; color: var(--accent); display:flex; align-items:center; gap:.55rem; }
    .count { font-size:.72rem; color:var(--muted); font-weight:600; background:rgba(30,41,59,.9); padding:.15rem .5rem; border-radius:999px; border:1px solid var(--line); }
    ul { list-style:none; padding:0; margin:0; display:grid; gap:.45rem; }
    li { display:flex; justify-content:space-between; gap:1rem; align-items:center; padding:.75rem 1rem; border:1px solid var(--line); border-radius:14px; background: rgba(15,23,42,.72); transition: border-color .15s, transform .15s; }
    li:hover { border-color: rgba(56,189,248,.45); transform: translateY(-1px); }
    li a { color: var(--text); text-decoration:none; font-weight:500; }
    li a:hover { color: var(--accent); }
    .date { color:#64748b; font-size:.78rem; white-space:nowrap; }
    footer { margin-top: 2.5rem; color:#64748b; font-size:.82rem; text-align:center; }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="hero">
      <h1>${n(i.J.name)} \xb7 HTML Sitemap</h1>
      <p class="lead">Human-readable map of every public page. Blog articles are AEO/GEO-ready guides. Private app modules (dashboard, settings, account hub) require login and are intentionally omitted.</p>
      <div class="badges">
        <span class="badge">${t.articleCount} articles live</span>
        <span class="badge alt">${e.length} public URLs</span>
        <span class="badge alt">${t.scheduledCount||0} scheduled drip</span>
      </div>
      <nav>
        <a href="/">Home</a>
        <a href="/blog">Blog</a>
        <a href="/sitemap.xml">XML sitemap</a>
        <a href="/feed.xml">RSS feed</a>
        <a href="/subscribe">Subscribe</a>
      </nav>
    </div>
${r}
    <footer>Machine-readable: <a href="/sitemap.xml" style="color:var(--accent)">sitemap.xml</a> \xb7 <a href="/feed.xml" style="color:var(--accent)">feed.xml</a></footer>
  </div>
</body>
</html>`}function c(){let e=o(),t=d(),r=p(),a=t.map(e=>`    <item>
      <title><![CDATA[${e.title}]]></title>
      <link>${n(e.link)}</link>
      <guid isPermaLink="true">${n(e.guid)}</guid>
      <description><![CDATA[${e.description}]]></description>
      <pubDate>${n(e.pubDate)}</pubDate>${e.category?`
      <category><![CDATA[${e.category}]]></category>`:""}
    </item>`).join("\n");return`<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title><![CDATA[${i.J.name} Blog]]></title>
    <link>${n(e)}/blog</link>
    <atom:link href="${n(e)}/feed.xml" rel="self" type="application/rss+xml" />
    <description><![CDATA[${i.J.tagline} — ${r.articleCount} SEO guides on AI social automation, multi-platform publishing, and growth intelligence.]]></description>
    <language>en-us</language>
    <lastBuildDate>${new Date().toUTCString()}</lastBuildDate>
    <generator>Social Imperialism publicSiteFeed</generator>
    <docs>https://www.rssboard.org/rss-specification</docs>
    <ttl>60</ttl>
${a}
  </channel>
</rss>`}function g(){let e=s().map(e=>`  <url>
    <loc>${n(e.loc)}</loc>
    <lastmod>${n(e.lastmod)}</lastmod>
    <changefreq>${e.changefreq}</changefreq>
    <priority>${e.priority}</priority>
  </url>`).join("\n");return`<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${e}
</urlset>`}},63036:(e,t,r)=>{e.exports=r(30517)}};var t=require("../../webpack-runtime.js");t.C(e);var r=e=>t(t.s=e),a=t.X(0,[4522,1034],()=>r(34502));module.exports=a})();