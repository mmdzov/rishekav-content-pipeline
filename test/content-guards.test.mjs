import test from "node:test";
import assert from "node:assert/strict";
import { validate, parseJson, validFreeModel } from "../src/content-guards.mjs";
const post={title:"عنوان آزمایشی معتبر",caption:"این یک کپشن آموزشی آزمایشی با دعوت به تعامل است.",category:"فلسفه و تفکر نقادانه",goal:"تحلیل",slides:[{type:"cover",title:"کاور"},...Array.from({length:5},(_,i)=>({type:"content",title:"اسلاید "+i}))],research:{claims:[{id:"C1"},{id:"C2"}],sources:[{title:"A",url:"https://a.example",claims_supported:["C1"]},{title:"B",url:"https://b.example",claims_supported:["C2"]},{title:"C",url:"https://c.example",claims_supported:["C1"]}]}};
test("validates carousel",()=>assert.equal(validate(post).slides.length,6));
test("blocks unverified model",()=>assert.equal(validFreeModel("paid-model",new Set(["x:free"])),false));
test("rejects unsupported visual",()=>{const p=structuredClone(post);p.slides[1].visual={type:"chart"};assert.throws(()=>validate(p),/Unsupported visual/);});
test("parses fenced JSON",()=>assert.deepEqual(parseJson('\u0060\u0060\u0060json\n{"ok":true}\n\u0060\u0060\u0060'),{ok:true}));
