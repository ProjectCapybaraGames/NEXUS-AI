// Small, CPU-only neural next-token model. A trainable embedding + softmax head,
// initialized and trained locally from Nexus's own Talking corpus.
export function trainNeural(tokens, options = {}) {
  const limit = Math.min(256, Number(options.vocabLimit) || 128);
  const counts = new Map();
  for (const token of tokens) if (token) counts.set(token, (counts.get(token) || 0) + 1);
  const vocab = [...counts].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([token]) => token);
  if (vocab.length < 8) throw new Error("Not enough text to initialize the neural model.");
  const ids = new Map(vocab.map((word, index) => [word, index]));
  const d = 16, n = vocab.length;
  let seed = 173;
  const rand = () => { seed = (seed * 48271) % 2147483647; return (seed / 2147483647 - .5) * .08; };
  const embeddings = Array.from({length:n},()=>Array.from({length:d},rand));
  const weights = Array.from({length:n},()=>Array.from({length:d},rand));
  const bias = new Array(n).fill(0);
  const pairs=[];
  for(let i=0;i<tokens.length-1;i++){const a=ids.get(tokens[i]),b=ids.get(tokens[i+1]);if(a!==undefined&&b!==undefined)pairs.push([a,b]);}
  const epochs=Number(options.epochs)||1, lr=.035;
  for(let epoch=0;epoch<epochs;epoch++){
    for(let p=0;p<pairs.length;p++){
      const [x,y]=pairs[(p+epoch*7919)%pairs.length], h=embeddings[x];
      const logits=weights.map((row,j)=>row.reduce((s,w,k)=>s+w*h[k],bias[j]));
      const max=Math.max(...logits), exps=logits.map(v=>Math.exp(v-max)), total=exps.reduce((a,b)=>a+b,0);
      for(let j=0;j<n;j++){
        const error=exps[j]/total-(j===y?1:0);
        bias[j]-=lr*error;
        for(let k=0;k<d;k++){const old=weights[j][k];weights[j][k]-=lr*error*h[k];if(j===y)h[k]-=lr*old;}
      }
    }
  }
  return {architecture:"single-token embedding + softmax",vocab,embeddings,weights,bias,trainedPairs:pairs.length,epochs,createdAt:new Date().toISOString()};
}

export function predictNext(model, context, options={}) {
  if(!model || !model.vocab?.length) return null;
  const ids=new Map(model.vocab.map((word,i)=>[word,i]));
  const x=ids.get(context.at(-1)); if(x===undefined)return null;
  const h=model.embeddings[x], logits=model.weights.map((row,j)=>row.reduce((s,w,k)=>s+w*h[k],model.bias[j]));
  const temperature=Math.max(.1,Math.min(2,Number(options.temperature)||.8));
  const max=Math.max(...logits), probs=logits.map(v=>Math.exp((v-max)/temperature));
  const sorted=probs.map((p,i)=>[i,p]).sort((a,b)=>b[1]-a[1]).slice(0,Math.max(1,Number(options.topK)||20));
  const total=sorted.reduce((s,x)=>s+x[1],0);let r=Math.random()*total;
  for(const [i,p] of sorted){r-=p;if(r<=0)return model.vocab[i];}
  return model.vocab[sorted.at(-1)[0]];
}
