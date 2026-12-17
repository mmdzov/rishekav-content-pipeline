import test from "node:test";
import assert from "node:assert/strict";
import { validate, parseJson, validFreeModel, normalizeVisuals, normalizeSlideTypes, findUnexpectedScripts, getUnexpectedScriptFields, mapLanguageRepairIds, applyLanguageRepair, validatePersianLanguage, isValidVisual } from "../src/content-guards.mjs";
const post={title:"عنوان آزمایشی معتبر",caption:"این یک کپشن آموزشی آزمایشی با دعوت به تعامل است.",category:"فلسفه و تفکر نقادانه",goal:"تحلیل",slides:[{type:"cover",title:"کاور",body:"متن کاور"},...Array.from({length:5},(_,i)=>({type:"content",title:"اسلاید "+i,body:"متن آزمایشی اسلاید"}))],research:{claims:[{id:"C1",claim:"ادعای نخست"},{id:"C2",claim:"ادعای دوم"}],sources:[{title:"A",url:"https://a.example",claims_supported:["C1"]},{title:"B",url:"https://b.example",claims_supported:["C2"]},{title:"C",url:"https://c.example",claims_supported:["C1"]}],confidence:"medium",research_summary:"خلاصه پژوهش",counterpoints:[],limitations:[]}};
test("validates carousel",()=>assert.equal(validate(post).slides.length,6));
test("blocks unverified model",()=>assert.equal(validFreeModel("paid-model",new Set(["x:free"])),false));
test("rejects unsupported visual",()=>{const p=structuredClone(post);p.slides[1].visual={type:"chart"};assert.throws(()=>validate(p),/Unsupported visual/);});
test("parses fenced JSON",()=>assert.deepEqual(parseJson('\u0060\u0060\u0060json\n{"ok":true}\n\u0060\u0060\u0060'),{ok:true}));

test("removes unsupported visual types but preserves slide content",()=>{
 const p=structuredClone(post);p.slides[1].visual={type:"chart",items:[{value:"4"}]};
 const dropped=[];normalizeVisuals(p,x=>dropped.push(x));
 assert.equal(p.slides[1].visual,undefined);assert.equal(p.slides[1].title,"اسلاید 0");
 assert.deepEqual(dropped,[{slide:2,type:"chart",reason:"unsupported_type"}]);
 assert.equal(validate(p).slides.length,6);
});
test("removes malformed visual payloads before renderer",()=>{
 const p=structuredClone(post);p.slides[1].visual={type:"grid",items:"not-an-array"};
 normalizeVisuals(p);assert.equal(p.slides[1].visual,undefined);assert.equal(validate(p).slides.length,6);
});
test("preserves valid renderer visual schemas",()=>{
 const p=structuredClone(post);p.slides[1].visual={type:"numbered",items:["یک","دو"]};
 normalizeVisuals(p);assert.equal(validate(p).slides[1].visual.type,"numbered");
});
test("extracts ordinary assistant text",async()=>{
 const {extractAssistantText}=await import("../src/content-guards.mjs");
 assert.equal(extractAssistantText({choices:[{message:{content:"  hello  "}}]}),"hello");
});
test("extracts text parts from array content",async()=>{
 const {extractAssistantText}=await import("../src/content-guards.mjs");
 assert.equal(extractAssistantText({choices:[{message:{content:[{type:"text",text:"hello "},{type:"text",text:"world"}]}}]}),"hello world");
});
test("does not mistake reasoning-only or tool-call responses for assistant text",async()=>{
 const {extractAssistantText}=await import("../src/content-guards.mjs");
 assert.equal(extractAssistantText({choices:[{message:{reasoning:"internal reasoning",tool_calls:[{}]}}]}),"");
});

test("reports unsupported claims when all their sources are inaccessible instead of silently erasing them",async()=>{
 const {retainVerifiedSources}=await import("../src/content-guards.mjs");
 const p=structuredClone(post);
 p.research.claims.push({id:"C3",claim:"claim only in broken source"});
 p.research.sources.push({title:"D",url:"https://d.example",claims_supported:["C3"]});
 const result=retainVerifiedSources(p,new Set(["A","B","C"]));
 assert.equal(result.verifiedSources,3);
 assert.deepEqual(result.excludedSources,["D"]);
 assert.deepEqual(p.research.sources.map(s=>s.title),["A","B","C"]);
 assert.deepEqual(result.unsupportedClaims.map(c=>c.id),["C3"]);
 assert.deepEqual(p.research.claims.map(c=>c.id),["C1","C2","C3"]);
});
test("does not allow fewer than three verified sources to pass the count gate",async()=>{
 const {retainVerifiedSources}=await import("../src/content-guards.mjs");
 const p=structuredClone(post);
 const result=retainVerifiedSources(p,new Set(["A","B"]));
 assert.equal(result.verifiedSources,2);
});

test("detects Hindi and Hebrew contamination in reader-facing copy",()=>{
 const p=structuredClone(post);
 p.slides[1].body="این متن دارای واژه कलंक و עייפות است.";
 const issues=findUnexpectedScripts(p);
 assert.equal(issues.length,1);
 assert.equal(issues[0].path,"slides[1].body");
 assert.throws(()=>validatePersianLanguage(p),/Unexpected non-Persian scripts/);
});

test("detects foreign scripts in standalone single-image copy and design brief",()=>{
 const p={title:"عنوان معتبر",caption:"کپشن فارسی معتبر",image:{
  headline:"عنوان فارسی",
  body:"متن فارسی",
  altText:"توصیف فارسی تصویر",
  designBrief:{independent:true,concept:"مفهوم فارسی",takeaway:"نتیجه فارسی",visualMechanism:"سازوکار فارسی",layout:"چیدمان فارسی",essentialText:"متن فارسی"},
  visual:{type:"statement",emphasis:"متن ע آلوده"}
 }};
 assert.deepEqual(findUnexpectedScripts(p).map(x=>x.path),["image.visual.emphasis"]);
 const fields=getUnexpectedScriptFields(p);
 assert.deepEqual(fields.map(x=>x.path),["image.visual.emphasis"]);
 applyLanguageRepair(p,[{path:"image.visual.emphasis",text:"تأکید فارسی اصلاح‌شده"}]);
 assert.deepEqual(findUnexpectedScripts(p),[]);
});
test("scans nested infographic labels and details for foreign scripts",()=>{
 const p={title:"عنوان معتبر",caption:"کپشن فارسی معتبر",image:{
  headline:"عنوان فارسی",
  altText:"توصیف فارسی تصویر",
  designBrief:{independent:true,concept:"مفهوم فارسی",takeaway:"نتیجه فارسی",visualMechanism:"سازوکار فارسی",layout:"چیدمان فارسی",essentialText:"متن فارسی"},
  visual:{type:"cause_effect",cause:{title:"علت فارسی",detail:"شرح علت ע آلوده"},effect:{title:"پیامد فارسی",detail:"شرح پیامد فارسی"},mechanism:"توضیح سازوکار فارسی"}
 }};
 assert.deepEqual(findUnexpectedScripts(p).map(x=>x.path),["image.visual.cause.detail"]);
 const fields=getUnexpectedScriptFields(p);
 assert.deepEqual(fields.map(x=>x.path),["image.visual.cause.detail"]);
 applyLanguageRepair(p,[{path:"image.visual.cause.detail",text:"شرح علت فارسی اصلاح‌شده"}]);
 assert.deepEqual(findUnexpectedScripts(p),[]);
});
test("allows established English technical terms in Persian copy",()=>{
 const p=structuredClone(post);
 p.title="تحلیل سیستم و Just Culture در سازمان";
 p.slides[1].body="این چارچوب به Psychological Safety و یادگیری تیمی می‌پردازد.";
 assert.deepEqual(findUnexpectedScripts(p),[]);
 assert.equal(validatePersianLanguage(p),p);
});

test("checks visual labels as reader-facing text",()=>{
 const p=structuredClone(post);
 p.slides[1].visual={type:"grid",items:[{title:"خطای فعال",label:"עייפות"}]};
 const issues=findUnexpectedScripts(p);
 assert.equal(issues.length,1);
 assert.equal(issues[0].path,"slides[1].visual.items[0].label");
});


test("normalizes model slide-type drift by position without changing slide content",()=>{
 const p=structuredClone(post);p.slides[5].type="cover";p.slides[1].type="unexpected";
 const changes=[];normalizeSlideTypes(p,x=>changes.push(x));
 assert.equal(p.slides[0].type,"cover");assert.ok(p.slides.slice(1).every(s=>s.type==="content"));
 assert.equal(changes.length,2);assert.equal(validate(p).slides.length,6);
});

test("rejects duplicate source URLs and duplicate claim IDs",()=>{
 const p=structuredClone(post);p.research.sources[1].url=p.research.sources[0].url;
 assert.throws(()=>validate(p),/Duplicate source URL/);
 const q=structuredClone(post);q.research.claims[1].id="C1";
 assert.throws(()=>validate(q),/Duplicate research claim ID/);
});

test("rejects claims that have no source mapping",()=>{
 const p=structuredClone(post);p.research.claims.push({id:"C3",claim:"بدون منبع"});
 assert.throws(()=>validate(p),/no mapped source/);
});

test("drops visuals with invalid item fields or flow direction",()=>{
 const p=structuredClone(post);p.slides[1].visual={type:"flow",direction:"diagonal",items:[{title:12}]};
 const dropped=[];normalizeVisuals(p,x=>dropped.push(x));
 assert.equal(p.slides[1].visual,undefined);assert.equal(dropped.length,1);
});

test("parses JSON with braces inside strings and surrounding prose",()=>{
 assert.deepEqual(parseJson('Here is JSON: {"text":"brace } and { inside","ok":true} done'),{text:"brace } and { inside",ok:true});
});

test("reports incomplete JSON clearly",()=>{
 assert.throws(()=>parseJson('{"ok":true'),/incomplete JSON object/);
});

test("drops visuals containing empty cards",()=>{
 const p=structuredClone(post);p.slides[1].visual={type:"grid",items:[{}]};
 normalizeVisuals(p);assert.equal(p.slides[1].visual,undefined);
});

test("language scanning safely handles malformed container shapes before schema validation",()=>{
 assert.deepEqual(findUnexpectedScripts({slides:{not:"an array"}}),[]);
 assert.deepEqual(findUnexpectedScripts({slides:[{visual:{items:{not:"an array"}}}]}),[]);
});

test("exports a shared visual contract for renderer and publisher preflight",()=>{
 assert.equal(isValidVisual({type:"flow",items:[{title:"الف"}]}),true);
 assert.equal(isValidVisual({type:"flow",direction:"diagonal",items:[{title:"الف"}]}),false);
 assert.equal(isValidVisual({type:"network",items:[{title:"الف"}],result:"نتیجه"}),true);
 assert.equal(isValidVisual({type:"network",items:[{title:"الف"}]}),false);
});

test("detects additional non-Persian scripts such as Thai, Japanese and Korean",()=>{
 const p=structuredClone(post);p.slides[2].body="ภาษาไทย 日本語 한국어";
 const issues=findUnexpectedScripts(p);
 assert.ok(issues.some(x=>x.path==="slides[2].body"));
});

test("enforces one shared 6–12 slide contract for renderer, Notion fetch and publisher",async()=>{
 const {validateCarouselPayload}=await import("../src/content-guards.mjs");
 const p={postId:"RSK-TEST-1",title:"عنوان آزمایشی معتبر",caption:"این یک کپشن آموزشی آزمایشی با دعوت به تعامل است.",slides:[{type:"cover",title:"کاور",body:"متن کاور"},...Array.from({length:5},(_,i)=>({type:"content",title:"اسلاید "+i,body:"متن آزمایشی"}))]};
 assert.equal(validateCarouselPayload(p),p);
 const tooShort=structuredClone(p);tooShort.slides.pop();
 assert.throws(()=>validateCarouselPayload(tooShort),/6–12 slides/);
 const max=structuredClone(p);while(max.slides.length<12)max.slides.push({type:"content",title:"اسلاید افزوده",body:"متن آزمایشی"});assert.equal(validateCarouselPayload(max),max);const tooLong=structuredClone(max);tooLong.slides.push({type:"content",title:"سیزده",body:"متن"});
 assert.throws(()=>validateCarouselPayload(tooLong),/6–12 slides/);
 const foreign=structuredClone(p);foreign.slides[1].body="متن कलंक";
 assert.throws(()=>validateCarouselPayload(foreign),/Unexpected foreign scripts/);
});
test("rejects empty research claims rather than counting them as evidence",()=>{
 const p=structuredClone(post);p.research.claims[0].claim="   ";
 assert.throws(()=>validate(p),/non-empty string/);
});

test("builds a single-image payload only from an independent image brief",async()=>{
 const {buildSingleImagePayload}=await import("../src/single-image-generation.mjs");
 const {validateSingleImagePayload}=await import("../src/single-image-contract.mjs");
 const post={title:"عنوان اصلی پست",caption:"این کپشن برای یک محتوای آموزشی معتبر است و بیش از سی نویسه دارد."};
 const image={
  headline:"چرا رشد همیشه نشانه موفقیت نیست؟",
  body:"گاهی افزایش فروش، پول کافی برای پرداخت هزینه‌های فردا باقی نمی‌گذارد.",
  altText:"تصویر مستقل درباره تفاوت رشد فروش و توان پرداخت هزینه‌های جاری.",
  visual:{type:"statement",kicker:"یک تمایز مهم",emphasis:"فروش بیشتر، تضمین نقدینگی نیست"},
  designBrief:{
   independent:true,
   concept:"رشد فروش می‌تواند هم‌زمان فشار نقدینگی ایجاد کند.",
   takeaway:"فروش بیشتر همیشه به معنی توان پرداخت بیشتر نیست.",
   visualMechanism:"تفاوت میان ثبت فروش و زمان واقعی ورود پول به حساب نشان داده شود.",
   layout:"یک مسیر دوشاخه، فروش ثبت‌شده را از پول وصول‌شده جدا کند.",
   essentialText:"فروش ثبت‌شده ≠ پول وصول‌شده"
  }
 };
 const payload=buildSingleImagePayload({postId:"RSK-TEST-IMAGE",post,image});
 assert.equal(payload.format,"single_image");
 assert.equal(payload.image.headline,image.headline);
 assert.equal(payload.image.designBrief.concept,image.designBrief.concept);
 assert.equal(validateSingleImagePayload(payload),payload);
});
test("refuses to derive a single-image payload from carousel slides",async()=>{
 const {buildSingleImagePayload}=await import("../src/single-image-generation.mjs");
 const post={title:"عنوان اصلی پست",caption:"این کپشن برای یک محتوای آموزشی معتبر است و بیش از سی نویسه دارد.",slides:[{title:"عنوان اسلاید اول",body:"متن اسلاید اول"}]};
 assert.throws(()=>buildSingleImagePayload({postId:"RSK-TEST-IMAGE",post}),/independently authored image payload/);
});
test("truncates long independently authored single-image copy within the renderer contract",async()=>{
 const {buildSingleImagePayload}=await import("../src/single-image-generation.mjs");
 const image={
  headline:"عنوان مستقل برای تصویر تک‌قابی",
  body:"واژه ".repeat(120),
  altText:"توصیف تصویر مستقل برای دسترس‌پذیری.",
  visual:{type:"statement",kicker:"نکته",emphasis:"یک پیام مستقل"},
  designBrief:{
   independent:true,concept:"یک مفهوم مستقل و روشن برای تصویر.",
   takeaway:"مخاطب باید یک نکته روشن را به خاطر بسپارد.",
   visualMechanism:"رابطه میان دو مفهوم به شکل دیداری نشان داده می‌شود.",
   layout:"دو بخش تصویری با یک ارتباط روشن در مرکز قاب.",
   essentialText:"پیام اصلی"
  }
 };
 const payload=buildSingleImagePayload({postId:"RSK-TEST-IMAGE",post:{title:"عنوان اصلی پست",caption:"این کپشن برای یک محتوای آموزشی معتبر است و بیش از سی نویسه دارد."},image});
 assert.ok(payload.image.body.length<=420);
 assert.ok(!payload.image.body.endsWith(" "));
});
test("maps opaque language-repair IDs back to exact expected field paths",()=>{
 const targets=[{path:"slides[0].body",text:"آلوده"},{path:"slides[3].body",text:"آلوده دوم"}];
 assert.deepEqual(mapLanguageRepairIds([{id:"F1",text:"متن پاک اول"},{id:"F2",text:"متن پاک دوم"}],targets),[
  {path:"slides[0].body",text:"متن پاک اول"},{path:"slides[3].body",text:"متن پاک دوم"}
 ]);
 assert.throws(()=>mapLanguageRepairIds([{id:"slides[0].body",text:"متن پاک"}],targets),/unexpected field ID/);
 assert.throws(()=>mapLanguageRepairIds([{id:"F1",text:"متن پاک"}],targets),/omitted/);
 assert.throws(()=>mapLanguageRepairIds([{id:"F1",text:"متن پاک"},{id:"F1",text:"متن دیگر"}],targets),/duplicate/);
});

test("repairs only contaminated reader-facing fields by exact path",()=>{
 const p=structuredClone(post);
 p.slides[4].title="این عنوان دارای ц и к است";
 p.slides[4].body="این متن ע ק دارد";
 const fields=getUnexpectedScriptFields(p);
 assert.deepEqual(fields.map(item=>item.path),["slides[4].title","slides[4].body"]);
 applyLanguageRepair(p,[
  {path:"slides[4].title",text:"این عنوان فارسی اصلاح‌شده است"},
  {path:"slides[4].body",text:"این متن فارسی اصلاح‌شده است"}
 ]);
 assert.equal(p.slides[4].title,"این عنوان فارسی اصلاح‌شده است");
 assert.equal(p.slides[4].body,"این متن فارسی اصلاح‌شده است");
 assert.equal(p.slides[0].title,"کاور");
 assert.deepEqual(findUnexpectedScripts(p),[]);
});

test("fails closed when targeted language repair omits, duplicates or contaminates a field",()=>{
 const p=structuredClone(post);p.slides[2].body="متن با ע آلودگی";
 assert.throws(()=>applyLanguageRepair(structuredClone(p),[]),/omitted/);
 assert.throws(()=>applyLanguageRepair(structuredClone(p),[
  {path:"slides[2].body",text:"متن پاک"},
  {path:"slides[2].body",text:"متن دوم"}
 ]),/duplicate/);
 assert.throws(()=>applyLanguageRepair(structuredClone(p),[
  {path:"slides[2].body",text:"متن با ע آلودگی"}
 ]),/contamination/);
 assert.throws(()=>applyLanguageRepair(structuredClone(p),[
  {path:"slides[2].title",text:"عنوان پاک"}
 ]),/unexpected field path/);
});


test("builds one consistent ID-based contract for first and retry language repairs",async()=>{
 const {buildLanguageRepairMessages}=await import("../src/language-repair.mjs");
 for(const retry of [false,true]){
  const messages=buildLanguageRepairMessages([{path:"slides[2].body",text:"متن آلوده"},{path:"slides[4].visual.items[1].label",text:"برچسب آلوده"}],{retry});
  assert.match(messages[0].content,/top-level replacements array/);
  assert.match(messages[0].content,/exactly id and text/);
  const payload=JSON.parse(messages[1].content);
  assert.deepEqual(payload.fields,[{id:"F1",text:"متن آلوده"},{id:"F2",text:"برچسب آلوده"}]);
  assert.equal("path" in payload.fields[0],false);
 }
});


test("bounds Persian repair output and reasoning for one-field requests",async()=>{
 const {LANGUAGE_REPAIR_MAX_TOKENS,buildLanguageRepairMessages}=await import("../src/language-repair.mjs");
 const {languageRepairRequestOptions,languageRepairRetryRequestOptions}=await import("../src/inference-policy.mjs");
 assert.equal(LANGUAGE_REPAIR_MAX_TOKENS,2500);
 for(const retry of [false,true]){
  const messages=buildLanguageRepairMessages([{path:"slides[3].title",text:"عنوان آلوده"}],{retry});
  const payload=JSON.parse(messages[1].content);
  assert.equal(payload.fields.length,1);
  assert.match(messages[0].content,/no more than 600 Persian characters/);
 }
 assert.deepEqual(languageRepairRequestOptions("nvidia/nemotron-3.5-lightning:free").reasoning,{max_tokens:32});
 assert.deepEqual(languageRepairRetryRequestOptions("nvidia/nemotron-3.5-lightning:free").reasoning,{max_tokens:32});
});
