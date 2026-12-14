import test from "node:test";
import assert from "node:assert/strict";
import {resolveAcademicAbstract} from "../src/source-evidence.mjs";
test("rejects unrelated Crossref title matches",async()=>{
 const original=globalThis.fetch;
 globalThis.fetch=async()=>new Response(JSON.stringify({message:{items:[{DOI:"10.1234/example",title:["Completely unrelated paper"]}]}}),{status:200});
 try{assert.equal(await resolveAcademicAbstract({title:"Motivated closing of the mind",claims_supported:["C1"]}),null);}
 finally{globalThis.fetch=original;}
});
test("uses a close Crossref match and reconstructs OpenAlex abstract",async()=>{
 const original=globalThis.fetch;let calls=0;
 globalThis.fetch=async(url)=>{
  calls++;
  if(String(url).includes("api.crossref.org"))return new Response(JSON.stringify({message:{items:[{DOI:"10.1234/example",title:["Motivated closing of the mind: Seizing and freezing"]}]}}),{status:200});
  return new Response(JSON.stringify({abstract_inverted_index:{People:[0],often:[1],seek:[2],certainty:[3],when:[4],making:[5],judgments:[6],under:[7],uncertainty:[8],and:[9],this:[10],study:[11],examines:[12],the:[13],psychological:[14],mechanisms:[15],behind:[16],that:[17],process:[18],in:[19],detail:[20],across:[21],several:[22],experimental:[23],conditions:[24],with:[25],important:[26],implications:[27],for:[28],decision:[29],making:[30],researchers:[31],have:[32],also:[33],reported:[34],related:[35],findings:[36],in:[37],multiple:[38],contexts:[39],which:[40],suggests:[41],that:[42],the:[43],effect:[44],may:[45],depend:[46],on:[47],situational:[48],factors:[49],and:[50],individual:[51],differences:[52]}}),{status:200});
 };
 try{
  const result=await resolveAcademicAbstract({title:"Motivated closing of the mind: Seizing and freezing",claims_supported:["C1"]});
  assert.equal(calls,2);assert.equal(result.evidence_type,"academic_abstract");assert.match(result.url,/doi.org/);assert.ok(result.excerpt.length>250);
 }finally{globalThis.fetch=original;}
});
