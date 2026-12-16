import test from "node:test";
import assert from "node:assert/strict";
import {resolveAcademicAbstract,discoverAcademicEvidence,shouldTryAcademicFallback,titleMatch,isLikelyInterstitialPage} from "../src/source-evidence.mjs";

const title="Motivated closing of the mind: Seizing and freezing";
const abstractText="Researchers often seek certainty when making judgments under uncertainty. This study examines psychological mechanisms behind that process in detail across several experimental conditions. The findings indicate that people may rapidly commit to an initial interpretation and subsequently resist information that challenges it. The authors discuss implications for decision making, motivated reasoning, information processing, and individual differences across social and cognitive contexts. These results should be interpreted within the limits of the study design and its sampled populations.";
function invertedIndex(text){const out={};text.split(/\s+/).forEach((word,index)=>(out[word]??=[]).push(index));return out;}
function response(body,status=200,headers={}){return new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json",...headers}});}

test("rejects unrelated Crossref title matches",async()=>{
 const original=globalThis.fetch;
 globalThis.fetch=async()=>response({message:{items:[{DOI:"10.1234/example",title:["Completely unrelated paper"]}]}});
 try{assert.equal(await resolveAcademicAbstract({title,claims_supported:["C1"]}),null);}
 finally{globalThis.fetch=original;}
});

test("accepts a close Crossref title match and a DOI-matched OpenAlex abstract",async()=>{
 const original=globalThis.fetch;let calls=0;
 globalThis.fetch=async(url)=>{
  calls++;
  if(String(url).includes("api.crossref.org"))return response({message:{items:[{DOI:"10.1234/example",title:[title]}]}});
  const parsed=new URL(String(url));
  assert.equal(parsed.searchParams.get("filter"),"doi:https://doi.org/10.1234/example");
  return response({results:[{doi:"https://doi.org/10.1234/example",title,abstract_inverted_index:invertedIndex(abstractText)}]});
 };
 try{
  const result=await resolveAcademicAbstract({title,claims_supported:["C1"]});
  assert.equal(calls,2);
  assert.equal(result.evidence_type,"academic_abstract");
  assert.equal(result.evidence_origin,"Crossref DOI + exact-title-checked OpenAlex abstract");
  assert.equal(result.url,"https://doi.org/10.1234/example");
  assert.ok(result.excerpt.includes("Academic abstract only"));
  assert.ok(result.excerpt.length>250);
 }finally{globalThis.fetch=original;}
});

test("falls back to OpenAlex title search when Crossref is rate limited",async()=>{
 const original=globalThis.fetch;let calls=0;
 globalThis.fetch=async(url)=>{
  calls++;
  if(String(url).includes("api.crossref.org"))return response({message:"rate limited"},429,{"retry-after":"0"});
  const parsed=new URL(String(url));
  assert.equal(parsed.hostname,"api.openalex.org");
  assert.equal(parsed.searchParams.get("search"),title);
  return response({results:[{doi:"https://doi.org/10.1234/example",title,abstract_inverted_index:invertedIndex(abstractText)}]});
 };
 try{
  const result=await resolveAcademicAbstract({title,claims_supported:["C1"]});
  assert.equal(calls,4);
  assert.equal(result.evidence_origin,"OpenAlex title search with strict title/DOI validation");
 }finally{globalThis.fetch=original;}
});

test("rejects an OpenAlex record whose DOI differs from the Crossref DOI",async()=>{
 const original=globalThis.fetch;let calls=0;
 globalThis.fetch=async(url)=>{
  calls++;
  if(String(url).includes("api.crossref.org"))return response({message:{items:[{DOI:"10.1234/example",title:[title]}]}});
  if(new URL(String(url)).searchParams.has("search"))return response({results:[]});
  return response({results:[{doi:"https://doi.org/10.9999/different",title,abstract_inverted_index:invertedIndex(abstractText)}]});
 };
 try{assert.equal(await resolveAcademicAbstract({title,claims_supported:["C1"]}),null);assert.equal(calls,3);}
 finally{globalThis.fetch=original;}
});

test("detects HTTP 200 JavaScript challenge and publisher interstitial pages",()=>{
 const jstor="<!doctype html><title>Client Challenge</title><p>JavaScript is disabled in your browser. A required part of this site couldn't load.</p>";
 assert.equal(isLikelyInterstitialPage(jstor),true);
 assert.equal(shouldTryAcademicFallback(new Error("Publisher returned an access/interstitial page")),true);
 assert.equal(isLikelyInterstitialPage("<html><body><article><h1>Research findings</h1><p>Substantive article text.</p></article></body></html>"),false);
});

test("does not mistake ordinary academic article text for an interstitial",()=>{
 const html="<html><head><title>Research</title></head><body><article><p>This study examines organizational learning and innovation in established firms.</p></article></body></html>";
 assert.equal(isLikelyInterstitialPage(html),false);
});

test("uses academic fallback for blocked, thin, and unsupported publisher responses",()=>{
 assert.equal(shouldTryAcademicFallback(Object.assign(new Error("HTTP 403"),{status:403})),true);
 assert.equal(shouldTryAcademicFallback(Object.assign(new Error("HTTP 404"),{status:404})),true);
 assert.equal(shouldTryAcademicFallback(Object.assign(new Error("HTTP 406"),{status:406})),true);
 assert.equal(shouldTryAcademicFallback(new Error("Unsafe or non-HTTPS source redirect")),true);
 assert.equal(shouldTryAcademicFallback(new Error("Too little source text")),true);
 assert.equal(shouldTryAcademicFallback(new Error("Unsupported source type application/pdf")),true);
});

test("does not divert transient server errors into academic fallback",()=>{
 assert.equal(shouldTryAcademicFallback(Object.assign(new Error("HTTP 429"),{status:429})),false);
 assert.equal(shouldTryAcademicFallback(Object.assign(new Error("HTTP 503"),{status:503})),false);
 assert.equal(shouldTryAcademicFallback(new Error("Network socket disconnected")),false);
});

test("rejects broad title similarity when the publication identity differs",()=>{
 const a=titleMatch("Global Entrepreneurship Monitor 2022 Report","Entrepreneurship Monitor: Global Entrepreneurship Monitor 2022/2023");
 assert.equal(a.accepted,false);
 assert.equal(a.reason,"year_mismatch");
 const b=titleMatch("The impact of business incubators on startup survival","Startup performance and entrepreneurial ecosystems");
 assert.equal(b.accepted,false);
});

test("accepts exact publication titles despite punctuation differences",()=>{
 const result=titleMatch("Motivated closing of the mind: Seizing and freezing","Motivated closing of the mind — Seizing and freezing");
 assert.equal(result.accepted,true);
 assert.equal(result.score,1);
});

test("uses OpenAlex title search when Crossref has no sufficiently close title",async()=>{
 const original=globalThis.fetch;let calls=0;
 globalThis.fetch=async(url)=>{
  calls++;
  if(String(url).includes("api.crossref.org"))return response({message:{items:[{DOI:"10.1234/wrong",title:["An unrelated entrepreneurship report"]}]}});
  const parsed=new URL(String(url));
  if(parsed.searchParams.has("search")){
   return response({results:[{doi:"https://doi.org/10.1234/example",title,abstract_inverted_index:invertedIndex(abstractText)}]});
  }
  throw Error("Unexpected DOI lookup");
 };
 try{
  const result=await resolveAcademicAbstract({title,claims_supported:["C1"]});
  assert.equal(calls,2);
  assert.equal(result.evidence_origin,"OpenAlex title search with strict title/DOI validation");
 }finally{globalThis.fetch=original;}
});


test("discovers DOI-backed academic abstracts from English claim search terms",async()=>{
 const original=globalThis.fetch;const calls=[];
 globalThis.fetch=async(url)=>{
  const parsed=new URL(String(url));calls.push(parsed);
  assert.equal(parsed.hostname,"api.openalex.org");
  assert.equal(parsed.searchParams.get("select"),"id,doi,title,abstract_inverted_index");
  const query=parsed.searchParams.get("search");
  const expertise=query.includes("expertise");
  const title=expertise?"Expertise and learning in complex tasks":"Organizational adaptation and strategic capabilities";
  const body=expertise
   ?"expertise learning complex tasks performance training evidence research findings mechanisms and individual differences across varied conditions with limitations. ".repeat(4)
   :"organizational adaptation strategic capabilities routines management firms evidence and changing environments with limitations. ".repeat(4);
  return response({results:[{doi:"https://doi.org/10.1234/"+(expertise?"expertise":"strategy"),title,abstract_inverted_index:invertedIndex(body)}]});
 };
 try{
  const result=await discoverAcademicEvidence([
   {id:"C1",claim:"یادگیری",search_terms:["expertise learning complex tasks"]},
   {id:"C2",claim:"سازمان",search_terms:["organizational adaptation strategic capabilities"]}
  ]);
  assert.equal(calls.length,2);
  assert.equal(result.length,2);
  assert.ok(result.every(item=>item.evidence_type==="academic_abstract"&&item.url.startsWith("https://doi.org/")));
  assert.deepEqual(result.map(item=>item.claims_supported[0]),["C1","C2"]);
 }finally{globalThis.fetch=original;}
});

test("does not invent evidence when OpenAlex results lack DOI or substantive abstracts",async()=>{
 const original=globalThis.fetch;
 globalThis.fetch=async()=>response({results:[
  {title:"Relevant title",abstract_inverted_index:invertedIndex(abstractText)},
  {doi:"https://doi.org/10.1234/thin",title:"Relevant title",abstract_inverted_index:invertedIndex("too short")}
 ]});
 try{assert.deepEqual(await discoverAcademicEvidence([{id:"C1",search_terms:["motivated reasoning"]}]),[]);}
 finally{globalThis.fetch=original;}
});
