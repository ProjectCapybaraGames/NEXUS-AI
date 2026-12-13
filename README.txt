NEXUS AI — LOCAL LANGUAGE MODEL

Nexus uses an original decoder-only Transformer written in plain JavaScript with typed arrays. It does not use an external ML library or another company's pretrained model. Talking, Scripting, and File each load their own Transformer checkpoint. Existing transition tables and bridge data remain on disk for inspection and Words quizzes, but they do not generate or bias Talking, Scripting, or File responses.

WHAT TO EXPECT

The included model is far smaller and less capable than ChatGPT or Gemini. A 2.75 GB file limit does not provide training data or compute. Responses and code can be awkward, incomplete, or off-topic and need review. Reviewed online text can add to the local training corpus; it does not provide human-like reasoning.

Nexus does not load, call, or wrap another company's AI model. Its Talking, Scripting, and File responses use autoregressive next-token generation from the local Transformer. If a mode has no compatible checkpoint, the server reports that instead of falling back to word links. Web search uses DuckDuckGo to find webpages; result cards link to original sources and are not a verified answer.

START

1. Install Node.js 20 or newer.
2. Keep the app files and training-data folder together.
3. Double-click Start-Nexus.bat, or run npm start in this folder.
4. Open the address printed in the terminal. If port 3000 is busy, Nexus tries the next ports through 3020.

CHAT, FEEDBACK, AND COMMANDS

Nexus uses recent chat context when generating replies. Each reply has thumbs-up and thumbs-down buttons. Feedback Train in the developer trainer lets you see a reply, write the corrected answer, and save that pair as a reviewed example. Similar prompts can retrieve those examples as guidance. They do not change Transformer weights unless you separately prepare and train approved text. A typing animation appears while Nexus generates.

Before replying, Nexus tokenizes the message, identifies likely intent and action, extracts topic phrases, retrieves relevant local passages when needed, generates candidates with its local model, and scores them for relevance. A Talking-only cleanup pass reduces repeated words, punctuation errors, and broken chains such as “and if or.” This remains a lightweight local pipeline, not human-level understanding, and retains existing learned data.

Settings can store an optional memory note in this browser. Turn on “Use saved memory” for Nexus to include it with later prompts. When enabled, it is sent only to the local Nexus server running on this computer; it is not synced online.

The sidebar keeps New chat, recent chats, and chat search together. Press Ctrl+K (Cmd+K on Mac) to focus the chat search. File naming and file creation are grouped under File tools in the composer so the message box stays compact.

Settings also includes a Developer console, which opens with `/Dev`. It shows the latest request's token count, intent, action, topics, retrieved passage count, and relevance score. Talking, Scripting, and File show the active Transformer path with no word-link edges. The Words view remains a separate vocabulary quiz/history feature. The 2D and 3D weight views render saved Transformer query-projection weights; they are model parameters, not live attention maps.

Choose Nexus 1.0 or Nexus Minis from the header. Nexus Minis generates ten answer candidates from the same local checkpoint with varied decoding settings, then selects one using a heuristic relevance and sentence-shape score. These are candidate runs, not ten separately trained models. While Minis work, three tiny characters bounce in the chat bubble; removing the loading message stops the animation. Use `/Image:` for procedural SVG geometry, `/Song:` for an instrumental WAV, or `/Chess` for the local chess game. Image and song generation are procedural, not trained diffusion or music models.

Ask Nexus to search the web, look up recent information, or find current news to show search-result cards. Nexus can also create a downloadable plain-text file such as Markdown, HTML, CSS, JavaScript, Lua, Python, JSON, CSV, XML, YAML, TOML, INI, or LOG. Attach a text-based code or document file and ask Nexus to edit it; Nexus downloads a separate edited copy so the original stays untouched. File output comes from the local model and may be incomplete or incorrect. It does not create genuine PDF, Word, Excel, or PowerPoint files.

REVIEWED LEARNING AND MATH

1. Enter a valid local developer training command in chat to reveal the training panel, for example /Train/Talking/Code66552.
2. Choose a source: Website trainer asks for a public HTTPS URL; Websites from file trainer reads training-data/websites.txt; Auto website searches online; Feedback Train saves your corrected answers; Learn From File reads a local text/code file up to 1 MB.
3. Website and file sources are checked, deduplicated, and staged with a source URL or filename. Review the preview, then approve or discard it. Approval queues the source, but does not train weights by itself.
4. Select Train approved data to run the local Transformer on the approved material. New data is presented directly to that run, instead of silently training on the beginning of the bundled corpus.

Each webpage must be readable HTML or plain text and is limited to 25 MB. Each category can keep up to 25 MB of approved web/file text in its matching *-online.txt file. Local/private addresses and non-HTTPS pages are rejected. Every attempted URL is recorded in website-usage.json and is not selected again. Basic length, repetition, and duplicate checks filter material before it appears in the review queue. These checks are not a fact checker, so read the preview and only train on material you have permission to use. See training-data/data-sources.txt for researched corpus starting points and license notes; those larger datasets are not downloaded automatically.

NEXUS already includes a deterministic math solver for arithmetic and simple linear equations. It answers supported numeric expressions before text generation, so answers do not depend on a language-model guess. It is not a general symbolic algebra system.

The token amount shown is a requested budget. Transformer training now removes tokens that do not map to its active vocabulary before making batches. It reports kept text tokens separately from unmapped tokens discarded; role/control tags are excluded from the user-facing usable-token total. Old legacy counters are not carried forward because they mixed in unmapped token counts. Repeating a small corpus does not create new knowledge. Nexus keeps its model file under the 2.75 GB ceiling.

The included words_alpha.txt dictionary supports spelling suggestions and generated-word filtering. It provides vocabulary, not facts.

TESTING AND FILES

Test controls appear after a valid Test command. The test report shows time, output tokens, and a rough pattern score, not correctness. Chat attachments are limited to 1 MB each; Image and Sound reference files can be up to 25 MB each. Attached text is included in the prompt; generated files download separately and do not replace originals. Nexus may not edit files accurately.

Sign-in chat history stays in this browser's local storage; it is not synced. The Google sign-in button uses the configured OAuth web client. Add http://127.0.0.1:3000 and http://localhost:3000 as authorized JavaScript origins. If Nexus starts on another port, add that exact local address too.

Transformer and Neural Bridge learning

The active pure-JavaScript architecture has 8 causal self-attention layers, 4 heads, 128-dimensional embeddings, a 512-unit feed-forward block, a 2,500-token position table, and a vocabulary ceiling of 5,120. Token and output embeddings are separate. Parameter count depends on the trained vocabulary size; the three initial mode checkpoints currently contain about 2.0–2.33 million trainable parameters each. Older TensorFlow.js checkpoints remain on disk but are not loaded.

Training uses random batches of shifted next-token examples, stable softmax cross-entropy, explicit backpropagation, global gradient clipping, and AdamW with decoupled decay on linear weight matrices. It splits each corpus 90/10, uses 0.1 training-only dropout, validates every 100 steps, and saves a checkpoint when validation loss improves. The learning rate warms up linearly for 5% of steps, then cosine-decays to 10% of the maximum. In PowerShell, set `$env:NEXUS_DEBUG_OVERFIT="1"` then run `npm run train` to train one fixed batch for 100 steps without replacing a real model checkpoint; the report includes initial/final loss. The console reports measured loss, perplexity, accuracy, tokens processed, and throughput. Training runs on CPU with no external ML library.

Use `/Train/Words/Code66552` to prepare a Words batch. The size setting selects a target from 500 to 1,500 words; the local corpus may provide fewer eligible words. Each word receives at least three distinct example sentences, with extra examples for a small list of known multi-meaning words. Source sentence IDs are stored in `training-data/neural-bridges.json`, so examples already used in training or a test are not selected again. Training prepares examples but leaves bridge weights unchanged. Use `/Test/Words/Code66552` to start a supervised bridge check. NEXUS guesses the missing word; if wrong, it stays on that same question and tries another choice. Only correct guesses update verified links. These quiz links stay separate from the Transformer checkpoints and do not steer generated replies.

Word-corpus preparation can use worker threads. Pure-JavaScript Transformer training currently runs on one CPU thread. The bundled corpora are small and do not constitute large-scale pretraining.

The model reset removes saved Transformer checkpoints, the derived transition model, downloaded web text, and the old mixed Talking/Scripting/File conversation corpus. It clears learned Neural Bridge and image/sound reference links. It keeps the bundled Talking, Scripting, and File starter corpora, dictionary, website history, account data, and chat history. NEXUS rebuilds its initial local state from those starter corpora on the next launch.

Words bridge quizzes and prompt clarification mappings remain separate utility features. They do not choose generated Talking, Scripting, or File tokens, and those modes no longer build or consult transition graphs.

Use `/Train/Image/Code66552` or `/Train/Sound/Code66552`, then Train and choose reference files. Nexus stores up to 2,000 references per type, each at most 25 MB, with word-to-reference links in `training-data/modality-bridges.json`; the combined storage cap is 2.75 GB. Matching labels can influence procedural image/song output. This indexes captions and files; it does not train image pixels or audio waveforms, and Image/Sound do not have verified generation tests yet. `/Song: description` makes a short instrumental WAV with a local synthesis recipe.

Install dependencies with `npm install`; train from the bundled corpus with `npm run train`. Set `NEXUS_DOMAIN=talking`, `scripting`, or `files`; set `NEXUS_EPOCHS`, `NEXUS_SAMPLES`, and `NEXUS_TRAIN_SEQUENCE_LENGTH` to control a run; set `NEXUS_RESUME=1` to continue from the matching pure-JavaScript checkpoint. `NEXUS_TALKING_FOCUS=1` trains Talking from the bundled conversation corpus without its large mixed web file. Pure checkpoints use `transformer-<domain>-pure.json`; older checkpoints are left untouched. The original scripting examples are preserved as `training-data/scripting-expanded-original.txt`.
