const headers={"User-Agent":"RishekavResearchBot/1.0 (academic source verification)"};
export function shouldTryAcademicFallback(error){
 const message=String(error?.message||"");
 return [403,404].includes(error?.status)||message==="Too little source text"||message.startsWith("Unsupported source type");
}
const stopWords=new Set(["the","and","for","with","from","that","this","into","its","are","was","were","has","have","had","how","why","when","what","who","their","your","our","not"]);
function tokens(value){return new Set(String(value||"").toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu," ").split(/\s+/).filter(x=>x.length>2&&!stopWords.has(x)));}
function similarity(a,b){const x=tokens(a),y=tokens(b);if(!x.size||!y.size)return 0;let n=0;for(const t of x)if(y.has(t))n++;return n/(x.size+y.size-n);}
function reconstruct(index){if(!index||typeof index!=="object")return "";const words=[];for(const [word,positions] of Object.entries(index)){if(!Array.isArray(positions))continue;for(const p of positions)if(Number.isInteger(p)&&p>=0&&p<20000)words[p]=word;}return words.filter(Boolean).join(" ");}
async function json(url){const r=await fetch(url,{headers,signal:AbortSignal.timeout(15000)});if(!r.ok){const e=Error("Academic metadata HTTP "+r.status);e.status=r.status;throw e;}return r.json();}
function normalizeDoi(value){
 let doi=String(value||"").trim().toLowerCase();
 for(const prefix of ["https://doi.org/","http://doi.org/"])if(doi.startsWith(prefix)){doi=doi.slice(prefix.length);break;}
 if(doi.endsWith("/"))doi=doi.slice(0,-1);
 return doi;
}
export async function resolveAcademicAbstract(source){
 if(!source||typeof source.title!=="string"||!source.title.trim())return null;
 const query=new URLSearchParams({"query.title":source.title,rows:"5",select:"DOI,title,type"});
 const crossref=await json("https://api.crossref.org/works?"+query);
 const items=crossref.message?.items||[];
 const best=items.map(item=>({item,score:similarity(source.title,(item.title||[]).join(" "))})).sort((a,b)=>b.score-a.score)[0];
 if(!best||best.score<0.62||!best.item.DOI)return null;
 const doi=normalizeDoi(best.item.DOI);
 if(!doi.startsWith("10.")||!doi.includes("/")||doi.includes(" "))return null;
 const lookup=new URL("https://api.openalex.org/works");
 lookup.searchParams.set("filter","doi:https://doi.org/"+doi);
 lookup.searchParams.set("per-page","1");
 const response=await json(lookup.toString());
 const work=response.results?.[0];
 if(!work||normalizeDoi(work.doi)!==doi)return null;
 const abstract=reconstruct(work.abstract_inverted_index);
 if(abstract.length<250)return null;
 const canonical="https://doi.org/"+doi;
 return {
  title:source.title,url:canonical,status:200,evidence_type:"academic_abstract",
  evidence_origin:"Crossref title/DOI match + OpenAlex indexed abstract",
  excerpt:"[Academic abstract only; full text was not accessible. Crossref title match: "+(best.item.title||[]).join(" ")+"; DOI: "+doi+"] "+abstract.slice(0,1800),
  claims_supported:source.claims_supported
 };
}
