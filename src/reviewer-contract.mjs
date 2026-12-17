import {enforcePrimaryReviewerDecision,PRIMARY_REVIEWER_MODEL_ID} from "./inference-policy.mjs";

const SEVERITIES=new Set(["critical","major","minor"]);
const VERDICTS=new Set(["supported","not_supported"]);
const REPAIRABILITY=new Set(["local_text","evidence_dependent","global_argument","not_repairable"]);
const REPAIR_TARGET=/^slides\\[(\\d+)\\]\\.(title|body|eyebrow)$/;

export function validateReviewerResponse(review,{claimIds=[],slideCount=8,sources=[]}={}){
 if(!review||typeof review!=="object"||Array.isArray(review))throw Error("Reviewer contract: response must be an object.");
 if(!Array.isArray(claimIds)||claimIds.length===0||claimIds.some(id=>typeof id!=="string"||!id.trim())||new Set(claimIds).size!==claimIds.length)throw Error("Reviewer contract: invalid claim ID context.");
 if(!Number.isInteger(slideCount)||slideCount<1||slideCount>12)throw Error("Reviewer contract: invalid slide count context.");
 if(!Array.isArray(sources)||sources.length<1)throw Error("Reviewer contract: verified source context is required.");
 if(!["PASS","REJECT"].includes(review.decision))throw Error("Reviewer contract: decision must be PASS or REJECT.");
 if(typeof review.summary!=="string"||review.summary.trim().length<12||review.summary.length>2000)throw Error("Reviewer contract: summary must contain 12–2000 characters.");
 if(!Array.isArray(review.claim_assessments)||review.claim_assessments.length!==claimIds.length)throw Error("Reviewer contract: every research claim must have exactly one assessment.");
 if(!Array.isArray(review.issues)||review.issues.length>20)throw Error("Reviewer contract: issues must be an array with at most 20 entries.");
 const knownClaims=new Set(claimIds);
 const sourceByTitle=new Map(sources.filter(source=>source&&typeof source.title==="string").map(source=>[source.title,source]));
 const seenClaims=new Set();
 const assessments=review.claim_assessments.map((assessment,index)=>{
  if(!assessment||typeof assessment!=="object"||Array.isArray(assessment))throw Error("Reviewer contract: assessment "+(index+1)+" must be an object.");
  const id=assessment.claim_id;
  if(typeof id!=="string"||!knownClaims.has(id)||seenClaims.has(id))throw Error("Reviewer contract: assessment "+(index+1)+" has an unknown or duplicate claim ID.");
  seenClaims.add(id);
  if(!VERDICTS.has(assessment.verdict))throw Error("Reviewer contract: assessment "+(index+1)+" has an invalid verdict.");
  if(typeof assessment.rationale!=="string"||assessment.rationale.trim().length<12||assessment.rationale.length>600)throw Error("Reviewer contract: assessment "+(index+1)+" rationale must contain 12–600 characters.");
  if(!Array.isArray(assessment.source_titles)||assessment.source_titles.length===0)throw Error("Reviewer contract: each claim assessment must cite at least one mapped source title.");
  const sourceTitles=[...new Set(assessment.source_titles)];
  for(const title of sourceTitles){
   const source=sourceByTitle.get(title);
   if(!source||!Array.isArray(source.claims_supported)||!source.claims_supported.includes(id))throw Error("Reviewer contract: assessment "+(index+1)+" cites an unknown or unmapped source.");
  }
  if(!Array.isArray(assessment.slide_numbers))throw Error("Reviewer contract: assessment "+(index+1)+" must include slide_numbers.");
  for(const number of assessment.slide_numbers){
   if(!Number.isInteger(number)||number<1||number>slideCount)throw Error("Reviewer contract: assessment "+(index+1)+" references an invalid slide number.");
  }
  return {claim_id:id,verdict:assessment.verdict,rationale:assessment.rationale.trim(),source_titles:sourceTitles,slide_numbers:[...new Set(assessment.slide_numbers)]};
 });
 if(seenClaims.size!==knownClaims.size)throw Error("Reviewer contract: one or more research claims were not assessed.");
 const issues=review.issues.map((issue,index)=>{
  if(!issue||typeof issue!=="object"||Array.isArray(issue))throw Error("Reviewer contract: issue "+(index+1)+" must be an object.");
  if(!SEVERITIES.has(issue.severity))throw Error("Reviewer contract: issue "+(index+1)+" has an invalid severity.");
  if(typeof issue.description!=="string"||issue.description.trim().length<8||issue.description.length>1000)throw Error("Reviewer contract: issue "+(index+1)+" description must contain 8–1000 characters.");
  if(!Array.isArray(issue.claim_ids)||!Array.isArray(issue.slide_numbers))throw Error("Reviewer contract: issue "+(index+1)+" must include claim_ids and slide_numbers arrays.");
  if(!REPAIRABILITY.has(issue.repairability))throw Error("Reviewer contract: issue "+(index+1)+" has an invalid repairability classification.");
  if(!Array.isArray(issue.target_fields))throw Error("Reviewer contract: issue "+(index+1)+" must include target_fields.");
  if(issue.claim_ids.length===0&&issue.slide_numbers.length===0)throw Error("Reviewer contract: issue "+(index+1)+" must identify an affected claim or slide.");
  for(const id of issue.claim_ids)if(typeof id!=="string"||!knownClaims.has(id))throw Error("Reviewer contract: issue "+(index+1)+" references an unknown claim ID.");
  const slideNumbers=[...new Set(issue.slide_numbers)];
  for(const number of slideNumbers)if(!Number.isInteger(number)||number<1||number>slideCount)throw Error("Reviewer contract: issue "+(index+1)+" references an invalid slide number.");
  const targetFields=[...new Set(issue.target_fields)];
  if(targetFields.length!==issue.target_fields.length)throw Error("Reviewer contract: issue "+(index+1)+" contains duplicate target fields.");
  if(issue.repairability==="local_text"){
   if(issue.severity==="critical")throw Error("Reviewer contract: critical issues cannot be locally repairable.");
   if(slideNumbers.length===0||targetFields.length===0)throw Error("Reviewer contract: local_text issues require slide numbers and exact target fields.");
   for(const path of targetFields){
    if(typeof path!=="string")throw Error("Reviewer contract: repair target must be a string path.");
    const match=path.match(REPAIR_TARGET);
    if(!match||!slideNumbers.includes(Number(match[1])+1))throw Error("Reviewer contract: repair target must map to a declared slide and approved text field.");
   }
  }else if(targetFields.length!==0){
   throw Error("Reviewer contract: non-local issues must not authorize text patch targets.");
  }
  return {severity:issue.severity,description:issue.description.trim(),claim_ids:[...new Set(issue.claim_ids)],slide_numbers:slideNumbers,repairability:issue.repairability,target_fields:targetFields};
 });
 return {decision:review.decision,claim_assessments:assessments,issues,summary:review.summary.trim()};
}

export function evaluateReviewerDecision(modelId,review,context={}){
 const validated=validateReviewerResponse(review,context);
 const authorized=enforcePrimaryReviewerDecision(modelId,validated);
 const unsupported=authorized.claim_assessments.filter(item=>item.verdict==="not_supported");
 const issues=[...authorized.issues];
 for(const item of unsupported){
  if(!issues.some(issue=>issue.claim_ids.includes(item.claim_id)&&["critical","major"].includes(issue.severity))){
   issues.push({severity:"major",description:"Claim "+item.claim_id+" was not supported by its mapped verified evidence: "+item.rationale,claim_ids:[item.claim_id],slide_numbers:item.slide_numbers,repairability:"evidence_dependent",target_fields:[]});
  }
 }
 const blocking=issues.some(issue=>issue.severity==="critical"||issue.severity==="major")||unsupported.length>0;
 if(authorized.decision==="PASS"&&blocking){
  return {...authorized,decision:"REJECT",issues,summary:"Decision normalized to REJECT because at least one claim was unsupported or a critical/major issue was reported."};
 }
 return {...authorized,issues,decision:authorized.decision};
}

export function isReviewerApproval(review){
 return review?.decision==="PASS"&&Array.isArray(review.claim_assessments)&&review.claim_assessments.length>0&&review.claim_assessments.every(item=>item.verdict==="supported")&&!review.issues.some(issue=>issue.severity==="critical"||issue.severity==="major");
}

export const REVIEWER_CONTRACT_VERSION="2.3.0";
