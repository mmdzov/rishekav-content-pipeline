const headers={"User-Agent":"RishekavResearchBot/1.0 (academic source verification)"};
function tokens(value){return new Set(String(value||"").toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]+/gu," ").split(/\s+/).filter(x=>x.length>2));}
function similarity(a,b){const x=tokens(a),y=tokens(b);if(!x.size||!y.size)return 0;let n=0;for(const t of x)if(y.has(t))n++;return n/(x.size+y.size-n);}
function reconstruct(index){if(!index||typeof index!=="object")return "";const words=[];for(const [word,positions] of Object.entries(index))for(const p of positions||[])words[p]=word;return words.filter(Boolean).join(" ");}
async function json(url){const r=await fetch(url,{headers,signal:AbortSignal.timeout(12000)});if(!r.ok)throw Error("Academic metadata HTTP "+r.status);return r.json();}
export async function resolveAcademicAbstract(source){
 const query=new URLSearchParams({"query.title":source.title,rows:"5",select:"DOI,title,URL,abstract,type"});
 const crossref=await json("https://api.crossref.org/works?"+query);
 const items=crossref.message?.items||[];
 const best=items.map(item=>({item,score:similarity(source.title,(item.title||[]).join(" "))})).sort((a,b)=>b.score-a.score)[0];
 if(!best||best.score<0.62||!best.item.DOI)return null;
 const doi=best.item.DOI;
 const work=await json("https://api.openalex.org/works/https://doi.org/"+encodeURIComponent(doi));
 const abstract=reconstruct(work.abstract_inverted_index);
 if(abstract.length<250)return null;
 const canonical="https://doi.org/"+doi;
 return {title:source.title,url:canonical,status:200,excerpt:"[Verified academic abstract; full text was not accessible. Matched title: "+(best.item.title||[]).join(" ")+"; DOI: "+doi+"] "+abstract.slice(0,1800),claims_supported:source.claims_supported,evidence_type:"academic_abstract"};
}
