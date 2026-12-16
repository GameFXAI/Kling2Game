# From first solve to a finished shot

A scene with close-ups needs both a continuous rig and shot-specific direction. The public editor handles setup, a first motion pass, review and a small playable export. The more elaborate work below describes the production process. It is manual unless a control or command is named.

## Start with a shot table

Work from a constant-frame-rate, silent export. Keep the original frame number and the project frame number. At 24 fps the first frame at 24 seconds is 576. On a trimmed shot subtract the start offset first. Use zero-based indices throughout.

| Record | What to check |
| --- | --- |
| First and last frame | Cuts, inserts, flashes and the exact release after a hold |
| Camera | Horizon, roll, field of view, eye center and figure height in screen pixels |
| Body | Foot plants, hips, both shoulders, elbows and wrists, then fingertip contacts |
| Character detail | Head-to-height ratio, eyelids, gaze, hair part, silhouette and expression |
| Secondary motion | Shoulder seam, hem tips, hair roots, loose ends and wind direction |
| Effects | Separate start, peak, release, decay and debris travel for each event |

In the Crimson Gale study, motion slowed near frame 552, the camera cut at 575, and the wide shot held through 604. Frame 605 anticipated the release. Holding the close-up across the cut would have frozen the wrong composition.

## Build assets for animation

1. Save several useful views in the editor. Choose head-on, profile, rear and a clear face crop. Check shoulder width, body height and costume landmarks before generating. Resolve conflicting views and occlusions explicitly.
2. Keep a clean copy of each original Tripo export. Archive the high-detail mesh for retouching and export the separate rigged GLB for movement. Inspect the face in the actual portrait camera. Increasing polygon count cannot correct different features or a misplaced jaw.
3. In Blender, check the bind pose, positive uniform scale, spine direction and shoulder weights. Separate loose cloth, hair and rigid accessories. Hide or remove duplicate garment geometry under a replacement and close the resulting sleeve openings. Check the backs of both shoulders after rotating the camera.
4. A close-up head may need a custom mesh, ink texture, separate eyelids, brow shapes and glasses. Use the same head in adjacent angles. If you replace just the head, retain the neck seam and change which surfaces are visible together.
5. Keep the high-detail source separate from runtime exports. Check the silhouette, normals and texture filtering after decimation. Preserve a matching skeleton and bind matrices. Test the actual downloaded file and the final shipped file.

## Correct the first pass

Start with the included example. Then try a separate two-second clip. Track one arm with three keys on one frame. Check **Bone coverage** and step through the result. Add keys before a fast direction change, on the contact, after occlusion and after every cut. A hidden point can drop out once and remain absent for the rest of the shot. Use usable-frame counts and estimated-frame counts together.

Optical flow checks point consistency in both directions between frames. The solver uses screen-plane bone directions. A wrist aimed into the camera, a turning head and a curling hand all need extra information. Use Blender to adjust elbow poles, forearm roll, wrist axes and separate finger curls. Check left and right from the actor's perspective. Keep the contact anchored through the full interval and compare from the side.

Use the [Blender workflow](vendor/raa/BLENDER.md) for staging and contact checks. Keep edited takes and the original solve in separate files. The editor does not read back a Blender edit automatically.

## Cloth and hair

**Shoulder cape** adds a procedural train for the training model and compatible Mixamo rigs. Try it on a character without a baked cape. Drag to orbit and inspect both shoulder joints. Turn it off when a custom simulation is already present.

The starter in [cape.js](web/cape.js) uses a 13 × 19 grid, four substeps at 24 fps, distance constraints, diagonal shear constraints, two-link bend constraints, damping and a conservative back plane. The local simulation is cached so a seek arrives at the same result from either direction. A transform from the shoulders attaches the whole grid to the actor. It is a lightweight preview. It has no self-collision, per-arm collision or hair solver. Fast changes of direction in gameplay need additional inertial motion.

For the cinematic pass, keep these systems separate.

- Shape a fitted upper garment around the collarbones and under the arms. Pin the first cloth row to the actual deformed seam vertices. Sample between seam vertices if the mesh resolutions differ. Check the final positions after every later deformation. Numerically coincident pins can still leave visible gaps beside them.
- Use shoulder, torso, arm and leg capsules in the solver. Resolve contact again after constraint iterations. Match substep duration when changing gravity and damping. Reset velocity at a hard cut. Interpolate the filtered cage to a denser render surface, preserve its depth and pin the seam again after smoothing.
- Create separate guide chains for the fringe, temples and trailing locks. Pin roots to the head and keep a collision proxy around the skull. Taper the ends, transport the strand cross-section along each guide and check thin highlights in profile.
- Cache per shot. Compare the original and revised versions at the exact same camera and crop. Revert changes in shots that did not benefit.

## One clock for a hold

In Compare, pause on the first frame of the hold. Click **Start hold**, scrub to the last frozen frame and click **End hold**. Click the hold marker and **Remove hold** to undo it. Save the project. A hold cannot overlap another or cross a cut. Adding a cut inside one removes it.

The reference keeps advancing while the live action, cape and burst age sample the held time. Pose markers describe the current reference frame. Gameplay stays interactive and the raw animation export remains editable. For a custom runtime, use the same function for the camera, wind, hair, cloth, particles and shader noise.

```js
import {shotFrame} from './web/cape.js'
const frame = shotFrame(sourceFrame, [[575, 604]])
const seconds = frame / 24
```

At the first frame after a hold, authored time resumes. For a slow approach, map the frames immediately before the hold with a separate nondecreasing curve. Keep deterministic seeds. Check paused scrubbing and continuous playback independently.

## Score every batch

Use two aligned, constant-rate renders with the same frame count, camera aspect ratio and time origin. Pass a third file to compare the last build. Use source-space frame indices for cuts.

```sh
python review.py ref.mp4 live.mp4 --baseline previous.mp4 --out review/full --batch 24 --cuts 60 107 143
python review.py ref.mp4 live.mp4 --region 0.26 0.14 0.48 0.52 --batch 12 --out review/shoulders
```

Open the output folder's index.html. Each row links to the frame with the lowest structural similarity in that batch. The last partial batch is retained. The CSVs provide individual frames and batch means. Region values are normalized left, top, width and height. Choose a meaningful crop per shot. A fixed rectangle will not follow a moving actor.

| Measure | Interpretation |
| --- | --- |
| SSIM | Luma structural similarity after resizing the crop to 240 pixels wide. Uses an 11-pixel Gaussian window. One is identical at that resolution. |
| MAE | Mean absolute difference over 8-bit RGB channels. Lower is closer. |
| Change | Mean absolute luminance change from the previous frame. Look for an active simulation during a hold. |
| Motion error | Difference in local change magnitudes across 12 × 7 tiles. The first frame and declared cuts are omitted. Lower is closer. |

These scores can miss flipped hands, hidden mesh holes and reversed travel. Review the weakest frames, the boundaries on both sides of each cut, active-region crops and an orbit. Never use a reference image as the live surface. Keep generated review images private when working with third-party footage.
