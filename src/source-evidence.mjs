const headers={"User-Agent":"RishekavResearchBot/1.0 (academic source verification)"};

const INTERSTITIAL_PATTERNS=[
 /client challenge/i,
 /javascript is disabled in your browser/i,
 /a required part of this site couldn.t load/i,
 /enable javascript to proceed/i,
 /please enable javascript and cookies/i,
 /verify you are human/i,
 /checking your browser/i,
 /just a moment\.\.\./i,
 /captcha/i,
 /access denied/i,
 /automated access is not allowed/i,
 /unusual traffic/i,
 /robot check/i
];

export function isLikelyInterstitialPage(html){
 const sample=String(html||"").slice(0,300000);
 return INTERSTITIAL_PATTERNS.some(pattern=>pattern.test(sample));
}

export function shouldTryAcademicFallback(error){
 const message=String(error?.message||"");
 return [403,404,406].includes(error?.status)||message==="Too little source text"||message.startsWith("Unsupported source type")||message.startsWith("Unsafe or non-HTTPS source redirect")||message==="Publisher returned an access/interstitial page";
}

const stopWords=new Set(["the","and","for","with","from","that","this","into","its","are","was","were","has","have","had","how","why","when","what","who","their","your","our","not","report","index","study","research"]);
function tokens(value){
 return new Set(String(value||"").toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu," ").split(/\s+/).filter(x=>x.length>2&&!stopWords.has(x)));
}
function numericTokens(value){
 return [...String(value||"").matchAll(/\b\d{4}\b/g)].map(x=>x[0]).sort();
}
export function titleMatch(sourceTitle,candidateTitle){
 const source=tokens(sourceTitle),candidate=tokens(candidateTitle);
 if(!source.size||!candidate.size)return {accepted:false,score:0,recall:0,precision:0,reason:"empty_title"};
 const sourceYears=numericTokens(sourceTitle),candidateYears=numericTokens(candidateTitle);
 if(sourceYears.join(",")!==candidateYears.join(","))return {accepted:false,score:0,recall:0,precision:0,reason:"year_mismatch"};
 let overlap=0;
 for(const token of source)if(candidate.has(token))overlap++;
 const recall=overlap/source.size,precision=overlap/candidate.size;
 const score=(2*recall*precision)/(recall+precision||1);
 return {accepted:recall>=0.95&&precision>=0.65&&score>=0.80,score,recall,precision,reason:"strict_token_overlap"};
}
function reconstruct(index){
 if(!index||typeof index!=="object")return "";
 const words=[];
 for(const [word,positions] of Object.entries(index)){
  if(!Array.isArray(positions))continue;
  for(const p of positions)if(Number.isInteger(p)&&p>=0&&p<20000)words[p]=word;
 }
 return words.filter(Boolean).join(" ");
}
const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
function retryDelay(response,attempt){
 const header=response?.headers?.get("retry-after");
 const value=header===null||header===""?NaN:Number(header);
 if(Number.isFinite(value)&&value>=0)return Math.min(30000,value*1000);
 return Math.min(8000,1000*(2**attempt));
}
async function json(url,label="Academic metadata"){
 let last;
 for(let attempt=0;attempt<3;attempt++){
  let response;
  try{response=await fetch(url,{headers,signal:AbortSignal.timeout(15000)});}
  catch(error){
   last=error;
   if(attempt===2)throw error;
   await wait(Math.min(8000,1000*(2**attempt)));
   continue;
  }
  if(response.ok)return response.json();
  const error=Error(label+" HTTP "+response.status);
  error.status=response.status;
  error.retryAfter=response.headers.get("retry-after");
  last=error;
  if(![408,429,500,502,503,504].includes(response.status)||attempt===2)throw error;
  await wait(retryDelay(response,attempt));
 }
 throw last||Error(label+" request failed");
}
function normalizeDoi(value){
 let doi=String(value||"").trim().toLowerCase();
 for(const prefix of ["https://doi.org/","http://doi.org/"])if(doi.startsWith(prefix)){doi=doi.slice(prefix.length);break;}
 if(doi.endsWith("/"))doi=doi.slice(0,-1);
 return doi;
}
function validDoi(value){
 const doi=normalizeDoi(value);
 return doi.startsWith("10.")&&doi.includes("/")&&!doi.includes(" ")?doi:null;
}
async function resolveByDoi(sourceTitle,doi,claims){
 const lookup=new URL("https://api.openalex.org/works");
 lookup.searchParams.set("filter","doi:https://doi.org/"+doi);
 lookup.searchParams.set("per-page","1");
 const response=await json(lookup.toString(),"OpenAlex DOI lookup");
 const work=response.results?.[0];
 if(!work||normalizeDoi(work.doi)!==doi)return null;
 const match=titleMatch(sourceTitle,work.title||"");
 if(!match.accepted)return null;
 const abstract=reconstruct(work.abstract_inverted_index);
 if(abstract.length<250)return null;
 return {
  title:sourceTitle,url:"https://doi.org/"+doi,status:200,evidence_type:"academic_abstract",
  evidence_origin:"Crossref DOI + exact-title-checked OpenAlex abstract",
  excerpt:"[Academic abstract only; full text was not accessible. Matched publication title: "+work.title+"; title match score: "+match.score.toFixed(2)+"; DOI: "+doi+"] "+abstract.slice(0,1800),
  claims_supported:claims
 };
}
async function searchOpenAlex(source){
 const url=new URL("https://api.openalex.org/works");
 url.searchParams.set("search",source.title);
 url.searchParams.set("per-page","10");
 url.searchParams.set("select","id,doi,title,abstract_inverted_index");
 const response=await json(url.toString(),"OpenAlex title search");
 const works=(response.results||[])
  .map(work=>({work,match:titleMatch(source.title,work.title||"")}))
  .filter(x=>x.match.accepted&&validDoi(x.work.doi))
  .sort((a,b)=>b.match.score-a.match.score);
 for(const candidate of works){
  const doi=validDoi(candidate.work.doi);
  const abstract=reconstruct(candidate.work.abstract_inverted_index);
  if(abstract.length<250)continue;
  return {
   title:source.title,url:"https://doi.org/"+doi,status:200,evidence_type:"academic_abstract",
   evidence_origin:"OpenAlex title search with strict title/DOI validation",
   excerpt:"[Academic abstract only; full text was not accessible. Matched publication title: "+candidate.work.title+"; title match score: "+candidate.match.score.toFixed(2)+"; DOI: "+doi+"] "+abstract.slice(0,1800),
   claims_supported:source.claims_supported
  };
 }
 return null;
}

export async function discoverAcademicEvidence(claims){
 const discovered=new Map();
 for(const claim of (Array.isArray(claims)?claims:[]).slice(0,8)){
  const terms=Array.isArray(claim.search_terms)?claim.search_terms.filter(x=>typeof x==="string"&&x.trim()).slice(0,5):[];
  const query=terms.join(" ")||String(claim.claim||"");
  if(!query.trim()||!claim.id)continue;
  const url=new URL("https://api.openalex.org/works");
  url.searchParams.set("search",query);
  url.searchParams.set("per-page","10");
  url.searchParams.set("select","id,doi,title,abstract_inverted_index");
  const response=await json(url.toString(),"OpenAlex claim discovery");
  const queryTokens=tokens(query);
  const candidates=(response.results||[]).map(work=>{
   const doi=validDoi(work.doi);
   const abstract=reconstruct(work.abstract_inverted_index);
   const evidenceTokens=tokens(String(work.title||"")+" "+abstract);
   let overlap=0;
   for(const token of queryTokens)if(evidenceTokens.has(token))overlap++;
   return {work,doi,abstract,overlap,recall:overlap/(queryTokens.size||1)};
  }).filter(item=>item.doi&&item.abstract.length>=250&&item.overlap>=Math.max(2,Math.ceil(queryTokens.size*.18)))
   .sort((a,b)=>b.recall-a.recall);
  let accepted=0;
  for(const candidate of candidates){
   const key=candidate.doi;
   const existing=discovered.get(key);
   if(existing){if(!existing.claims_supported.includes(claim.id))existing.claims_supported.push(claim.id);continue;}
   discovered.set(key,{
    title:candidate.work.title,
    url:"https://doi.org/"+candidate.doi,
    status:200,
    evidence_type:"academic_abstract",
    evidence_origin:"OpenAlex claim-keyword discovery; DOI and abstract present; claim-term overlap "+candidate.overlap+"/"+queryTokens.size,
    excerpt:"[Academic abstract only; discovered by claim-keyword search. Matched publication title: "+candidate.work.title+"; DOI: "+candidate.doi+"] "+candidate.abstract.slice(0,1800),
    claims_supported:[claim.id]
   });
   accepted++;
   if(accepted>=2||discovered.size>=8)break;
  }
  if(discovered.size>=8)break;
 }
 return [...discovered.values()];
}

export async function resolveAcademicAbstract(source){
 if(!source||typeof source.title!=="string"||!source.title.trim())return null;
 let crossrefError=null;
 try{
  const query=new URLSearchParams({"query.title":source.title,rows:"10",select:"DOI,title,type"});
  const crossref=await json("https://api.crossref.org/works?"+query,"Crossref title search");
  const candidates=(crossref.message?.items||[])
   .map(item=>({item,match:titleMatch(source.title,(item.title||[]).join(" "))}))
   .filter(x=>x.match.accepted&&validDoi(x.item.DOI))
   .sort((a,b)=>b.match.score-a.match.score);
  for(const candidate of candidates){
   try{
    const result=await resolveByDoi(source.title,validDoi(candidate.item.DOI),source.claims_supported);
    if(result)return result;
   }catch(error){
    // A DOI lookup failure must not prevent trying another exact-title candidate or OpenAlex search.
    crossrefError=error;
   }
  }
 }catch(error){
  // Crossref outages/rate limits are isolated; OpenAlex remains an independent discovery route.
  crossrefError=error;
 }
 try{
  const result=await searchOpenAlex(source);
  if(result)return result;
 }catch(error){
  if(crossrefError){
   const combined=Error("Crossref and OpenAlex academic lookup failed ("+String(crossrefError.message||crossrefError).slice(0,100)+"; "+String(error.message||error).slice(0,100)+")");
   combined.status=error.status||crossrefError.status;
   throw combined;
  }
  throw error;
 }
 if(crossrefError&&[408,429,500,502,503,504].includes(crossrefError.status)){
  // No verified record was found after transient provider failures. Do not invent evidence.
  return null;
 }
 return null;
}
