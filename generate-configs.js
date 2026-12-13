import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { estimateParameters, layerBreakdown, CONFIG } from "./transformer.js";

const dir=join(fileURLToPath(new URL(".",import.meta.url)),"model-configs");await mkdir(dir,{recursive:true});
const configFor=(dModel,layers)=>({architecture:"NexusDecoderTransformer-v4-5m-context2500",layers,dModel,heads:8,feedForward:dModel*4,contextLength:2500,vocabLimit:5120,tiedEmbeddings:true,batchSize:1});
await writeFile(join(dir,"nexus-default.json"),JSON.stringify({...CONFIG,parameters:estimateParameters(CONFIG),layersBreakdown:layerBreakdown(CONFIG)},null,2));
const presetFor=target=>{let best=null;for(let d=64;d<=256;d+=8)for(let layers=1;layers<=24;layers++){const c=configFor(d,layers),p=estimateParameters(c);if(p>=target&&(!best||p<best.parameters))best={...c,parameters:p,layersBreakdown:layerBreakdown(c)};}return best;};
for(let target=750000;target<=4500000;target+=750000){const best=presetFor(target);if(best)await writeFile(join(dir,"preset-"+String(target).padStart(7,"0")+".json"),JSON.stringify({...best,presetTargetParameters:target},null,2));}
const fiveMillion=presetFor(5000000);if(fiveMillion)await writeFile(join(dir,"preset-5000000.json"),JSON.stringify({...fiveMillion,presetTargetParameters:5000000},null,2));
console.log("Generated default and 750k-parameter-step presets.");
