# Growth tower model cards

Offline asset generation for the technology theme's 18 growth towers and 35
hero towers. The app loads only the generated PNG files, not Three.js or the
model parser.

## Rebuild

Run from the repository root with Python (Pillow installed), Node.js and a local
Warcraft III installation. Replace the example paths for another source map.

```powershell
npm ci --prefix scripts/assets/growth-model-cards
python -X utf8 scripts/assets/growth-model-cards/extract.py --map-directory app_data/maps/34705375-2984-4b48-a679-6a3158532461 --warcraft-directory 'C:/魔兽争霸3/Warcraft III Frozen Throne' --work-directory .packaging/growth-model-cards
node scripts/assets/growth-model-cards/prepare.mjs .packaging/growth-model-cards
python -X utf8 scripts/assets/growth-model-cards/extract.py --map-directory app_data/maps/34705375-2984-4b48-a679-6a3158532461 --warcraft-directory 'C:/魔兽争霸3/Warcraft III Frozen Throne' --work-directory .packaging/growth-model-cards --textures
$env:PLAYWRIGHT_MODULE='<absolute path to playwright/index.mjs>'
$env:CHROME_PATH='C:/Program Files/Google/Chrome/Application/chrome.exe'
node scripts/assets/growth-model-cards/render.mjs .packaging/growth-model-cards src/assets/growth-tower-models
```

For hero towers, add `--category hero` to both extraction commands, use
`.packaging/hero-model-cards` as the work directory, and render to
`src/assets/hero-tower-models`.

The source map's unit UI determines model paths and color tints. Models and
textures resolve from the map first, then local game archives. The output
manifest records source archives, hashes, tower IDs, pose and pixel bounds.
The current V9.0.1 baseline contains 18 models and 70 texture resources.
The hero baseline contains 35 models and 111 texture resources.

Most hero tower records are invisible shell units (`file=_`). Their display
models are therefore resolved through the map-authored command-button art and
the base game's unit UI metadata. Every hero manifest record stores the map
icon, selected base unit, all candidates and a confidence label. This mapping
is presentation metadata only and is never written into tower facts.

The extractor's asset-only archive adapter handles encrypted sector tables and
individual sectors; it does not modify the application's map-data parser.
Reference: [StormLib SFileReadFile.cpp](https://github.com/ladislav-zezula/StormLib/blob/master/src/SFileReadFile.cpp).

## Scope and limitations

- These are static original-model previews, not reconstructed gameplay scenes.
- Particle emitters, map-trigger attachments and transformations are omitted.
- Teal player color is a presentation choice, not a tower gameplay property.
- The images are a versioned visual baseline, not automatically regenerated on
  map import. Review source model changes before updating the manifest/assets.
- Unknown IDs or failed image loads use a neutral placeholder, never another
  tower's image. The detail button remains functional.
- Review every rendered image in the actual card after regeneration. Automated
  pixel bounds are necessary but cannot establish visual correctness alone.

## Verification

Focused tests cover all 53 asset identities, keyboard activation, disabled and
failed-image states, and theme/category isolation. Runtime checks should also
open all 18 detail dialogs, verify focus return, search, map switching and narrow
layouts against an isolated database snapshot.

## 2026-09-08 transparency repair

`blp_texture.py` preserves BLP1 JPEG's raw BGRA samples. Pillow's general BLP
JPEG path converts four-channel CMYK to RGB and loses the alpha channel; this
made weapon cutouts opaque and covered team-colour layers with black pixels.
The asset-only decoder disables JPEG channel inversion and colour conversion,
checks mip bounds and dimensions, and records alpha extrema in the manifest.
Regression check: `python -X utf8 -m unittest discover -s scripts/assets/growth-model-cards -p test_blp_texture.py`.

The renderer honours texture wrapping and depth flags. Glow layers use an
unlit, source-over approximation with brightness-derived alpha for static PNG
composition on the card background. This is a presentation approximation,
not an exact recreation of Warcraft's additive framebuffer blend. Modulate
layers preserve destination alpha. The existing unsupported yellow-star
layer omission remains; particle emitters and texture animation remain outside
this static preview pipeline. No AI painting or replacement textures are used.

Decoder reference: [Pillow BLP JPEG implementation](https://github.com/python-pillow/Pillow/blob/main/src/PIL/BlpImagePlugin.py).
