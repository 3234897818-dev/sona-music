# Sona Music · English to Simplified Chinese

## Model license and attribution

This optional component includes modified copies of [Helsinki-NLP/opus-mt-en-zh](https://huggingface.co/Helsinki-NLP/opus-mt-en-zh/tree/408d9bc410a388e1d9aef112a2daba955b945255) (University of Helsinki / Helsinki-NLP, OPUS-MT project, Tatoeba Challenge, 2020 English-to-Chinese Marian model). Original code and model providers do not endorse Sona Music. The [upstream model card](MODEL.md) at this revision declares Apache-2.0. [Apache License 2.0](Apache-2.0.txt) is included. The source repository at this revision lists no separate NOTICE file.

Modified in 2026 by Sona Open contributors.

- **opus-en-zh.int8** is a changed binary representation of pytorch_model.bin. Matrices are quantized to signed int8 by row with separate floating-point scales, reordered and packed. Biases, position tables and normalization parameters are retained. It is not an original upstream file.
- **pieces.bin** is a modified, merged token table from vocab.json and source.spm. It contains UTF-8 pieces and segmentation scores. It is not an original upstream file.
- No music, example lyrics or user files are included. The model license only applies to model material. It does not grant rights in any lyrics or their translations.
- The custom SonaTranslate.exe worker, C and C# sources, and conversion scripts are licensed under the Sona Music MIT license. The worker loads only the Windows kernel library. It contains no external translation runtime, Python distribution or GPU code.

## Installation and usage

Use the matching Sona Music installer. The optional component stores the files under the Translation directory. If installed manually, keep that directory alongside SonaMusic.exe or under %LOCALAPPDATA%\SonaMusic\ (upgraded profiles may use %LOCALAPPDATA%\SonaOpen\). Exit and reopen the app after changing these files.

英译中仅在本机运行，适用于有权处理的英文原文。逐行翻译可能会漏译或误译，尤其是俚语、上下文缺失或过短的句子。单行过长、重复失控或无法解码时可能保留空白。模型包不得当作歌词内容的授权。输入文字与输出译文均不会发送到网络。
