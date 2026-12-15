export const categories=["کسب‌وکار و مدیریت","اقتصاد و ثروت","روان‌شناسی و رفتار","فلسفه و تفکر نقادانه","جامعه و قدرت","علم و فناوری"];
export const goals=["آموزش","تحلیل","اصلاح باور","چارچوب کاربردی","مطالعه موردی"];
export function parseJson(s){s=String(s).trim();const m=s.match(/```(?:json)?\s*([\s\S]*?)```/i);s=m?m[1]:s;return JSON.parse(s.slice(s.indexOf("{"),s.lastIndexOf("}")+1));}
export function validFreeModel(id,set){return typeof id==="string"&&set instanceof Set&&set.has(id);}
export function findUnexpectedScripts(post) {
 const fields=[];
 const add=(path,value)=>{if(typeof value!=="string")return;const matches=[...value.matchAll(/[\\u0590-\\u05FF\\u0900-\\u097F\\u0400-\\u052F\\u0370-\\u03FF\\u4E00-\\u9FFF]/gu)];if(matches.length)fields.push({path,count:matches.length,samples:[...new Set(matches.slice(0,5).map(x=>x[0]))]});};
 add("title",post?.title);add("caption",post?.caption);
 for(const [i,slide] of (post?.slides||[]).entries()){
  add("slides["+i+"].title",slide?.title);add("slides["+i+"].body",slide?.body);add("slides["+i+"].eyebrow",slide?.eyebrow);
  for(const [j,item] of (slide?.visual?.items||[]).entries())if(item&&typeof item==="object")for(const key of ["title","label","detail","value"])add("slides["+i+"].visual.items["+j+"]."+key,item[key]);else add("slides["+i+"].visual.items["+j+"]",item);
  add("slides["+i+"].visual.result",slide?.visual?.result);
 }
 return fields;
}
export function validatePersianLanguage(post) {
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
export function normalizeVisuals(p, onDrop=()=>{}) {
 if(!p||!Array.isArray(p.slides)) return p;
 const supported=new Set(["flow","metric","grid","network","numbered"]);
 for(const [index,slide] of p.slides.entries()){
  const v=slide?.visual;
  if(v===undefined||v===null) continue;
  const validItems=Array.isArray(v.items)&&v.items.length>=1&&v.items.length<=6;
  const itemObjects=validItems&&v.items.every(x=>x&&typeof x==="object"&&!Array.isArray(x));
  const validShape=(v.type==="numbered"&&validItems&&v.items.every(x=>typeof x==="string"&&x.trim()))||
   (["flow","metric","grid"].includes(v.type)&&validItems&&itemObjects)||
   (v.type==="network"&&validItems&&itemObjects&&typeof v.result==="string"&&v.result.trim());
  if(!supported.has(v.type)||!validShape){
   onDrop({slide:index+1,type:typeof v.type==="string"?v.type:"missing",reason:!supported.has(v.type)?"unsupported_type":"invalid_shape"});
   delete slide.visual;
  }
 }
 return p;
}
export function validate(p){
 if(!p||typeof p.title!=="string"||p.title.trim().length<8)throw Error("Invalid title");
 if(typeof p.caption!=="string"||p.caption.length<30||p.caption.length>2200)throw Error("Invalid caption");
 if(!Array.isArray(p.slides)||p.slides.length<6||p.slides.length>8||p.slides[0]?.type!=="cover")throw Error("Need 6–8 slides and a cover");
 const types=["flow","metric","grid","network","numbered"];
 p.slides.forEach((s,i)=>{if(!s.title|| (i>0&&s.type!=="content"))throw Error("Invalid slide "+(i+1));if(s.visual&&!types.includes(s.visual.type))throw Error("Unsupported visual");});
 if(!p.research||!Array.isArray(p.research.claims)||p.research.claims.length<2||!Array.isArray(p.research.sources)||p.research.sources.length<3||p.research.sources.length>6)throw Error("Insufficient research");
 const ids=new Set(p.research.claims.map(x=>x.id));
 p.research.sources.forEach(s=>{if(!s.title||!/^https:\/\//.test(s.url)||!Array.isArray(s.claims_supported)||!s.claims_supported.length||s.claims_supported.some(x=>!ids.has(x)))throw Error("Invalid source mapping");});
 if(!categories.includes(p.category)||!goals.includes(p.goal))throw Error("Invalid category/goal");
 return p;
}

export function retainVerifiedSources(post, verifiedTitles) {
 const verified=verifiedTitles instanceof Set?verifiedTitles:new Set(verifiedTitles||[]);
 const before=post.research.sources||[];
 const kept=before.filter(source=>verified.has(source.title));
 const keptIds=new Set(kept.flatMap(source=>source.claims_supported||[]));
 post.research.sources=kept;
 post.research.claims=(post.research.claims||[]).filter(claim=>keptIds.has(claim.id));
 return {verifiedSources:kept.length,excludedSources:before.filter(source=>!verified.has(source.title)).map(source=>source.title),remainingClaims:post.research.claims.length};
}
