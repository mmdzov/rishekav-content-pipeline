const headers={"User-Agent":"RishekavResearchBot/1.0 (academic source verification)"};

export function shouldTryAcademicFallback(error){
 const message=String(error?.message||"");
 return [403,404,406].includes(error?.status)||message==="Too little source text"||message.startsWith("Unsupported source type")||message.startsWith("Unsafe or non-HTTPS source redirect");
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
async function json(url){
 const r=await fetch(url,{headers,signal:AbortSignal.timeout(15000)});
 if(!r.ok){const e=Error("Academic metadata HTTP "+r.status);e.status=r.status;throw e;}
 return r.json();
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
 const response=await json(lookup.toString());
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
export async function resolveAcademicAbstract(source){
 if(!source||typeof source.title!=="string"||!source.title.trim())return null;
 const query=new URLSearchParams({"query.title":source.title,rows:"10",select:"DOI,title,type"});
 const crossref=await json("https://api.crossref.org/works?"+query);
 const candidates=(crossref.message?.items||[])
  .map(item=>({item,match:titleMatch(source.title,(item.title||[]).join(" "))}))
  .filter(x=>x.match.accepted&&validDoi(x.item.DOI))
  .sort((a,b)=>b.match.score-a.match.score);
 for(const candidate of candidates){
  const result=await resolveByDoi(source.title,validDoi(candidate.item.DOI),source.claims_supported);
  if(result)return result;
 }
 // Crossref title search can miss records. OpenAlex search is a second discovery route,
 // but its candidate title must pass the same strict identity test before its abstract is used.
 const openAlexUrl=new URL("https://api.openalex.org/works");
 openAlexUrl.searchParams.set("search",source.title);
 openAlexUrl.searchParams.set("per-page","10");
 openAlexUrl.searchParams.set("select","id,doi,title,abstract_inverted_index");
 const openAlex=await json(openAlexUrl.toString());
 const works=(openAlex.results||[])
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
