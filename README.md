# Kling2Game

Take a short video from reference to a controllable character in a browser. This local editor connects FFmpeg, [Reverse Animate Anything](https://github.com/GameFXAI/reverse-animate-anything), a rigged GLB from Tripo or another tool, and Three.js.

[Watch Crimson Gale](https://gamefx.ai/kling2game/) · [Earlier bull study](https://gamefx.ai/bull/) · [Courtyard example](https://github.com/GameFXAI/reverse-animate-anything/tree/main/examples/courtyard)

[Production guide](PRODUCTION.md) · [Watch Tripo breakdowns](https://gamefx.ai/kling2game/#process)

**Start with the included four-second example.** It generates an articulated training model and motion exercise locally. No accounts, tokens, paid generations or model downloads are needed for that exercise.

![Training exercise in the local editor](studio.jpg)

## Run locally

Install Node 22, Python 3.11 and FFmpeg with libx264. Make sure `node`, `python` and `ffmpeg` are on your PATH.

```sh
git clone https://github.com/GameFXAI/Kling2Game.git
cd Kling2Game
npm ci
python -m venv .venv
```

Activate the environment using `.venv\Scripts\Activate.ps1` in Windows PowerShell or `source .venv/bin/activate` in macOS or Linux shells. Then run

```sh
python -m pip install -r requirements.txt
npm test
npm start
```

Open [the studio](http://127.0.0.1:7425/) if your browser doesn't open. Use `python studio.py --no-open --port 7426` for another local port. Run this as a local desktop tool on trusted files. Keep it bound to loopback.

## Your first shot

1. **Import.** Choose a Kling export or another local video. Start with one visible person facing the camera, a steady camera and a 2–8 second shot. Use the start and length fields to isolate it. Imports are limited to 512 MiB and 60 seconds per shot. A silent 24 fps working copy preserves the original aspect ratio. Frame 0 is the first frame of the selected shot.
2. **Get the views.** Pause, step with the arrows and choose **Save view** on several clear frames. Download the PNG thumbnails. Pick front, profile and rear where available. Crop to the same person at a consistent scale. For a character sheet, keep hair length, costume, footwear and silhouette consistent. Check invented details against the source before modeling.
3. **Bring a character.** In [Tripo Studio](https://tripo.pxf.io/DW7DBb?p.invite_code=344M7N), submit those views, inspect topology, run humanoid Auto Rig and export a self-contained GLB with embedded textures. Generation and rigging happen manually on Tripo and can cost credits. This is a referral link and GameFX may earn a commission. The editor makes no Tripo API calls. You can use the training rig or import a different GLB.
4. **Map and mark.** Inspect the auto-selected joints under **Rig mapping**. Choose a parent and its immediate child for each limb. For example, LeftArm → LeftForeArm corresponds to the actor's left shoulder and elbow. Mark both ends on the reference. The picker advances automatically. On a frontal shot, anatomical left is usually on your right. Use **Occluded** for hidden joints. Click **Mark cut** to reset tracking when the shot changes. Review suggested cuts because bright flashes can trigger them.
5. **Track & animate.** RAA follows the marked points with bidirectional optical flow, aims bone directions in the camera plane and bakes rotations. Re-mark after cuts and wherever a joint slides. Gold dots are authored keys and green dots show the result. Use **Review next gap or estimate** to jump to frames with missing or interpolated points on animated bones. **Bone coverage** also shows mapped bones with no observations. The raw loss list records tracking failures when they occur. Review the numbered sheets in the take folder. Unobserved mapped limbs can hold a previous pose. Completely unobserved tracks are omitted. Save and solve again to make another take.
6. **Build the stage.** The studio samples sky and ground colors from the clip. Adjust the colors and mark burst frames. Use Start hold and End hold for a time stop in Compare. Try Shoulder cape on the training model or a supported Mixamo rig without an existing cape. The cape travels with the game ZIP. Preview holds do not alter the exported clip. Drag on the right to orbit. Switch to **Playtest**, use WASD to move through rings and Space to trigger a burst. The playtest loops your take while movement is controlled independently. For a Mixamo rig with both legs untracked, a procedural stride follows the distance traveled. This fallback stays in the game and leaves the exported animation unchanged. Use Compare to return.
7. **Export.** Choose **Export game ZIP** to package a five-ring time trial with your animated model, source code, palette and Three.js dependencies. Extract it and serve the folder with `python -m http.server 8080 --bind 127.0.0.1`. Open http://127.0.0.1:8080/ and follow the ground arrow. The ZIP excludes source video and tracking files. Only share the ZIP if you have distribution rights to your model.

Download the animated GLB, clip JSON, motion observations or coverage. The GLB contains the imported character with one new take. The interactive field, burst events and game controls live in `web/stage.js`. They are separate from the model. Save settings before switching shots. Back up the entire project folder if you want to move machines.

## What you can expect

The examples on GameFX are hand-finished productions. This starter makes a first motion pass and a playable test space. It cannot infer accurate depth, camera paths, root motion, hand twist, cloth physics or detailed environments from one view. Foreshortening and occlusion need manual work. The character is controlled in an arena with a simple collection objective. Bespoke level design, enemies, collisions and game logic are additional work. No Kling generation is performed here.

On import, the editor converts compatible node matrices to TRS and checks the direction of Mixamo arm joints to turn a backwards rig around. It leaves the original file alone. For a stable solve use an upright forward-facing GLB with unique node names, nonzero child offsets, uniform positive scales, local TRS transforms and embedded data. Export uncompressed meshes without Draco or KTX2. A model with a different facing direction or unusual hierarchy should be prepared in Blender. For multiple actors make a separate project for each one and assemble them in a shared scene.

## Score a recording

Run `python review.py ref.mp4 live.mp4 --baseline previous.mp4 --batch 24 --out review/full`. Omit the baseline option on the first pass. Open `review/full/index.html` to see per-batch scores and the worst structural match in each batch. See [production notes](PRODUCTION.md) for crops, cuts, camera blocking, shoulder seams, field effects and tracking corrections.

## Blender and review

Import the take's animated GLB into Blender at 24 fps. Use another camera to inspect it. Correct foot sliding, wrist orientation, occluded limbs and contact frames before adding secondary motion. Keep cloth and props separate from the body and check their attachment through the full motion. For a rigged character you can stage a take with the optional Blender scripts. Replace the input and output paths below.

```sh
blender -b --python vendor/raa/tools/blender_take.py -- --player work/PROJECT/take-ID/animated.glb --fps 24 --out work/PROJECT/edit.blend
```

The [RAA Blender guide](https://github.com/GameFXAI/reverse-animate-anything/blob/main/BLENDER.md) covers editing, contact checks and export. The editor does not automatically sync Blender changes. For custom rendering use the edited GLB in Three.js or import it back as a rig.

## Files and privacy

- `work/PROJECT/` holds shot.mp4, actor.glb and project.json with scene settings, view indices, cuts and keys. These files stay local.
- `take-ID/` holds the motion observations, mapping, a settings snapshot, contact sheets, quality.json, take.clip.json and animated.glb. Earlier takes stay on disk. Selecting Recent projects opens the last solved take.
- `vendor/raa/` contains selected MIT-licensed tools from [RAA revision d8f0fc8](https://github.com/GameFXAI/reverse-animate-anything/tree/d8f0fc8cf189d7500ab0d396c13855d80fc74798). Paths in its original guide are relative to the upstream repository.
- The interface runs on localhost. Clicking external links takes you to the linked services. Publish only media and models you have permission to share.

MIT applies to the toolkit source. No showcase character models, third-party footage, voice recordings or secrets are included.
