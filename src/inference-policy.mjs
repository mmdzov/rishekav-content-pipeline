export function nextInferenceTokenBudget(current,details={}){
 const budget=Math.max(1,Number(current)||1);
 const message=String(details.errorMessage||"");
 if(details.status===400&&/(?:max[_ -]?tokens|context length|token limit|maximum.{0,24}tokens)/i.test(message)){
  return Math.max(3000,Math.floor(budget*.75));
 }
 if(details.kind==="empty"&&(details.finishReason==="length"||(Number.isFinite(Number(details.reasoningTokens))&&Number(details.reasoningTokens)>=budget*.9))){
  return Math.min(16000,Math.max(budget*2,12000));
 }
 return budget;
}

export function unsupportedInferenceParameter({status,message,jsonMode,reasoning}={}){
 if(status!==400)return null;
 const text=String(message||"");
 if(reasoning&&/reasoning/i.test(text)&&/(unsupported|not supported|unknown|invalid|unrecognized)/i.test(text))return "disable_reasoning";
 if(jsonMode&&/(response_format|json_object|structured output)/i.test(text)&&/(unsupported|not supported|unknown|invalid|unrecognized)/i.test(text))return "disable_json_mode";
 return null;
}
