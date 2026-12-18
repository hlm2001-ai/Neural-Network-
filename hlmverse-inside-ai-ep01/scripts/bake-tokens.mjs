// Bakes REAL tokenizer output (cl100k_base BPE, via js-tiktoken) into src/data/tokens.json
// so the video shows genuine token boundaries and IDs, not invented ones.
import {getEncoding} from 'js-tiktoken';
import fs from 'node:fs';
const enc = getEncoding('cl100k_base');
const tok = (s) => enc.encode(s).map((id) => ({id, text: enc.decode([id])}));
const out = {
  encoding: 'cl100k_base',
  prompt: tok('The cat sat on the'),
  continuation: tok(' mat.'),
  samples: Object.fromEntries(
    ['unbelievably', 'Tokenization', 'transformers', 'HLMVERSE', 'mat', ' floor', ' chair', ' roof', ' mat'].map((w) => [w, tok(w)]),
  ),
};
fs.mkdirSync('src/data', {recursive: true});
fs.writeFileSync('src/data/tokens.json', JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 1));
