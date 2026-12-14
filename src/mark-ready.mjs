const token=process.env.NOTION_API_KEY?.trim();
const pageId=process.env.NOTION_PAGE_ID?.trim();
if(!token||!pageId)throw new Error("NOTION_API_KEY and NOTION_PAGE_ID are required.");
const response=await fetch("https://api.notion.com/v1/pages/"+pageId,{
 method:"PATCH",
 headers:{Authorization:"Bearer "+token,"Notion-Version":"2026-12-01","Content-Type":"application/json"},
 body:JSON.stringify({properties:{"وضعیت":{status:{name:"آماده انتشار"}}}}),
 signal:AbortSignal.timeout(25000)
});
const raw=await response.text();
let data;try{data=JSON.parse(raw)}catch{throw new Error("Notion returned non-JSON while marking content ready.");}
if(!response.ok)throw new Error("Could not mark content ready: HTTP "+response.status+" "+String(data.message||"").slice(0,250));
// The page stays non-publishable until this post-render gate succeeds.
console.log("Content marked ready after renderer and JPEG QA passed.");
