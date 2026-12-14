import { writeFile } from "node:fs/promises";
import { collectNotes, findExactMediaRows, getField, getFieldKey, isPlanPlaceholder, normalizePermalink } from "./windsor-response.mjs";
import { ageHours, checkpointAgeValid, classify, freshResponse, mapMetrics, snapshotTitle } from "./snapshot-metrics.mjs";

const e = process.env;
const apiKey=e.WINDSOR_API_KEY?.trim(), notionToken=e.NOTION_API_KEY?.trim(), account=e.WINDSOR_INSTAGRAM_ACCOUNT?.trim();
const mediaId=e.WINDSOR_MEDIA_ID?.trim(), permalink=e.WINDSOR_EXPECTED_PERMALINK?.trim(), contentId=e.CONTENT_ID?.trim();
const label=e.SNAPSHOT_LABEL?.trim(), publishedDate=e.PUBLISHED_DATE?.trim(), from=e.WINDSOR_DATE_FROM?.trim(), to=e.WINDSOR_DATE_TO?.trim();
const write=e.WRITE_TO_NOTION==="true", dataSourceId="4365db9b-2d46-81a2-b776-000bad10c36b", notionVersion="2026-12-01";
for (const [k,v] of Object.entries({WINDSOR_API_KEY:apiKey,WINDSOR_INSTAGRAM_ACCOUNT:account,WINDSOR_MEDIA_ID:mediaId,WINDSOR_EXPECTED_PERMALINK:permalink,CONTENT_ID:contentId,SNAPSHOT_LABEL:label,PUBLISHED_DATE:publishedDate,WINDSOR_DATE_FROM:from,WINDSOR_DATE_TO:to})) if(!v) throw new Error(k+" is missing.");
if(write&&!notionToken) throw new Error("NOTION_API_KEY is required for Notion writes.");
for(const d of [publishedDate,from,to]) if(!/^\d{4}-\d{2}-\d{2}$/.test(d)) throw new Error("Dates must use YYYY-MM-DD.");
if(!/^https:\/\/www\.instagram\.com\/(p|reel|tv)\//.test(permalink)) throw new Error("Invalid Instagram permalink.");

const fields=["date","timestamp","media_id","media_caption","media_permalink","media_type","media_views","media_reach","carousel_album_reach","media_saved","carousel_album_saved","media_shares","media_engagement","carousel_album_engagement","media_like_count","media_total_like_count","media_comments_count","media_total_comments_count","media_profile_visits","media_follows"];
const qs=new URLSearchParams({api_key:apiKey,fields:fields.join(","),select_accounts:account,filter:JSON.stringify([["media_id","eq",mediaId]]),date_from:from,date_to:to,include_metadata:"true",refresh_since:"3d",refresh_interval:"1h"});
async function request(url,init={}) {
  const r=await fetch(url,{...init,signal:AbortSignal.timeout(60000)}); const raw=await r.text(); let data;
  try{data=JSON.parse(raw)}catch{throw new Error("API returned non-JSON (HTTP "+r.status+").")}
  if(!r.ok||data.error||(data.code&&Number(data.code)>=400)) throw new Error("API request failed (HTTP "+r.status+", "+(data.code||"unknown")+"): "+String(data.message||data.error||"no message").replaceAll(apiKey,"[REDACTED]").slice(0,300));
  return data;
}
let refreshUnavailable=false;\nlet payload;\ntry { payload=await request("https://connectors.windsor.ai/instagram?"+qs.toString(),{headers:{"User-Agent":"RishekavMetricsSnapshot/1.0"}}); }\ncatch(error) {\n  if (!/HTTP 403|plan_not_allowed|refresh_interval/i.test(error.message)) throw error;\n  refreshUnavailable=true;\n  qs.delete("refresh_since"); qs.delete("refresh_interval");\n  payload=await request("https://connectors.windsor.ai/instagram?"+qs.toString(),{headers:{"User-Agent":"RishekavMetricsSnapshot/1.0"}});\n}
const rows=Array.isArray(payload.data)?payload.data:Array.isArray(payload)?payload:[];
const idRows=rows.filter(r=>String(getField(r,"media_id")??"")===String(mediaId));
const matches=findExactMediaRows(rows,mediaId,permalink);
const notes=collectNotes(payload,rows), meta=payload.metadata??payload.meta??null, cache=payload.cache_age??meta?.cache_age??null;
const fresh=!refreshUnavailable && freshResponse(cache,meta,notes), placeholder=rows.some(isPlanPlaceholder), row=matches.length===1?matches[0]:null;
const captured=new Date(), publishedTimestamp=row?getField(row,"timestamp"):null, published=publishedTimestamp??(row?getField(row,"date"):null)??publishedDate;
const metrics=row&&fresh&&!placeholder?mapMetrics(row):null;
const age=ageHours(publishedTimestamp,captured);
const checkpointValid=checkpointAgeValid(label,age);
const status=classify({matches:matches.length,placeholder,fresh,metrics:metrics??{}});
const title=snapshotTitle(contentId,label,publishedDate);
const publishedForNotion=typeof published==="number"?new Date(published<1e12?published*1000:published).toISOString():typeof published==="string"&&Number.isFinite(Date.parse(published))?published:publishedDate;
const reason=placeholder?"Plan/quota placeholder returned; metrics rejected.":matches.length===0&&idRows.length?"Media ID matched but permalink did not.":matches.length===0?"No exact media ID and permalink match.":matches.length>1?"Multiple exact matches; ambiguous.":!fresh?"Exact media matched but cache freshness was not proven.":!checkpointValid?"Media age is outside the expected window for the selected checkpoint.":status==="Partial"?"Fresh exact media matched; some metric fields are unavailable.":"Fresh exact media and all metrics validated.";
const report={checked_at:captured.toISOString(),snapshot_title:title,content_id:contentId,account_id:account,media_id:mediaId,expected_permalink:normalizePermalink(permalink),returned_rows:rows.length,media_id_matches:idRows.length,exact_identity_matches:matches.length,media_id_key:row?getFieldKey(row,"media_id"):idRows[0]?getFieldKey(idRows[0],"media_id"):null,returned_permalink:row?normalizePermalink(getField(row,"media_permalink")):idRows[0]?normalizePermalink(getField(idRows[0],"media_permalink")):null,media_type:row?getField(row,"media_type")??null:null,cache_age:cache,freshness_proven:fresh,checkpoint_age_valid:checkpointValid,status,published_at:published,age_hours:age,metrics:fresh&&row&&!placeholder?metrics:null,notes:[...notes,...(refreshUnavailable?["Plan does not allow hourly API refresh; fallback data is not accepted as fresh."]:[]),reason].map(n=>String(n).replaceAll(apiKey,"[REDACTED]").slice(0,400)),notion_write_requested:write,notion_write_completed:false};

await writeFile("windsor-snapshot-report.json",JSON.stringify(report,null,2));

if(write){
  if(!fresh||matches.length!==1||placeholder||!metrics||!checkpointValid||!["Valid","Partial"].includes(status)) throw new Error("Refusing Notion write: exact identity, fresh data and valid metric structure are mandatory.");
  const props={
    "Snapshot":{title:[{text:{content:title}}]},"Content ID":{rich_text:[{text:{content:contentId}}]},
    "Platform":{select:{name:"Instagram"}},"Media ID":{rich_text:[{text:{content:mediaId}}]},
    "Permalink":{url:permalink},"Format":{select:{name:String(getField(row,"media_type")).toUpperCase()==="CAROUSEL_ALBUM"?"Carousel":"Other"}},
    "Published At":{date:{start:publishedForNotion}},
    "Captured At":{date:{start:captured.toISOString()}},"Data Status":{select:{name:status}},
    "Data Source":{select:{name:"Windsor.ai"}},"Notes":{rich_text:[{text:{content:reason}}]}
  };
  if(age!==null) props["Age Hours"]={number:age};
  for(const [k,v] of Object.entries(metrics)) if(v!==null) props[k]={number:v};
  const query=await request("https://api.notion.com/v1/data_sources/"+dataSourceId+"/query",{method:"POST",headers:{Authorization:"Bearer "+notionToken,"Notion-Version":notionVersion,"Content-Type":"application/json"},body:JSON.stringify({filter:{property:"Snapshot",title:{equals:title}},page_size:10})});
  if((query.results??[]).length>1) throw new Error("Multiple Notion rows share this snapshot title; refusing ambiguous update.");
  let page;
  if(query.results?.length===1) page=await request("https://api.notion.com/v1/pages/"+query.results[0].id,{method:"PATCH",headers:{Authorization:"Bearer "+notionToken,"Notion-Version":notionVersion,"Content-Type":"application/json"},body:JSON.stringify({properties:props})});
  else page=await request("https://api.notion.com/v1/pages",{method:"POST",headers:{Authorization:"Bearer "+notionToken,"Notion-Version":notionVersion,"Content-Type":"application/json"},body:JSON.stringify({parent:{type:"data_source_id",data_source_id:dataSourceId},properties:props})});
  report.notion_write_completed=true; report.notion_page_url=page.url; report.notion_action=query.results?.length===1?"updated":"created";
}
await writeFile("windsor-snapshot-report.json",JSON.stringify(report,null,2));
console.log(JSON.stringify(report,null,2));
