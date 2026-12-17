export const categories=["کسب‌وکار و مدیریت","اقتصاد و ثروت","روان‌شناسی و رفتار","فلسفه و تفکر نقادانه","جامعه و قدرت","علم و فناوری"];
export const goals=["آموزش","تحلیل","اصلاح باور","چارچوب کاربردی","مطالعه موردی"];

export function parseJson(input){
 let source=String(input??"").trim();
 const fenced=source.match(/```(?:json)?\s*([\s\S]*?)```/i);
 if(fenced)source=fenced[1].trim();
 const start=source.indexOf("{");
 if(start<0)throw new SyntaxError("Model response contains no JSON object.");
 let depth=0,inString=false,escaped=false,end=-1;
 for(let i=start;i<source.length;i++){
  const ch=source[i];
  if(inString){
   if(escaped){escaped=false;continue;}
   if(ch==="\\"){escaped=true;continue;}
   if(ch==='"')inString=false;
   continue;
  }
  if(ch==='"'){inString=true;continue;}
  if(ch==="{")depth++;
  else if(ch==="}"){
   depth--;
   if(depth===0){end=i;break;}
   if(depth<0)break;
  }
 }
 if(end<0)throw new SyntaxError("Model response contains an incomplete JSON object.");
 return JSON.parse(source.slice(start,end+1));
}

export function validFreeModel(id,set){return typeof id==="string"&&set instanceof Set&&set.has(id);}

function singleImageTextRefs(post){
 const image=post?.singleImage??post?.image;
 if(!image||typeof image!=="object")return [];
 const root=post?.singleImage?"singleImage":"image";
 const refs=[];
 const add=(path,parent,key)=>{
  const value=parent?.[key];
  if(typeof value==="string")refs.push({path,value,parent,key});
 };
 for(const key of ["headline","body","eyebrow","altText"])add(root+"."+key,image,key);
 const brief=image.designBrief;
 for(const key of ["concept","takeaway","visualMechanism","layout","essentialText"])add(root+".designBrief."+key,brief,key);
 const visual=image.visual;
 for(const key of ["kicker","emphasis","quote","attribution","value","label","context","takeaway","result","outcome","mechanism"])add(root+".visual."+key,visual,key);
 for(const part of ["left","right","cause","effect"]){
  const value=visual?.[part];
  for(const key of ["label","title","detail"])add(root+".visual."+part+"."+key,value,key);
 }
 for(const [i,item] of (Array.isArray(visual?.items)?visual.items:[]).entries()){
  if(item&&typeof item==="object")for(const key of ["title","label","detail","value"])add(root+".visual.items["+i+"]."+key,item,key);
  else if(typeof item==="string")refs.push({path:root+".visual.items["+i+"]",value:item,parent:visual.items,key:i});
 }
 return refs;
}

export function findUnexpectedScripts(post){
 const fields=[];
 const add=(path,value)=>{
  if(typeof value!=="string")return;
  const matches=[...value.matchAll(/[\u0370-\u03FF\u0400-\u05FF\u0700-\u074F\u0780-\u085F\u0900-\u0DFF\u0E00-\u0FFF\u1000-\u109F\u10A0-\u10FF\u1200-\u137F\u1780-\u17FF\u3040-\u30FF\u3100-\u312F\u3130-\u318F\u3400-\u4DBF\u4E00-\u9FFF\uA960-\uA97F\uAC00-\uD7AF\uF900-\uFAFF]/gu)];
  if(matches.length)fields.push({path,count:matches.length,samples:[...new Set(matches.slice(0,5).map(x=>x[0]))]});
 };
 add("title",post?.title);add("caption",post?.caption);
 for(const [i,slide] of (Array.isArray(post?.slides)?post.slides:[]).entries()){
  add("slides["+i+"].title",slide?.title);add("slides["+i+"].body",slide?.body);add("slides["+i+"].eyebrow",slide?.eyebrow);
  for(const [j,item] of (Array.isArray(slide?.visual?.items)?slide.visual.items:[]).entries()){
   if(item&&typeof item==="object")for(const key of ["title","label","detail","value"])add("slides["+i+"].visual.items["+j+"]."+key,item[key]);
   else add("slides["+i+"].visual.items["+j+"]",item);
  }
  add("slides["+i+"].visual.result",slide?.visual?.result);
  add("slides["+i+"].visual.label",slide?.visual?.label);
 }
 for(const ref of singleImageTextRefs(post))add(ref.path,ref.value);
 return fields;
}
export function getUnexpectedScriptFields(post){
 const refs=[];
 const add=(path,parent,key)=>{
  const value=parent?.[key];
  if(typeof value==="string")refs.push({path,value,parent,key});
 };
 add("title",post,"title");add("caption",post,"caption");
 for(const [i,slide] of (Array.isArray(post?.slides)?post.slides:[]).entries()){
  add("slides["+i+"].title",slide,"title");add("slides["+i+"].body",slide,"body");add("slides["+i+"].eyebrow",slide,"eyebrow");
  for(const [j,item] of (Array.isArray(slide?.visual?.items)?slide.visual.items:[]).entries()){
   if(item&&typeof item==="object")for(const key of ["title","label","detail","value"])add("slides["+i+"].visual.items["+j+"]."+key,item,key);
   else add("slides["+i+"].visual.items["+j+"]",slide.visual.items,j);
  }
  add("slides["+i+"].visual.result",slide?.visual,"result");
  add("slides["+i+"].visual.label",slide?.visual,"label");
 }
 refs.push(...singleImageTextRefs(post));
 const paths=new Set(findUnexpectedScripts(post).map(issue=>issue.path));
 return refs.filter(ref=>paths.has(ref.path)).map(({path,value})=>({path,text:value}));
}

export function mapLanguageRepairIds(replacements,targets){
 if(!Array.isArray(replacements))throw Error("Language repair must return a replacements array.");
 if(!Array.isArray(targets)||!targets.length)throw Error("Language repair has no expected target fields.");
 const expected=new Map(targets.map((target,index)=>["F"+(index+1),target.path]));
 const seen=new Set();
 const mapped=[];
 for(const replacement of replacements){
  if(!replacement||typeof replacement.id!=="string"||!expected.has(replacement.id))throw Error("Language repair returned an unexpected field ID: "+String(replacement?.id??"missing"));
  if(seen.has(replacement.id))throw Error("Language repair returned a duplicate field ID: "+replacement.id);
  if(typeof replacement.text!=="string"||!replacement.text.trim())throw Error("Language repair returned empty replacement text for "+replacement.id);
  seen.add(replacement.id);
  mapped.push({path:expected.get(replacement.id),text:replacement.text});
 }
 if(seen.size!==expected.size)throw Error("Language repair omitted one or more field IDs: "+[...expected.keys()].filter(id=>!seen.has(id)).join(","));
 return mapped;
}

export function applyLanguageRepair(post,replacements){
 const targets=getUnexpectedScriptFields(post);
 if(!targets.length)return post;
 if(!Array.isArray(replacements))throw Error("Language repair must return a replacements array.");
 const expected=new Set(targets.map(item=>item.path));
 const seen=new Set();
 for(const replacement of replacements){
  if(!replacement||typeof replacement.path!=="string"||!expected.has(replacement.path))throw Error("Language repair returned an unexpected field path.");
  if(seen.has(replacement.path))throw Error("Language repair returned a duplicate field path.");
  if(typeof replacement.text!=="string"||!replacement.text.trim())throw Error("Language repair returned empty replacement text for "+replacement.path);
  if(findUnexpectedScripts({title:replacement.text}).length)throw Error("Language repair left foreign-script contamination in "+replacement.path);
  seen.add(replacement.path);
 }
 if(seen.size!==expected.size)throw Error("Language repair omitted one or more contaminated fields.");
 const refs=[];
 const add=(path,parent,key)=>{if(typeof parent?.[key]==="string")refs.push({path,parent,key});};
 add("title",post,"title");add("caption",post,"caption");
 for(const [i,slide] of (Array.isArray(post?.slides)?post.slides:[]).entries()){
  add("slides["+i+"].title",slide,"title");add("slides["+i+"].body",slide,"body");add("slides["+i+"].eyebrow",slide,"eyebrow");
  for(const [j,item] of (Array.isArray(slide?.visual?.items)?slide.visual.items:[]).entries()){
   if(item&&typeof item==="object")for(const key of ["title","label","detail","value"])add("slides["+i+"].visual.items["+j+"]."+key,item,key);
   else add("slides["+i+"].visual.items["+j+"]",slide.visual.items,j);
  }
  add("slides["+i+"].visual.result",slide?.visual,"result");
  add("slides["+i+"].visual.label",slide?.visual,"label");
 }
 refs.push(...singleImageTextRefs(post));
 const byPath=new Map(replacements.map(item=>[item.path,item.text]));
 for(const ref of refs)if(byPath.has(ref.path))ref.parent[ref.key]=byPath.get(ref.path);
 const remaining=findUnexpectedScripts(post);
 if(remaining.length)throw Error("Language repair did not clear all foreign-script contamination: "+JSON.stringify(remaining));
 return post;
}

export function validatePersianLanguage(post){
 const issues=findUnexpectedScripts(post);
 if(issues.length)throw Error("Unexpected non-Persian scripts in reader-facing content: "+JSON.stringify(issues));
 return post;
}

export function extractAssistantText(response){
 const content=response?.choices?.[0]?.message?.content;
 if(typeof content==="string")return content.trim();
 if(Array.isArray(content))return content.map(part=>typeof part==="string"?part:typeof part?.text==="string"?part.text:"").join("").trim();
 return "";
}

const visualTypes=new Set(["flow","metric","grid","network","numbered"]);
function validVisual(visual){
 if(!visual||typeof visual!=="object"||Array.isArray(visual)||!visualTypes.has(visual.type))return false;
 if(visual.type==="numbered")return Array.isArray(visual.items)&&visual.items.length>=1&&visual.items.length<=6&&visual.items.every(x=>typeof x==="string"&&x.trim());
 if(!Array.isArray(visual.items)||visual.items.length<1||visual.items.length>6)return false;
 if(!visual.items.every(item=>item&&typeof item==="object"&&!Array.isArray(item)&&["title","label","detail","value"].every(key=>item[key]===undefined||typeof item[key]==="string")&&["title","label","detail","value"].some(key=>typeof item[key]==="string"&&item[key].trim())))return false;
 if(visual.type==="flow"&&visual.direction!==undefined&&!["horizontal","vertical"].includes(visual.direction))return false;
 if(visual.type==="metric"&&visual.label!==undefined&&typeof visual.label!=="string")return false;
 if(visual.type==="network"&&(typeof visual.result!=="string"||!visual.result.trim()))return false;
 return true;
}

export function isValidVisual(visual){return validVisual(visual);}

export function normalizeVisuals(post,onDrop=()=>{}){
 if(!post||!Array.isArray(post.slides))return post;
 for(const [index,slide] of post.slides.entries()){
  if(!slide||typeof slide!=="object")continue;
  if(slide.visual===undefined||slide.visual===null)continue;
  if(!validVisual(slide.visual)){
   onDrop({slide:index+1,type:typeof slide.visual?.type==="string"?slide.visual.type:"missing",reason:!visualTypes.has(slide.visual?.type)?"unsupported_type":"invalid_shape"});
   delete slide.visual;
  }
 }
 return post;
}

// Slide position defines its role: slide 1 is the cover and every later slide is content.
// This deterministic normalization prevents harmless model enum drift from killing a valid carousel.
export function normalizeSlideTypes(post,onNormalize=()=>{}){
 if(!post||!Array.isArray(post.slides))return post;
 for(const [index,slide] of post.slides.entries()){
  if(!slide||typeof slide!=="object"||Array.isArray(slide))continue;
  const expected=index===0?"cover":"content";
  if(slide.type!==expected){
   onNormalize({slide:index+1,received_type:slide.type??null,expected_type:expected});
   slide.type=expected;
  }
 }
 return post;
}

export function validateCarouselPayload(post){
 const errors=[];
 const fail=message=>errors.push(message);
 if(!post||typeof post!=="object"||Array.isArray(post))throw Error("Carousel payload must be an object.");
 if(typeof post.postId!=="string"||!post.postId.trim())fail("Missing postId");
 if(typeof post.title!=="string"||post.title.trim().length<8)fail("Invalid title");
 if(typeof post.caption!=="string"||post.caption.trim().length<30||post.caption.length>2200)fail("Invalid caption");
 if(!Array.isArray(post.slides)||post.slides.length<6||post.slides.length>12)fail("Carousel must contain 6–12 slides");
 else post.slides.forEach((slide,index)=>{
  if(!slide||typeof slide!=="object"||Array.isArray(slide)){fail("Invalid slide "+(index+1));return;}
  if(typeof slide.title!=="string"||!slide.title.trim())fail("Slide "+(index+1)+" is missing a title");
  if(typeof slide.body!=="string"||!slide.body.trim())fail("Slide "+(index+1)+" is missing a body");
  if(index===0&&slide.type!=="cover")fail("Slide 1 must be cover");
  if(index>0&&slide.type!=="content")fail("Slide "+(index+1)+" must be content");
  if(slide.eyebrow!==undefined&&typeof slide.eyebrow!=="string")fail("Slide "+(index+1)+" eyebrow must be text");
  if(slide.visual!==undefined&&!validVisual(slide.visual))fail("Slide "+(index+1)+" has an invalid visual");
 });
 const language=findUnexpectedScripts(post);
 if(language.length)fail("Unexpected foreign scripts: "+JSON.stringify(language));
 if(errors.length)throw Error("Carousel payload contract failed: "+errors.join("; "));
 return post;
}

export function validate(post){
 const errors=[];
 const fail=message=>errors.push(message);
 if(!post||typeof post!=="object"||Array.isArray(post))throw Error("Content contract failed: root must be an object.");
 if(typeof post.title!=="string"||post.title.trim().length<8)fail("Invalid title");
 if(typeof post.caption!=="string"||post.caption.trim().length<30||post.caption.length>2200)fail("Invalid caption");
 if(!Array.isArray(post.slides)||post.slides.length<6||post.slides.length>12)fail("Need 6–12 slides");
 else post.slides.forEach((slide,index)=>{
  if(!slide||typeof slide!=="object"||Array.isArray(slide)){fail("Invalid slide "+(index+1)+": expected an object");return;}
  if(typeof slide.title!=="string"||!slide.title.trim())fail("Invalid slide "+(index+1)+": missing title");
  if(typeof slide.body!=="string"||!slide.body.trim())fail("Invalid slide "+(index+1)+": missing body");
  if(index===0&&slide.type!=="cover")fail("Invalid slide 1: expected cover");
  if(index>0&&slide.type!=="content")fail("Invalid slide "+(index+1)+": expected content");
  if(slide.eyebrow!==undefined&&typeof slide.eyebrow!=="string")fail("Invalid slide "+(index+1)+": eyebrow must be text");
  if(slide.visual!==undefined&&!validVisual(slide.visual))fail(slide.visual?.type&&!visualTypes.has(slide.visual.type)?"Unsupported visual on slide "+(index+1):"Invalid visual on slide "+(index+1));
 });
 if(!categories.includes(post.category))fail("Invalid category");
 if(!goals.includes(post.goal))fail("Invalid goal");
 const research=post.research;
 if(!research||typeof research!=="object")fail("Missing research object");
 else{
  const claims=research.claims;
  const sources=research.sources;
  if(!Array.isArray(claims)||claims.length<2)fail("Insufficient research claims");
  if(!Array.isArray(sources)||sources.length<3||sources.length>6)fail("Insufficient research sources");
  const ids=new Set();
  if(Array.isArray(claims))for(const claim of claims){
   if(!claim||typeof claim.id!=="string"||!claim.id.trim())fail("Invalid research claim ID");
   else if(ids.has(claim.id))fail("Duplicate research claim ID: "+claim.id);
   else ids.add(claim.id);
   if(!claim||typeof claim.claim!=="string"||!claim.claim.trim())fail("Research claim text must be a non-empty string");
   if(claim&&claim.importance!==undefined&&typeof claim.importance!=="string")fail("Research claim importance must be a string");
   if(claim&&claim.search_terms!==undefined&&(!Array.isArray(claim.search_terms)||claim.search_terms.length>5||claim.search_terms.some(term=>typeof term!=="string"||!term.trim())))fail("Research claim search_terms must be an array of up to five non-empty strings");
  }
  const titles=new Set(),urls=new Set(),covered=new Set();
  if(Array.isArray(sources))for(const source of sources){
   if(!source||typeof source.title!=="string"||!source.title.trim()) {fail("Invalid source title");continue;}
   const titleKey=source.title.trim().toLowerCase();
   if(titles.has(titleKey))fail("Duplicate source title: "+source.title);
   titles.add(titleKey);
   let url;
   try{url=new URL(source.url);}catch{fail("Invalid source URL: "+source.title);continue;}
   if(url.protocol!=="https:"||!url.hostname||url.username||url.password)fail("Source URL must be a public HTTPS URL: "+source.title);
   const urlKey=url.href.replace(/#.*$/,"").replace(/\/$/,"").toLowerCase();
   if(urls.has(urlKey))fail("Duplicate source URL: "+source.title);
   urls.add(urlKey);
   if(!Array.isArray(source.claims_supported)||source.claims_supported.length===0)fail("Source has no claim mapping: "+source.title);
   else for(const id of source.claims_supported){
    if(!ids.has(id))fail("Invalid source mapping: "+source.title+" -> "+id);
    else covered.add(id);
   }
  }
  for(const id of ids)if(!covered.has(id))fail("Research claim has no mapped source: "+id);
  if(research.confidence!==undefined&&!["high","medium","low"].includes(research.confidence))fail("Invalid research confidence");
  if(research.research_summary!==undefined&&typeof research.research_summary!=="string")fail("Invalid research summary");
  for(const key of ["counterpoints","limitations"])if(research[key]!==undefined&&(!Array.isArray(research[key])||research[key].some(item=>typeof item!=="string")))fail("Invalid research "+key);
 }
 if(errors.length)throw Error("Content contract failed: "+errors.join("; "));
 return post;
}

export function retainVerifiedSources(post,verifiedTitles){
 const verified=verifiedTitles instanceof Set?verifiedTitles:new Set(verifiedTitles||[]);
 const before=post.research.sources||[];
 const kept=before.filter(source=>verified.has(source.title));
 const keptIds=new Set(kept.flatMap(source=>source.claims_supported||[]));
 const claims=post.research.claims||[];
 const unsupportedClaims=claims.filter(claim=>!keptIds.has(claim.id));
 post.research.sources=kept;
 // Never silently erase a research claim while leaving its statement in slide copy.
 // The caller must fail closed and regenerate/review the entire carousel.
 return {verifiedSources:kept.length,excludedSources:before.filter(source=>!verified.has(source.title)).map(source=>source.title),remainingClaims:claims.length-unsupportedClaims.length,unsupportedClaims};
}
