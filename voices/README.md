# Reading voice files

Browsers download these from this folder on GitHub the first time someone listens with one of the app's own voices.
They are left out of the web host's copy (`.dockerignore`). `static/voices/worker.js` checks each file's fingerprint, so
never change a file in place: add a new folder (`v2`) and update `VERSION` and `FILES` there. The repository has to stay
public for the voices to work; without them the app reads with the device's own voice.

| File (gzip) | What it is | Source and licence |
|---|---|---|
| `voices.onnx.gz` | Piper voice `en_GB-vctk-medium`, 109 speakers, 8-bit | [Piper](https://github.com/rhasspy/piper) voice, 8-bit copy from [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models). Recordings: [VCTK Corpus](https://datashare.ed.ac.uk/handle/10283/3443), University of Edinburgh, CC BY 4.0. Its model card says it was fine-tuned from Piper's `lessac` voice |
| `human-*.onnx.gz`, `human-styles.bin.gz`, `human-letters.bin.gz` | Supertonic 2, ten voices, 8-bit | [Supertonic](https://github.com/supertone-inc/supertonic) by Supertone Inc., 8-bit copy from [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx/releases/tag/tts-models), compressed here and otherwise unchanged. Copyright (c) 2025 Supertone Inc. The model is under the [OpenRAIL-M licence](https://huggingface.co/Supertone/supertonic-2/blob/main/LICENSE), whose use restrictions (Attachment A) apply to anyone who uses or passes on these files: among others, say that the speech is machine made, and don't use it to impersonate or harm anyone |
| `runtime.wasm.gz` | ONNX Runtime Web 1.31.1 | [onnxruntime](https://github.com/microsoft/onnxruntime), MIT (`static/voices/ort.min.mjs` is part of it) |
| `phonemizer.js.gz` | phonemizer 1.2.1, words to speech sounds | [phonemizer.js](https://github.com/xenova/phonemizer.js), Apache 2.0; contains [eSpeak NG](https://github.com/espeak-ng/espeak-ng), GPL 3.0 |

The voices are named for how they sound. They do not imitate a known person.

## Openings (`v1/start/`)

The first 25 seconds or so of every KJV chapter, and the verses Home can show, already read by Storyteller, so that Listen
starts at once while the voice itself downloads. Each `.clip` is one line of JSON, `[[phrase, bytes], ...]`, followed by those
phrases as mp3s. They were made with the same model, voice number and pace as `static/voices/worker.js` uses. The reader
compares the words first, so an opening that no longer matches is skipped, never read wrongly.

## Recordings of real people (`v1/times/`)

The sound itself is not kept here: it streams from its publisher. `souer.json` holds the second at which each verse of each
chapter begins in Bob Souer's reading of the Berean Standard Bible (https://openbible.com/audio/souer/, dedicated to the public
domain under CC0 1.0, https://bereanbible.com/audio/). The times were worked out by lining the recording up with a computer
voice reading the same text. Barry Hays's reading (https://openbible.com/audio/hays/, also CC0) is the other choice.

`armenta.json` is for Michael Armenta's reading of the KJV for LibriVox (public domain,
https://archive.org/details/bible_kjv_complete_2001_librivox). Its 127 files hold several chapters each, so an entry is
`[file, end, title, verse 1, ...]`. Ten chapters are missing or incomplete in the recording and have no entry (Exodus 22, Leviticus 4,
1 Samuel 25, 2 Samuel 19, 2 Chronicles 4 and 8, Nehemiah 7, Job 14, Ezekiel 40 and 42): the app's own voice reads those.
