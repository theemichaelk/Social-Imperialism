'use strict';
/**
 * Shared viral-mechanics rules for Social Imperialism content skills.
 * Pure helpers: no publishing, scheduling or network access.
 */
const crypto = require('crypto');
const APPROVAL_QUESTIONS = Object.freeze([
 {id:'clear',question:'Is it clear in 2 seconds?'},
 {id:'valuable',question:'Is it worth saving or quoting?'},
 {id:'noBait',question:'Does it have zero cheap bait?'},
 {id:'outsider',question:'Is it readable outside your bubble?'}
]);
const FOOTER_RE=/(?:^|\r?\n)(?:[ \t]*\r?\n)*\.[ \t]*\r?\n(?:\.[ \t]*\r?\n){6}(?:[ \t]*\r?\n)?#fyp #reels #trendingpost #michaelk #tsbrenterprises\s*$/;
const URL_RE=/(?:https?:\/\/|www\.)[^\s<>]+/ig;
const BAIT_RE=/\b(?:like\s*(?:,|and|&|\+)\s*(?:comment\s*(?:,|and|&|\+)\s*)?(?:share|subscribe|follow|comment)|like\s+and\s+follow|smash\s+(?:that|the)\s+like|drop\s+a\s+like|(?:share|like|repost|retweet)\s+(?:this\s+)?if\s+you|tag\s+(?:\d+|one|two|three|a|your)\s+(?:friends?|people|buddies|buddy|friend)|comment\s+["']?(?:yes|no|amen|me|info)["']?\b|be\s+honest|honest\s+answer|(?:99|98|95|90)%\s+(?:of\s+people\s+)?(?:fail|can't|cannot|won't)|only\s+(?:a\s+)?genius(?:es)?|share\s+or\s+else)\b/i;
const INSULT_RE=/\b(?:idiots?|stupid|morons?|losers?|dumbass|pathetic|scumbags?|shut\s+up)\b/i;
const TENSION_RE=/\b(?:but|however|yet|instead|still|despite|while|versus|vs|why|risks?|costs?|lost|lose[sd]?|ban(?:s|ned)?|break(?:s)?|broke|broken|fail(?:s|ed|ure)?|chang(?:e|ed|es)|launch(?:es|ed)?|announced?|released?|cuts?|raised?|dropped?|leaked?|stopped?|now|before|after|hidden|wrong|mistakes?|must|never|can't|cannot|won't|replace[sd]?|warning|lawsuit|sued)\b/i;
const WEAK_RE=/^(?:in\s+today'?s|in\s+a\s+world|imagine|have\s+you\s+ever|welcome|hello|hi\b|hey\b|today\s+i|let'?s\s+talk|new\s+from|new\s+on|just\s+published|explore|check\s+(?:this|it)\s+out|read\s+more|big\s+news|exciting\s+news|this\s+is\s+(?:crazy|huge)|you\s+won'?t\s+believe)/i;
const PERSONAL={topics:['Technology and AI','Platforms and security'],keywords:['tech','technology','ai','artificial intelligence','platform','platforms','security','software','app','apps','google','apple','meta','openai','chatgpt','claude','model','models','agent','agents','algorithm','algorithms','data','privacy','hack','hacked','hacker','cyber','cybersecurity','breach','internet','reddit','social media','robot','robots','chip','chips','code','coding','developer','developers','automation','llm','startup','startups','microsoft','android','iphone','password','passwords','phishing','malware','browser','search engine','facebook','instagram','tiktok','youtube','linkedin','encryption']};
const TSBR=['texas','dallas','fort worth','dfw','arlington','plano','frisco','houston','austin','seo','b2b','lead','leads','lead generation','google business','google maps','local search','business','businesses','customer','customers','marketing','review','reviews','ranking','rankings','website','websites','clients','sales'];
const BRANDS=[
 {id:'dfwdesignpros',name:'DFW Design Pros',domain:'dfwdesignpros.com',topics:['Web design and branding','DFW digital marketing'],keywords:['web','website','websites','design','designer','logo','logos','branding','brand','hosting','seo','conversion','advertising','marketing','leads','dfw','online','site','pages','landing','ecommerce']},
 {id:'chrystallearningcenter',name:'Chrystal Learning Center',domain:'chrystallearningcenter.com',topics:['Early childhood education','Childcare and parenting'],keywords:['child','children','childcare','daycare','learning','preschool','toddler','toddlers','kids','kid','parent','parents','early','school','play','enrollment','teacher','teachers','kindergarten','education','family','families','tour']},
 {id:'chrystalbeautylazer',name:"CHRYSTAL'S Beauty And Lazer",domain:'chrystalbeautylazer.com',topics:['Beauty treatments','Beauty care and preparation'],keywords:['beauty','lazer','laser','microblading','brow','brows','lash','lashes','lip','skin','facial','makeup','treatment','treatments','appointment','aftercare','salon','cosmetic']},
 {id:'rwears',name:'R-WEARS',domain:'rwears.com',topics:["Women's fashion and activewear",'Beauty'],keywords:['fashion','activewear','outfit','outfits','style','styling','wear','dress','dresses','clothing','clothes','shop','shopping','beauty','makeup','leggings','workout','fitness','collection','deal','deals','women']},
 {id:'techlauncher',name:'The Tech Launcher',domain:'techlauncher.org',topics:['Technology products and news','Dallas startups and tech jobs'],keywords:[...PERSONAL.keywords,'mobile','hardware','review','reviews','jobs','founder','founders','entrepreneur','entrepreneurship','launch']},
 {id:'upperroomdfw',name:'Upper Room DFW',domain:'upperroomdfw.com',topics:['DFW churches','Faith communities'],keywords:['church','churches','faith','ministry','ministries','worship','prayer','christian','bible','pastor','congregation','spiritual','religious','community','volunteer']},
 {id:'memoryupgrades',name:'Memory Upgrades',domain:'memoryupgrades.org',topics:['Memory and learning'],keywords:['memory','memories','learn','learning','study','studying','recall','brain','focus','remember','remembering','mind','cognitive','education','mnemonic','notes']},
 {id:'arlingtontexaslocalguide',name:'Arlington Texas Local Guide',domain:'arlingtontexaslocalguide.com',topics:['Arlington local guides','Arlington events and businesses'],keywords:['arlington','restaurant','restaurants','coffee','cafe','cafes','event','events','shopping','local','district','park','parks','food','dining','guide','community','business','businesses','museum','stadium']},
 {id:'boxingresults',name:'Boxing Results',domain:'boxingresults.org',topics:['Boxing'],keywords:['boxing','boxer','boxers','fight','fights','fighter','fighters','knockout','ko','weight','champion','ring','bout','match','round']},
 {id:'nbaplayoffs',name:'NBA Playoffs',domain:'nbaplayoffs.org',topics:['NBA basketball'],keywords:['nba','basketball','playoffs','playoff','team','teams','game','games','player','players','finals','court']},
 {id:'theheistchronicles',name:'The Heist Chronicles',domain:'theheistchronicles.com',topics:['Heists and robberies','Cyber and crypto heists'],keywords:['heist','heists','robbery','robberies','theft','stolen','steal','stole','criminal','crime','bank','cyber','crypto','hack','hacked','fraud','scam','security']},
 {id:'cellstop',name:'Cell Stop',domain:'cellstopheb.com',topics:['Phone repair and unlocking'],keywords:['phone','phones','repair','repairs','unlock','unlocking','screen','screens','battery','iphone','android','mobile','device','devices','charging','tablet','laptop','computer']},
 {id:'tsbrenterprises',name:'TSBR Enterprises',domain:'tsbrenterprises.com',topics:['Texas B2B local SEO'],keywords:TSBR}
];
function str(v){return v==null?'':String(v);}
function norm(v){return str(v).toLowerCase().replace(/[^a-z0-9]/g,'');}
function escapeRe(s){return str(s).replace(/[.*+?^\x24{}()|[\]\\]/g,'\\$&');}
function domainOf(v){const s=str(v).trim();if(!s)return '';try{return new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s)?s:'https://'+s).hostname.toLowerCase().replace(/^www\./,'');}catch{return '';}}
function brandByDomain(v){const d=domainOf(v);return d?BRANDS.find(b=>d===b.domain||d.endsWith('.'+b.domain))||null:null;}
function brandByName(v){
 const n=norm(v);if(!n)return null;
 if(['tsbr','tsbrenterprises','thestonebuildersrejected','tsbrenterprisesllc'].includes(n))return BRANDS.find(b=>b.id==='tsbrenterprises');
 if(n==='theupperroomdfw')return BRANDS.find(b=>b.id==='upperroomdfw');
 return BRANDS.find(b=>norm(b.name)===n||norm(b.id)===n||norm(b.domain)===n)||null;
}
function splitFooter(value){const text=str(value),m=FOOTER_RE.exec(text);return m?{body:text.slice(0,m.index),footer:text.slice(m.index)}:{body:text,footer:''};}
function withoutUrls(v){return str(v).replace(URL_RE,' ');}
function duplicateWords(value){
 const text=withoutUrls(value),out=[];
 for(const re of [/\b([\p{L}\p{N}_']+)(?:[ \t]+\1)+\b/giu,/\b((?:[\p{L}\p{N}_']+[ \t]+){1,4}[\p{L}\p{N}_']+)[ \t]+\1\b/giu])
   for(const m of text.matchAll(re)){if(['had','that'].includes(m[1].toLowerCase()))continue;if(!out.includes(m[0]))out.push(m[0]);}
 return out;
}
function dedupeText(value){
 return str(value).split(/((?:https?:\/\/|www\.)[^\s<>]+)/ig).map((p,i)=>{
   if(i%2)return p;
   for(let n=0;n<4;n++){
     const before=p;
     p=p.replace(/\b((?:[\p{L}\p{N}_']+[ \t]+){1,4}[\p{L}\p{N}_']+)[ \t]+\1\b/giu,'$1');
     p=p.replace(/\b([\p{L}\p{N}_']+)[ \t]+\1\b/giu,(all,w)=>['had','that'].includes(w.toLowerCase())?all:w);
     if(before===p)break;
   }
   return p.replace(/([\p{L}\p{N})]) +([?!,])/gu,'$1$2');
 }).join('');
}
function isLinkOnly(value){
 let t=withoutUrls(splitFooter(value).body).replace(/(^|\s)#[\p{L}\p{N}_]+/gu,' ');
 t=t.replace(/\b(?:read\s+more|learn\s+more|explore\s+here|explore|click\s+here|check\s+(?:this|it)\s+out|link\s+in\s+bio|full\s+story|see\s+more|here|visit\s+us|details|link)\b/gi,' ');
 return (t.match(/[\p{L}\p{N}]+/gu)||[]).length===0;
}
function shorten(text,max=88){const s=withoutUrls(text).replace(/\s+/g,' ').trim();return s.length<=max?s:s.slice(0,max+1).replace(/\s+\S*$/,'').replace(/[\s,;:.-]+$/,'');}
/** Clean display titles only; ingestion and deduplication hashes remain unchanged. */
function cleanTitle(value,context={}){
 const brand=dedupeText(str(context.brandName).replace(/\s+/g,' ').trim());
 let title=str(value).replace(/<[^>]*>/g,' ').replace(/&nbsp;/gi,' ').replace(/&amp;/gi,'&').replace(/\s+/g,' ').trim();
 title=dedupeText(title.replace(/[\s↗→➜➔▸►▶»›❯➝⇨]+$/gu,'').trim());
 if(brand){
   let parts=title.split(/\s*\|\s*|\s+[–—-]\s+/);
   while(parts.length>1&&norm(parts[parts.length-1])===norm(brand))parts.pop();
   if(parts.length>1&&norm(parts[0])===norm(brand))parts=parts.slice(1);
   title=parts.join(' - ').trim();
   if(context.removeBrandPrefix){const rest=title.replace(new RegExp('^'+escapeRe(brand)+'(?:\\s*[:\\-–—|]\\s*|\\s+)','i'),'').trim();if(rest)title=rest;}
 }
 title=title.replace(/^[\s:|–—-]+|[\s:|–—-]+$/g,'').trim();
 if(!title||/^(?:undefined|null|nan|home|homepage|home page)$/i.test(title)){
   let path='';try{path=new URL(context.url).pathname;}catch(_){}
   let slug=path.split('/').filter(Boolean).pop()||'';try{slug=decodeURIComponent(slug);}catch(_){}
   slug=slug.replace(/\.(html?|php|aspx)$/i,'').replace(/[-_]+/g,' ').trim();
   if(slug)title=dedupeText(slug.replace(/\b\w/g,c=>c.toUpperCase()));
   else if(context.summary&&!isLinkOnly(context.summary))title=shorten(dedupeText(context.summary),120);
   else title=brand||domainOf(context.url)||'Untitled draft';
 }
 return title;
}
function hasTerm(term,text){const t=str(term).trim();return !!t&&new RegExp('(?:^|[^\\p{L}\\p{N}])'+escapeRe(t)+'(?:$|[^\\p{L}\\p{N}])','iu').test(str(text));}
const STOP=new Set(['and','the','for','with','from','your','our','tips','guides','guide','highlights','spotlights','resources','updates','new','local','latest','articles','published','community','invitations','how','what','why','into']);
function wordsOf(v){return (str(v).toLowerCase().match(/[\p{L}\p{N}'-]+/gu)||[]).filter(w=>w.length>2&&!STOP.has(w));}
function defineLanes(input){
 const list=Array.isArray(input)?input:input==null?[]:[input];
 if(list.length<1||list.length>2)throw new Error('A brand must define 1-2 core topic lanes');
 return list.map(l=>{
   const topic=typeof l==='string'?l.trim():str(l&&(l.topic||l.name||l.title)).trim();
   if(!topic)throw new Error('Each brand lane needs a topic');
   const extra=l&&typeof l==='object'&&Array.isArray(l.keywords)?l.keywords.map(str).map(s=>s.trim()).filter(Boolean):[];
   return {topic,keywords:[...new Set([topic.toLowerCase(),...wordsOf(topic),...extra.map(k=>k.toLowerCase())])]};
 });
}
function campaignBrand(c={}){return str(c.brandName||c.brand_name||c.brand||'');}
function resolveCampaignLanes(campaign={},plan={}){
 const explicit=plan.coreTopics||plan.brandLanes||campaign.coreTopics||campaign.brandLanes||campaign.brand_lanes;
 if(explicit!=null)return defineLanes(explicit);
 const name=campaignBrand(campaign),ident=norm(name||campaign.name);
 if(['personalbrand','michaelkaswatuka','michaelskaswatuka','tsbrenterprise','michaelk'].includes(ident))
   return PERSONAL.topics.map(topic=>({topic,keywords:PERSONAL.keywords}));
 const known=(campaign.domain&&brandByDomain(campaign.domain))||brandByName(name);
 return known?known.topics.map(topic=>({topic,keywords:known.keywords})):[];
}
function checkLane(text,lanes,options={}){
 if(!lanes||!lanes.length)return {checked:false,ok:true,matches:[]};
 let body=withoutUrls(splitFooter(text).body);
 for(const b of options.ignoreBrands||[])if(b)body=body.replace(new RegExp(escapeRe(b),'ig'),' ');
 const matches=[...new Set(lanes.flatMap(l=>l.keywords||wordsOf(l.topic||l)).filter(k=>hasTerm(k,body)))];
 return {checked:true,ok:matches.length>0,matches:matches.slice(0,12)};
}
function inferSourceBrand(post={}){
 const meta=post.metadata&&typeof post.metadata==='object'?post.metadata:{};
 const explicit=post.sourceBrand||post.source_brand||post.brandName||post.brand_name||meta.sourceBrand||meta.brand_name;
 if(explicit)return str(explicit);
 const b=brandByDomain(post.sourceUrl||post.source_url||post.articleUrl||meta.content_url||post.utmUrl||'');
 if(b)return b.name;
 const m=str(post.content||post.caption||'').split(/\r?\n/)[0].match(/^(?:New (?:from|on)\s+(.+?):\s*|(.+?)\s+just published:\s*)/i);
 return m?(m[1]||m[2]).trim():'';
}
function brandsMatch(a,b){if(norm(a)===norm(b))return true;const x=brandByName(a),y=brandByName(b);return !!(x&&y&&x.id===y.id);}
function postAccount(p={}){return str(p.accountId||p.account||p.campaignId||'');}
function checkLayout(layout,history=[],opts={}){
 const account=str(opts.account);
 const rows=(Array.isArray(history)?history:[]).filter(p=>p&&(!account||!postAccount(p)||postAccount(p)===account));
 const same=p=>norm(typeof p==='string'?p:(p.layout||p.templateId))===norm(layout);
 const count=rows.slice(-6).filter(same).length;
 const now=opts.now?new Date(opts.now).getTime():Date.now();
 const weekCount=rows.filter(p=>{if(!same(p)||typeof p!=='object')return false;const t=new Date(p.usedAt||p.publishedAt||p.createdAt||p.scheduleTime||p.date||NaN).getTime();return Number.isFinite(t)&&now-t>=0&&now-t<7*86400000;}).length;
 return {allowed:count<2,count,weekCount,preferred:count===0&&weekCount===0};
}
function chooseLayout(layouts,history=[],opts={}){
 const ranked=[...new Set((layouts||[]).filter(Boolean))].map((layout,i)=>({layout,i,check:checkLayout(layout,history,opts)}))
  .filter(x=>x.check.allowed).sort((a,b)=>(a.check.count-b.check.count)||(a.check.weekCount-b.check.weekCount)||(a.i-b.i));
 if(!ranked.length)throw new Error('No layout is available without exceeding the rolling 7-post limit');
 return ranked[0].layout;
}
function checkFrame(frame={}){
 const f=frame||{},font=Number(f.headlineFontPx??f.headline_font_px),width=Number(f.width);
 let readable=typeof f.readable==='boolean'?f.readable:null,phoneFontPx=null;
 if(font>0&&width>0){phoneFontPx=Math.round(font*320/width*10)/10;if(phoneFontPx<12)readable=false;else if(readable===null)readable=true;}
 const contrast=Number(f.contrastRatio??f.contrast_ratio);
 if(contrast>0&&contrast<3)readable=false;
 if(str(f.headline).length>140)readable=false;
 return {readable,phoneFontPx};
}
function lintPost(post={},context={}){
 const campaign=context.campaign||{},plan=context.plan||{},issues=[];
 const add=(code,message,field)=>issues.push({code,message,...(field?{field}:{})});
 const title=str(post.title).trim(),content=str(post.content??post.caption??post.text??''),body=splitFooter(content).body;
 const headline=str(post.imageHeadline||post.headline);
 if(!title)add('empty_title','Title is empty','title');
 for(const [field,value] of [['title',title],['content',body],['headline',headline]]){
   const d=duplicateWords(value);if(d.length)add('duplicated_words','Duplicated words: '+d.join(', '),field);
 }
 if(isLinkOnly(content))add('link_only','Caption is empty or contains only a link without useful information','content');
 const source=inferSourceBrand(post),target=campaignBrand(campaign);
 const meta=post.metadata&&typeof post.metadata==='object'?post.metadata:{};
 const sourceKnown=brandByDomain(post.sourceUrl||post.source_url||post.articleUrl||meta.content_url||post.utmUrl||'');
 const targetKnown=(campaign.domain&&brandByDomain(campaign.domain))||brandByName(target);
 if((source&&target&&!brandsMatch(source,target))||(sourceKnown&&targetKnown&&sourceKnown.id!==targetKnown.id))
   add('brand_mismatch','Source brand ('+(source||sourceKnown.name)+') differs from campaign brand ('+(target||targetKnown.name)+')','sourceBrand');
 let lanes=[];
 try{lanes=resolveCampaignLanes(campaign,plan);}catch(e){add('invalid_brand_lanes',e.message);}
 if(lanes.length&&!isLinkOnly(content)&&!checkLane([title,content,str(post.topic),headline].join('\n'),lanes,{ignoreBrands:[target,source,targetKnown&&targetKnown.name].filter(Boolean)}).ok)
   add('off_lane','Draft is outside the campaign lanes: '+lanes.map(l=>l.topic).join('; '));
 if(BAIT_RE.test(body+'\n'+title+'\n'+headline))add('engagement_bait','Post uses engagement bait','content');
 if(INSULT_RE.test(body+'\n'+title))add('insult','Post contains an insult','content');
 if(post.firstFrame&&checkFrame(post.firstFrame).readable===false)add('unreadable_first_frame','First frame is unreadable at phone size','firstFrame');
 if(post.layout&&!checkLayout(post.layout,context.history||[],{account:postAccount(post)}).allowed)
   add('layout_fatigue','Layout exceeds two uses in a rolling 7 posts for this account','layout');
 return {id:post.id||null,ok:issues.length===0,issues};
}
function lintImport(posts=[],context={}){
 const campaigns=Array.isArray(context.campaigns)?context.campaigns:[];
 const accepted=[],rejected=[],history=[...(context.history||[])];
 for(const p of posts||[]){
   const campaign=campaigns.find(c=>c&&str(c.id)===str(p&&p.campaignId))||context.campaign||{};
   const plan=context.plans&&p?context.plans[p.campaignId]||{}:{};
   const report=lintPost(p||{},{campaign,plan,history});
   if(report.ok){accepted.push({...p,status:'draft',approvalStatus:'pending',requiresApproval:true,contentLint:{ok:true,issues:[]},approvalChecklist:approvalChecklist(p)});history.push(p);}
   else rejected.push(report);
 }
 return {accepted,rejected};
}
function hasReference(text){return /^\s*(?:[-*•]|\d+[.)])\s+\S|^\s*\|.+\|\s*$/m.test(text)||/\b(?:checklist|step[- ]by[- ]step|steps|framework|comparison|save\s+this|keep\s+this|reference|receipt|how\s+to)\b/i.test(text);}
function debateQuestion(text){return (str(text).match(/[^.!?\n]*\?/g)||[]).map(q=>q.trim()).find(q=>q.split(/\s+/).length>=7&&/\b(?:or|versus|vs\.?|rather than|instead of|would you|should|which)\b/i.test(q))||'';}
function strongOpening(text){const s=str(text).trim();return s.split(/\s+/).length>=4&&!WEAK_RE.test(s)&&(TENSION_RE.test(s)||/\d/.test(s)||s.includes('?'));}
function leadingFact(text,fallback=''){
 const cs=splitFooter(text).body.split(/(?<=[.!?])\s+|\r?\n+/).map(s=>dedupeText(withoutUrls(s)).replace(/^\s*(?:[-*•]|\d+[.)])\s+/,'').trim()).filter(s=>s&&!isLinkOnly(s)&&!/^#/.test(s)&&!BAIT_RE.test(s));
 const rank=s=>(TENSION_RE.test(s)?2:0)+(/\d/.test(s)?2:0)+(!WEAK_RE.test(s)?1:0);
 return cs.sort((a,b)=>rank(b)-rank(a))[0]||str(fallback).trim();
}
function approvalChecklist(post={},answers={}){
 const body=splitFooter(post.content??post.caption??post.text??'').body;
 const first=body.split(/\r?\n/).find(l=>l.trim())||'';
 const headline=str(post.imageHeadline||post.headline||(post.firstFrame&&post.firstFrame.headline)||'');
 const visual=checkFrame(post.firstFrame||{});
 const jargon=['llm','rag','api','saas','b2b','seo','ctr','cpc','kpi','rlhf','mcp','aeo','oauth','gpu','cac','roas','serp','sdk'].filter(j=>hasTerm(j,body));
 const checks={
  clear:!isLinkOnly(body)&&first.trim().split(/\s+/).length>=4&&!WEAK_RE.test(first)&&headline.length<=120&&visual.readable!==false,
  valuable:hasReference(body)||!!debateQuestion(body)||/\b(?:because|evidence|results?|data|instead|rather than)\b/i.test(body),
  noBait:!BAIT_RE.test(body+'\n'+headline)&&!INSULT_RE.test(body+'\n'+headline)&&duplicateWords(body).length===0,
  outsider:!(jargon.length>=2&&!/\b(?:means|meaning|in other words|that is|for example|such as|known as|called)\b/i.test(body))
 };
 const questions=APPROVAL_QUESTIONS.map(q=>({...q,suggested:checks[q.id],answer:answers&&typeof answers[q.id]==='boolean'?answers[q.id]:null}));
 return {questions,readyForReview:questions.every(q=>q.suggested),passed:questions.every(q=>q.answer===true)&&checks.noBait&&visual.readable!==false};
}
function weeklyMix({debateCount=3,weekStart=null,topics={}}={}){
 if(![2,3].includes(Number(debateCount)))throw new Error('Weekly mix needs 2 or 3 debate stances');
 const types=['reference_monograph','live_debate_stance','insider_receipt','live_debate_stance'];
 if(Number(debateCount)===3)types.push('live_debate_stance');
 return types.map((archetype,i)=>{
  let date='';
  if(weekStart){const d=new Date(String(weekStart).slice(0,10)+'T12:00:00Z');if(Number.isNaN(d.getTime()))throw new Error('Invalid weekStart');d.setUTCDate(d.getUTCDate()+i);date=d.toISOString().slice(0,10);}
  const nth=types.slice(0,i).filter(a=>a===archetype).length;
  return {id:'weekly_'+(i+1),archetype,date,day:['Monday','Tuesday','Wednesday','Thursday','Friday'][i],title:str((topics[archetype]||[])[nth]||''),format:archetype==='reference_monograph'?'carousel':'post',status:'draft',approvalStatus:'pending',requiresApproval:true};
 });
}
function withEngagementKpis(kpis){
 const out=Array.isArray(kpis)?kpis.map(k=>typeof k==='string'?{metric:k,target:'',basis:''}:{...k}):[];
 for(const metric of ['Comments','Saves per post','Shares per post','Replies per post'])
  if(!out.some(k=>norm(k.metric)===norm(metric)))out.push({metric,target:'',basis:'Median across measured posts; missing data is not zero'});
 return out;
}
function planCampaign(campaign={},input={}){
 let lanes;
 if(input.coreTopics!==undefined)lanes=defineLanes(input.coreTopics);
 else{lanes=resolveCampaignLanes(campaign);if(!lanes.length){const p=input.pillars||campaign.pillars||campaign.content_pillars||[];lanes=p.slice(0,2).map(x=>defineLanes([x])[0]);}}
 if(!lanes.length)throw new Error('A brand must define 1-2 core topic lanes');
 const mix=weeklyMix({debateCount:input.debateCount||3,weekStart:input.weekStart||null,topics:input.topics||{}});
 const rejected=[],calendar=[];
 for(const entry of [...mix,...(input.posts||input.calendar||[])]){
  const text=[entry.title,entry.caption||entry.content||'',entry.pillar||''].filter(Boolean).join('\n');
  if(text&&!checkLane(text,lanes,{ignoreBrands:[campaignBrand(campaign)]}).ok){rejected.push({id:entry.id||null,title:entry.title||'',reason:'off_lane',lanes:lanes.map(l=>l.topic)});continue;}
  calendar.push({...entry,status:'draft',approvalStatus:'pending',requiresApproval:true});
 }
 return {coreTopics:lanes,weeklyMix:calendar.filter(e=>e.archetype),calendar,rejected,kpis:withEngagementKpis(input.kpis||[])};
}
const METRICS=Object.freeze({
 impressions:['impressions','views','impression_count'],replies:['replies','comments','reply_count'],authorReplies:['authorReplies','author_replies'],
 reposts:['reposts','retweets','retweet_count'],quotes:['quotes','quote_count'],saves:['saves','bookmarks','bookmark_count'],shares:['shares'],
 profileVisits:['profileVisits','profile_visits'],follows:['follows','new_follows'],negativeFeedback:['negativeFeedback','negative_feedback']
});
function normalizeMetrics(metrics={}){
 const src=metrics&&typeof metrics==='object'?metrics:{};
 return Object.fromEntries(Object.entries(METRICS).map(([k,aliases])=>{
  for(const a of aliases)if(src[a]!=null)return [k,typeof src[a]==='number'&&Number.isFinite(src[a])&&src[a]>=0?src[a]:null];
  return [k,null];
 }));
}
function recordMetrics(post={},metrics={},opts={}){
 if(post.status!=='published')throw new Error('Metrics can only be recorded for a published post');
 const incoming=normalizeMetrics(metrics),previous=normalizeMetrics(post.distributionMetrics||{}),merged={};
 for(const k of Object.keys(METRICS))merged[k]=incoming[k]!==null?incoming[k]:previous[k];
 const at=opts.now||new Date().toISOString();
 return {...post,distributionMetrics:merged,distributionMetricsUpdatedAt:at,distributionMetricSnapshots:[...(post.distributionMetricSnapshots||[]),{recordedAt:at,metrics:incoming}].slice(-100)};
}
function medianReport(posts=[],groupBy=['skill','account']){
 const groups=new Map();
 for(const p of posts||[]){
  const key=groupBy.map(k=>str(k==='account'?(p.account||p.accountId):p[k])||'unknown'),id=JSON.stringify(key);
  if(!groups.has(id))groups.set(id,{key,rows:[]});
  groups.get(id).rows.push(normalizeMetrics(p.distributionMetrics||p.metrics||{}));
 }
 return [...groups.values()].map(({key,rows})=>{
  const medians={},measuredPosts={};
  for(const k of Object.keys(METRICS)){
   const v=rows.map(r=>r[k]).filter(x=>x!==null).sort((a,b)=>a-b),n=v.length;
   medians[k]=n?(n%2?v[(n-1)/2]:(v[n/2-1]+v[n/2])/2):null;measuredPosts[k]=n;
  }
  return {...Object.fromEntries(groupBy.map((k,i)=>[k,key[i]])),posts:rows.length,medians,measuredPosts};
 });
}
function footerExperiment(caption,postId,experiment=null){
 const text=str(caption),{body,footer}=splitFooter(text);
 if(!experiment)return {caption:text,variant:'control',active:false,requiresApproval:true};
 if(experiment.approved!==true||str(experiment.approvedBy).toLowerCase()!=='michael'||!experiment.id)
  throw new Error("A footer A/B test requires Michael's explicit approval and an experiment id");
 if(!footer)throw new Error('The footer experiment requires the original footer');
 if(str(experiment.dimension||'footer')!=='footer')throw new Error('Test one change at a time');
 const bit=crypto.createHash('sha256').update(str(experiment.id)+':'+str(postId)).digest()[0]%2;
 return {caption:bit===0?text:body,variant:bit===0?'control':'without_footer',experimentId:experiment.id,active:true,minimumPostsPerVariant:10,status:'draft',approvalStatus:'pending',requiresApproval:true,canPublish:false};
}
function winningMechanic(source={}){
 if(source.winningMechanic&&['save','debate','receipt','share','reply'].includes(source.winningMechanic))return {mechanic:source.winningMechanic,basis:'specified'};
 const text=str(source.caption||source.text||''),m=normalizeMetrics(source.metrics||{});
 const scores={
  save:hasReference(text)?2:0,
  debate:(debateQuestion(text)||/\?/.test(text)?2:0)+(/\b(?:versus|vs|disagree|debate|instead)\b/i.test(text)?1:0),
  receipt:/\b(?:results?|revenue|earned|spent|before and after|case study|screenshot|proof|data|we tested|i tested|receipt)\b/i.test(text)?2:0
 };
 const conversation=m.replies==null&&m.quotes==null?null:(m.replies||0)+(m.quotes||0);
 if((m.saves||0)>0||(conversation||0)>0){
  if(scores.receipt&&/\b(?:receipt|screenshot|proof)\b/i.test(text))return {mechanic:'receipt',basis:'source content',scores};
  return {mechanic:(m.saves||0)>=(conversation||0)?'save':'debate',basis:'supplied metrics',scores};
 }
 const ranked=Object.entries(scores).sort((a,b)=>b[1]-a[1]);
 return ranked[0][1]>0?{mechanic:ranked[0][0],basis:'source content',scores}:{mechanic:'reply',basis:'undetermined; review the source format',scores};
}
function driveDraft(input={}){
 const files=Array.isArray(input.files)?input.files:input.file?[input.file]:[];
 if(!files.length)throw new Error('At least one Drive file is required');
 const content=str(input.content??input.caption??'');
 const draft={
  id:input.id||'drive_'+crypto.createHash('sha256').update(JSON.stringify([files.map(f=>typeof f==='string'?f:f.id),input.campaignId||'',content])).digest('hex').slice(0,16),
  title:str(input.title).trim()?cleanTitle(input.title,{brandName:input.brandName}):'',
  content,campaignId:input.campaignId||null,platform:input.platform||null,accountId:input.accountId||null,
  source:'drive-to-social-content-pipeline',skill:'drive-to-social-content-pipeline',
  driveFiles:files.map(f=>typeof f==='string'?{id:f}:{id:f.id||null,name:f.name||null,url:f.url||f.webViewLink||null}),
  status:'draft',approvalStatus:'pending',requiresApproval:true,canPublish:false
 };
 for(const k of ['imageHeadline','firstFrame','layout','sourceBrand','topic'])if(input[k]!=null)draft[k]=input[k];
 draft.contentLint=lintPost(draft,{campaign:input.campaign||{},plan:input.plan||{},history:input.history||[]});
 draft.approvalChecklist=approvalChecklist(draft);
 return draft;
}
function reviewDriveDraft(draft={},answers={},reviewer=''){
 const checklist=approvalChecklist(draft,answers);
 return {...draft,approvalChecklist:checklist,morningReview:{reviewer:str(reviewer),checklistPassed:checklist.passed&&!!draft.contentLint&&draft.contentLint.ok},
  status:'draft',approvalStatus:'pending',requiresApproval:true,canPublish:false};
}
const PUZZLE_LAYOUTS=Object.freeze(['top-headline','side-panel','bottom-banner','split-columns','stacked-cards','wide-question','diagram-frame']);
function planPuzzleDay(input={}){
 const puzzles=Array.isArray(input.puzzles)?input.puzzles:[];
 if(!puzzles.length)throw new Error('At least one puzzle is required');
 const account=str(input.accountId||input.account),history=[...(input.history||[])];
 const shareIndex=Number.isInteger(input.shareIndex)?input.shareIndex:0;
 if(shareIndex<0||shareIndex>=puzzles.length)throw new Error('shareIndex is outside the puzzle list');
 const pills=input.challengePills&&input.challengePills.length?input.challengePills:['Trace the pattern','Follow the clues','Compare two paths','Find the missing link','Work backward','Connect the details','Test a new angle'];
 return puzzles.map((raw,i)=>{
  const puzzle=typeof raw==='string'?{question:raw}:raw;
  const question=str(puzzle.question).trim();if(!question)throw new Error('Each puzzle needs a question');
  const layout=chooseLayout(input.layouts||PUZZLE_LAYOUTS,history,{account});
  const recent=history.filter(h=>!account||!postAccount(h)||postAccount(h)===account).slice(-6);
  const used=v=>recent.some(h=>norm(h.challengePill)===norm(v));
  let pill=str(puzzle.challengePill).trim();if(!pill||used(pill))pill=pills.find(v=>!used(v))||'';
  const subject=str(puzzle.subject).trim()||'this puzzle';
  const situation=str(puzzle.situation).trim()||'You and a friend are working through '+subject+' before the answer is revealed.';
  let prompt=str(puzzle.prompt).replace(/\bbe honest(?:ly)?\b[,:!.\s-]*/ig,'').replace(/\bhonest answer\b[,:!.\s-]*/ig,'').trim();
  if(!prompt||BAIT_RE.test(prompt))prompt='Which clue would you use first to solve it?';
  prompt=prompt.charAt(0).toUpperCase()+prompt.slice(1);
  const shareReason=i===shareIndex?(str(puzzle.shareReason).trim()||'Keep this puzzle for your next game night, or send it to a friend who enjoys challenges.'):null;
  const draft={title:shorten(question,100),content:[question,situation+' '+prompt,shareReason].filter(Boolean).join('\n\n'),
   accountId:account||null,layout,challengePill:pill||null,imageHeadline:shorten(str(puzzle.headline).trim()||question),
   answer:puzzle.answer??null,status:'draft',approvalStatus:'pending',requiresApproval:true,canPublish:false,
   skill:'high-engagement-facebook-puzzle-format',saveOrShareReason:shareReason};
  draft.approvalChecklist=approvalChecklist(draft);history.push(draft);return draft;
 });
}
function reviewReddit(post={}){
 const {body}=splitFooter(post.caption??post.content??'');
 const first=(body.split(/\r?\n/).find(l=>l.trim())||'').trim(),headline=str(post.imageHeadline||post.headline).trim();
 const questions=(body.match(/[^.!?\n]*\?/g)||[]).map(s=>s.trim()),issues=[];
 if(!strongOpening(first))issues.push('First line must state the news and its tension');
 if(!headline||!strongOpening(headline))issues.push('Image headline must say what happened or state the tension');
 if(questions.length!==1||!debateQuestion(questions[0]||''))issues.push('Ask exactly one specific two-sided question');
 if(!checkLane(body+'\n'+headline,[{topic:'personal',keywords:PERSONAL.keywords}]).ok)issues.push('Personal-brand posts must cover tech, AI, platforms or security');
 if(BAIT_RE.test(body)||INSULT_RE.test(body))issues.push('Remove engagement bait and insults');
 if(duplicateWords(body+'\n'+headline).length)issues.push('Remove duplicated words');
 return {valid:issues.length===0,issues,replyPlan:{withinMinutes:60,draftOnly:true,instruction:'Answer substantive early comments within the first hour after publishing.'}};
}
module.exports={APPROVAL_QUESTIONS,METRICS,BRANDS,PUZZLE_LAYOUTS,splitFooter,duplicateWords,dedupeText,cleanTitle,isLinkOnly,
 defineLanes,resolveCampaignLanes,checkLane,inferSourceBrand,brandsMatch,domainOf,brandByDomain,brandByName,
 lintPost,lintImport,checkLayout,chooseLayout,approvalChecklist,checkFrame,strongOpening,shorten,leadingFact,
 debateQuestion,weeklyMix,withEngagementKpis,planCampaign,normalizeMetrics,recordMetrics,medianReport,
 footerExperiment,winningMechanic,driveDraft,reviewDriveDraft,planPuzzleDay,reviewReddit};
