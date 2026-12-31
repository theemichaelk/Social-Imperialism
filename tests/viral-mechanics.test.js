'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const v=require('../packages/core/src/commando/viralMechanics');
const svc=require('../apps/desktop/services/brandBrainAutomation');
const importer=require('../scripts/import-posting-campaigns');
const reddit=require('../packages/core/src/commando/viralDeconstructor/redditPersonalBrandPipeline');
const footer='\n\n.\n.\n.\n.\n.\n.\n.\n#fyp #reels #trendingpost #michaelk #tsbrenterprises';
function memory(initial={}){
 const map=new Map(Object.entries(initial).map(([k,val])=>[k,JSON.stringify(val)]));
 return {getItem:k=>map.has(k)?map.get(k):null,setItem:(k,val)=>map.set(k,String(val)),removeItem:k=>map.delete(k)};
}
const draft=(id,extra={})=>({id,campaignId:'tsbr',title:'Dallas businesses need local SEO',content:'Dallas businesses can compare three local SEO steps before hiring an agency.',status:'draft',approvalStatus:'pending',...extra});
const tsbr={id:'tsbr',brandName:'The Stone Builders Rejected',domain:'tsbrenterprises.com'};
const design={id:'design',brandName:'DFW Design Pros',domain:'dfwdesignpros.com'};

test('Brand Brain generates clean titles and captions without repeating the brand',async()=>{
 const store=memory();svc.seedBrandBrains(store);
 const brain=svc.listBrandBrains(store).find(b=>b.brand_name==='DFW Design Pros');
 assert.ok(brain);
 const item={item_id:'test-title',title:'DFW DFW Design Pros',url:'https://dfwdesignpros.com/',summary:'Custom logos help local restaurants stand out from nearby competitors.',key_points:['Review the the website navigation ↗']};
 const before=JSON.stringify(item);
 const variants=await svc.generateAllVariants(item,brain,{}, {platforms:['facebook','x','threads','pinterest','instagram','linkedin']});
 assert.ok(Object.keys(variants).length>=4);
 for(const [platform,variant] of Object.entries(variants)){
   const text=String(variant.text||'');
   assert.doesNotMatch(text,/DFW\s+DFW/i,platform);
   assert.doesNotMatch(text,/New (?:from|on) DFW Design Pros:\s*DFW Design Pros/i,platform);
   assert.doesNotMatch(text,/\bthe the\b/i,platform);
   assert.equal(variant.metadata.title,'Custom logos help local restaurants stand out from nearby competitors.',platform);
 }
 assert.equal(JSON.stringify(item),before,'source item and ingestion data stay unchanged');
});

test('Brand Brain cleans enhanced output and preserves the personal footer',async()=>{
 const store=memory();svc.seedBrandBrains(store);
 const brain=svc.listBrandBrains(store).find(b=>b.brand_name==='DFW Design Pros');
 const item={title:'DFW Design Pros | Custom website design',url:'https://dfwdesignpros.com/web-design',summary:'A clear website helps customers request a quote.'};
 const result=await svc.generateVariant('facebook',item,brain,{llmEnhancer:async()=>({text:'New from DFW Design Pros: DFW DFW Design Pros offers custom website design.\n\nhttps://example.com/same/same'+footer})});
 assert.doesNotMatch(result.text,/DFW\s+DFW/);
 assert.ok(result.text.includes('https://example.com/same/same'));
 assert.ok(result.text.endsWith(footer));
 assert.equal(v.cleanTitle('',{url:'https://dfwdesignpros.com/logo-design-guide'}),'Logo Design Guide');
 assert.equal(v.cleanTitle('Website Design | DFW Design Pros',{brandName:'DFW Design Pros'}),'Website Design');
});

test('Brand Brain reroutes mismatched brands and leaves drafts pending approval',async()=>{
 for(const own of [true,false]){
  const store=memory({campaigns:own?[tsbr,design]:[tsbr]});svc.seedBrandBrains(store);
  const brain=svc.listBrandBrains(store).find(b=>b.brand_name==='DFW Design Pros');
  const result=await svc.queuePublishJob(store,{
   text:'Custom website designs help restaurants show their menus to visitors.',brand_group:brain.brand_group,
   idempotency_key:'route-'+own,utm_url:'https://dfwdesignpros.com/web-design',event_id:'event-'+own,trigger_type:'new_content',mode:'draft',
   targets:[{platform:'facebook',account_id:'test-account'}],
   metadata:{site_id:brain.site_id,brand_name:brain.brand_name,campaign_id:'tsbr',title:'Website Website design',content_url:'https://dfwdesignpros.com/web-design'}
  });
  assert.equal(result.queued,true,JSON.stringify(result));
  const [rec]=JSON.parse(store.getItem('scheduled_posts'));
  assert.equal(rec.campaignId,own?'design':null);
  assert.equal(rec.status,'draft');assert.equal(rec.approvalStatus,'pending');
  assert.equal(rec.title,'Website design');
  assert.equal(rec.contentLint.routingIssue.code,'brand_mismatch');
  if(!own)assert.equal(rec.contentLint.ok,false);
 }
});

test('campaign plans define one or two lanes, weekly mix and engagement KPIs',()=>{
 assert.throws(()=>v.defineLanes([]),/1-2/);
 assert.throws(()=>v.defineLanes(['a','b','c']),/1-2/);
 for(const debateCount of [2,3]){
  const plan=v.planCampaign(tsbr,{debateCount,weekStart:'2027-01-04'});
  assert.equal(plan.weeklyMix.filter(e=>e.archetype==='reference_monograph').length,1);
  assert.equal(plan.weeklyMix.filter(e=>e.archetype==='live_debate_stance').length,debateCount);
  assert.equal(plan.weeklyMix.filter(e=>e.archetype==='insider_receipt').length,1);
  assert.ok(plan.calendar.every(e=>e.status==='draft'&&e.approvalStatus==='pending'));
  for(const metric of ['Saves per post','Shares per post','Replies per post'])assert.ok(plan.kpis.some(k=>k.metric===metric));
 }
 const bad=v.planCampaign(tsbr,{posts:[{id:'x',title:'Roasted tomato soup recipe'}]});
 assert.equal(bad.rejected[0].reason,'off_lane');
});

test('pre-import lint holds back bad copy and mismatched brands without writing',async()=>{
 const data={campaigns:[tsbr,design],scheduled_posts:[]};
 const prisma={projectSetting:{
  findUnique:async({where})=>{const k=where.projectId_key.key;return k in data?{value:JSON.stringify(data[k])}:null;},
  upsert:async()=>{throw new Error('preflight must not write');}
 }};
 const posts=[
  draft('good'),draft('dup',{title:'Dallas Dallas businesses'}),draft('empty',{title:''}),
  draft('link',{content:'Read more https://example.com'}),
  draft('brand',{sourceUrl:'https://dfwdesignpros.com/logos'}),
  draft('off',{title:'Roasted tomato soup',content:'Simmer tomatoes with basil until the soup becomes thick.'})
 ];
 const result=await importer.preflightImport(prisma,'project',{posts});
 assert.deepEqual(result.accepted.map(p=>p.id),['good']);
 const codes=Object.fromEntries(result.rejected.map(r=>[r.id,r.issues.map(i=>i.code)]));
 assert.ok(codes.dup.includes('duplicated_words'));
 assert.ok(codes.empty.includes('empty_title'));
 assert.ok(codes.link.includes('link_only'));
 assert.ok(codes.brand.includes('brand_mismatch'));
 assert.ok(codes.off.includes('off_lane'));
 assert.equal(result.accepted[0].status,'draft');
 assert.equal(result.accepted[0].approvalStatus,'pending');
 await assert.rejects(()=>importer.preflightImport(prisma,'project',{posts:[draft('live',{status:'published'})]}),/draft/);
});

test('layouts are limited per account and templates record their winning mechanic',()=>{
 const history=[{accountId:'a',layout:'top'},{accountId:'a',layout:'top'},{accountId:'b',layout:'side'}];
 assert.equal(v.checkLayout('top',history,{account:'a'}).allowed,false);
 assert.equal(v.checkLayout('top',history,{account:'b'}).allowed,true);
 assert.equal(v.chooseLayout(['top','side'],history,{account:'a'}),'side');
 assert.equal(v.winningMechanic({caption:'Save this checklist before your next audit.'}).mechanic,'save');
 assert.equal(v.winningMechanic({caption:'We tested three designs.',winningMechanic:'receipt'}).mechanic,'receipt');
});

test('Drive drafts require all four review answers and remain drafts',()=>{
 const d=v.driveDraft({files:[{id:'file1',name:'guide.png'}],title:'Dallas local SEO checklist',content:'Dallas businesses lost calls after changing their profiles. Save this checklist.\n- Check your opening hours.',campaignId:'tsbr',campaign:tsbr});
 assert.equal(d.approvalChecklist.passed,false);
 const reviewed=v.reviewDriveDraft(d,{clear:true,valuable:true,noBait:true,outsider:true},'reviewer');
 assert.equal(reviewed.morningReview.checklistPassed,true);
 assert.equal(reviewed.status,'draft');assert.equal(reviewed.approvalStatus,'pending');assert.equal(reviewed.canPublish,false);
 const failed=v.reviewDriveDraft(d,{clear:true,valuable:false,noBait:true,outsider:true},'reviewer');
 assert.equal(failed.morningReview.checklistPassed,false);
});

test('daily puzzles rotate layouts, retire challenge pills and add one share reason',()=>{
 const history=[{accountId:'a',layout:'top-headline',challengePill:'Only sharp minds'}];
 const result=v.planPuzzleDay({accountId:'a',history,puzzles:Array.from({length:7},(_,i)=>({question:'Which number completes sequence '+(i+1)+'?',challengePill:'Only sharp minds',prompt:'Be honest: which number is next?'}))});
 assert.equal(result.filter(p=>p.saveOrShareReason).length,1);
 assert.ok(result.every(p=>p.status==='draft'&&!/be honest/i.test(p.content)));
 assert.equal(result[0].challengePill==='Only sharp minds',false);
 const all=[...history,...result];
 for(let i=1;i<all.length;i++){
  const window=all.slice(Math.max(0,i-6),i+1);
  assert.ok(window.filter(p=>p.layout===all[i].layout).length<=2);
  assert.notEqual(all[i].challengePill,all[i-1].challengePill);
 }
});

test('Reddit draft leads with news and preserves footer unless an approved A/B test is active',()=>{
 const caption=v.splitFooter('').body;
 const input={sourceStudy:{redditPostBody:'A browser company announced a new tracking setting.',linkedUrl:'https://example.com/news',linkedArticle:'The company announced a tracking setting that blocks more trackers.',topComments:['Some websites may break.']},
  news:'Firefox released a new browser privacy setting',tension:'some websites still break when users enable it',
  imageHeadline:'Firefox released a browser privacy setting that blocks trackers',
  bodyParagraphs:['The browser now blocks additional tracking scripts by default. Users can inspect which trackers were stopped on each page.','Some websites depend on those scripts for login or payment. Users may need to disable the setting for an individual website.'],
  takeaway:'Privacy controls work best when people can see the trade-off.',
  question:'Should browsers block all tracking scripts by default or let users choose which websites can track them?'};
 const d=reddit.buildPersonalBrandDraft(input);
 assert.ok(d.caption.startsWith('Firefox released a new browser privacy setting, but'));
 assert.deepEqual(d.caption.split(String.fromCharCode(10)).filter(Boolean).slice(-8),['.','.','.','.','.','.','.','#fyp #reels #trendingpost #michaelk #tsbrenterprises']);
 assert.equal(reddit.redditFooterExperiment(d.caption,'1').caption,d.caption);
 assert.throws(()=>reddit.redditFooterExperiment(d.caption,'1',{id:'test',approved:false,approvedBy:'Michael'}),/approval/);
 const variants=Array.from({length:20},(_,i)=>reddit.redditFooterExperiment(d.caption,String(i),{id:'test',approved:true,approvedBy:'Michael'}));
 assert.deepEqual(new Set(variants.map(x=>x.variant)),new Set(['control','without_footer']));
 assert.ok(variants.every(x=>x.status==='draft'&&x.canPublish===false));
 for(const x of variants)if(x.variant==='control')assert.equal(x.caption,d.caption);else assert.equal(x.caption,v.splitFooter(d.caption).body);
 assert.equal(reddit.redditFooterExperiment(d.caption,'3',{id:'test',approved:true,approvedBy:'Michael'}).caption,variants[3].caption);
 assert.deepEqual(v.reviewReddit({caption:d.caption,imageHeadline:input.imageHeadline}).issues,[]);
 assert.equal(caption,'');
});

test('published metrics preserve missing values and report medians per skill and account',()=>{
 assert.throws(()=>v.recordMetrics({status:'draft'},{views:2}),/published/);
 const a=v.recordMetrics({status:'published',skill:'rss',account:'a'},{views:10,saves:0});
 const b=v.recordMetrics({status:'published',skill:'rss',account:'a'},{views:30});
 const c=v.recordMetrics({status:'published',skill:'rss',account:'b'},{});
 assert.equal(a.distributionMetrics.saves,0);assert.equal(a.distributionMetrics.shares,null);
 const report=v.medianReport([a,b,c]);
 const first=report.find(r=>r.account==='a'),second=report.find(r=>r.account==='b');
 assert.equal(first.medians.impressions,20);assert.equal(first.medians.saves,0);
 assert.equal(second.medians.impressions,null);
});
