import {enforcePrimaryReviewerDecision,PRIMARY_REVIEWER_MODEL_ID} from "./inference-policy.mjs";

const SEVERITIES=new Set(["critical","major","minor"]);

export function validateReviewerResponse(review,{claimIds=[],slideCount=8}={}){
 if(!review||typeof review!=="object"||Array.isArray(review))throw Error("Reviewer contract: response must be an object.");
 if(!["PASS","REJECT"].includes(review.decision))throw Error("Reviewer contract: decision must be PASS or REJECT.");
 if(typeof review.summary!=="string"||review.summary.trim().length<12||review.summary.length>2000)throw Error("Reviewer contract: summary must contain 12–2000 characters.");
 if(!Array.isArray(review.issues)||review.issues.length>20)throw Error("Reviewer contract: issues must be an array with at most 20 entries.");
 const knownClaims=new Set(claimIds);
 const issues=review.issues.map((issue,index)=>{
  if(!issue||typeof issue!=="object"||Array.isArray(issue))throw Error("Reviewer contract: issue "+(index+1)+" must be an object.");
  if(!SEVERITIES.has(issue.severity))throw Error("Reviewer contract: issue "+(index+1)+" has an invalid severity.");
  if(typeof issue.description!=="string"||issue.description.trim().length<8||issue.description.length>1000)throw Error("Reviewer contract: issue "+(index+1)+" description must contain 8–1000 characters.");
  if(!Array.isArray(issue.claim_ids)||!Array.isArray(issue.slide_numbers))throw Error("Reviewer contract: issue "+(index+1)+" must include claim_ids and slide_numbers arrays.");
  if(issue.claim_ids.length===0&&issue.slide_numbers.length===0)throw Error("Reviewer contract: issue "+(index+1)+" must identify an affected claim or slide.");
  for(const id of issue.claim_ids){
   if(typeof id!=="string"||!knownClaims.has(id))throw Error("Reviewer contract: issue "+(index+1)+" references an unknown claim ID.");
  }
  for(const number of issue.slide_numbers){
   if(!Number.isInteger(number)||number<1||number>slideCount)throw Error("Reviewer contract: issue "+(index+1)+" references an invalid slide number.");
  }
  return {severity:issue.severity,description:issue.description.trim(),claim_ids:[...new Set(issue.claim_ids)],slide_numbers:[...new Set(issue.slide_numbers)]};
 });
 return {decision:review.decision,issues,summary:review.summary.trim()};
}

export function evaluateReviewerDecision(modelId,review,context={}){
 const validated=validateReviewerResponse(review,context);
 const authorized=enforcePrimaryReviewerDecision(modelId,validated);
 const blocking=authorized.issues.some(issue=>issue.severity==="critical"||issue.severity==="major");
 if(authorized.decision==="PASS"&&blocking){
  return {
   ...authorized,
   decision:"REJECT",
   summary:"Decision normalized to REJECT because the reviewer reported at least one critical or major issue."
  };
 }
 return {...authorized,decision:authorized.decision};
}

export function isReviewerApproval(review){
 return review?.decision==="PASS"&&!review.issues.some(issue=>issue.severity==="critical"||issue.severity==="major");
}

export const REVIEWER_CONTRACT_VERSION="2.0.0";
