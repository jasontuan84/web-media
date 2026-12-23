# Image Workflow: the Camera node in words

How the camera settings become prompt text, and why. The Camera node of Image Workflow and the Camera sections of Character Create and Prompt to Image share one module, `src/tools/image/ai/camera/`: `camera.ts` (the settings), `shot.ts` (the words), `subject.ts` (`characterSubject`), `conflicts.ts` (phrases that contradict the camera) and `CameraPanel.tsx` (the controls). A change there reaches the workflow and the tools together.

## What the sources say

**Named shots over numbers.** Google's own Nano Banana guides name shots the way a photographer does: "extreme close-up, wide shot, low angle shot", "a realistic eye-level shot", "a top-down drone perspective", "a high-angle, close-up shot". They give numbers only for optics: a focal length ("105mm lens", "24mm low-angle wide, 85mm shallow-depth close-up") and an aperture ("f/1.8"). None of them gives a camera height in cm or an angle in degrees. The Google Cloud guide asks for "a narrative scene, not keywords", with the composition (camera) late in the sentence: `[Subject] + [Action] + [Location/context] + [Composition] + [Style/specs]`.

**Eye level is the default.** Practitioner guides (Runway, Ideogram, Pixlr and others) agree that models draw an eye-level view unless told otherwise, and that an angle should be named together with the framing ("low-angle medium close-up"). They describe a Dutch angle as a roll of the camera around the lens axis, separate from its height.

**Distance makes the distortion, not the lens.** Perspective is set by where the camera stands. A wide lens distorts a face only because it is used up close to fill the frame; at the same distance, a 35 mm and an 85 mm lens give the same perspective, with a different crop. Controlled studies with the frame held constant find faces rounder at short focal lengths (camera close) and flatter at long ones (camera far). That is why 85 to 105 mm is the usual portrait range.

**Exact camera control is still research.** Papers such as PreciseCam (roll, pitch, field of view and lens distortion as conditions) and viewpoint tokens (CVPR 2026) exist because text alone controls the camera only roughly, and text and camera angle are entangled. The image models used here (Nano Banana, FLUX.2, Seedream) take text only, so the prompt must do what it can.

**What this repo had already learned** (Character Create, `character/spec.ts`):

- With only "85 mm", close-ups came out as bust shots and half-body shots stepped back to the thighs. A distance in metres plus the frame size in cm on the person pinned the crop down.
- A full-body reference shot is taken from far away with a long lens, the camera at waist height and level, so the head is not enlarged and the legs are not shortened.
- The straight-on proportion guide (a mannequin image) pulls the picture toward its own view: with it, a side view kept the body facing the front.

## How the words are built

Every choice is one of a few named steps (see "Third review" below for why). Each Camera prompt names the shot, says where the camera is against the body, says what the picture looks like because of it, and describes the lens:

1. **The shot's name**, as photographers say it, one for each camera height: worm's-eye view (Ground), low-angle shot (Low), eye-level shot (Eye), high-angle shot (High), bird's-eye view (Top).
2. **Where the camera is**: against a body landmark, never in cm ("on the floor, at the level of the feet", "low, level with their hips", "level with their eyes", "above the head of the person", "directly above the person"), the distance when it is known, the lens on a full-frame camera, and how it points (held level so verticals stay parallel; tilted up or down toward the subject so they converge; straight down). The camera always points at the subject, so the height and the aim cannot contradict each other.
3. **The consequences**: what shows and how the body looks ("the underside of the chin shows, the legs look long"). Models follow consequences better than angles. In a close-up or a waist-up frame the words say nothing of legs, feet or floor, which are out of the picture.
4. **The lens's look**, with its focal length: wide-angle 24 mm (what is nearest looks larger, a lot of the surroundings), natural 50 mm, 85 mm portrait with a compressed, soft background. When the frame is known, one more sentence holds the crop: "the frame is about N cm tall on the person: keep the framing".
5. **The subject's place**, when it is not the centre, as the result in the picture and only once, in the lead: "The subject is in the left third of the frame, with open space on the right."

### The distance

One piece of geometry is kept, because it pins the crop: **distance** = frame height on the subject × focal length ÷ 36 mm (the long side of a full-frame sensor, upright for a person). Straight down (Top) the frame lies on the floor, so no distance and no frame are stated.

Without a known frame (Prompt to Image), the subject is taken as a standing adult (eyes at 158 cm, hips at 88 cm), and no distance is stated unless a shot size sets the frame.

### Character Create

Character Create knows the person, so the shot is worked out for them (`characterSubject`):

- Their eye height (the middle of the head) and their shoulders, chest, waist, hips and knees, from the same proportions as the proportion guide. A seated pose lowers them to about 0.72 of the standing height, a floor pose to about half.
- The frame: from the close-up and half-body crops (`closeShot`) or the full figure with some space above and below, so the distance follows the chosen lens and framing.

The view (the person's turn) is set only by the Camera node's shot direction. Without a Camera node the person faces the camera and the tool's own CAMERA line is used, the level reference-sheet shot. With a Camera node its words replace that line, the camera's place in the frame and its shot size are left out (Framing decides them), and a shot that is not at eye level goes without the proportion guide, which is drawn straight on and level and would pull the picture back to level.

## First field test, and what changed

Two full-body Character Create runs (175 cm, Nano Banana 3), one with the camera on the floor tilted fully up, one at the top of the pole tilted fully down. The low shot came out only mildly low (longer legs, large boots, a little ceiling); the high shot came out nearly level. The CAMERA line was right; the rest of the prompt pulled the other way:

- **The proportions block won.** Placed early and long, it said "Do not enlarge the head", "Avoid elongated limbs, an oversized head" and "Keep exactly these proportions in every image". A low angle must lengthen the legs and shrink the head; a high angle must enlarge the head and shorten the legs. The model kept the rules and dropped the angle. Under a shot that is not level the block now calls its numbers the real body, drops those three rules and ends with a PERSPECTIVE line: how this angle changes the body's look, and "do not straighten it back to a level, front-on view" (`withPerspective`).
- **The first sentence said nothing of the angle.** It now ends "photographed from a low angle, looking up" (or the like), where the model weighs the shot most. The close-up and half-body first sentences also lose their own "85 mm lens, at eye level" when a Camera node is wired.
- **"Bird's-eye, looking straight down" was wrong geometry** for a camera 2 m away tilted 60°: that is a high angle. Bird's-eye is now its own step, Top: the camera directly above, pointing straight down.
- **"The ceiling or sky fills the background"** fought the grey studio backdrop. The looks now speak of the backdrop rising behind and how much floor shows.

## Second review: which tools take a camera

The camera only adds words: it does not move a 3D camera, so the result follows the spirit of the settings, not exact degrees. Front and eye level come out most reliably; worm's-eye, high, back and three-quarter back views drift most, above all when other words in the prompt disagree. Editing a photo is harder still: the model keeps the photo's angle.

That decided which tools take the camera at all:

| Tool | Camera | Why |
|---|---|---|
| Prompt to Image | Yes | A new picture; the angle is free. |
| Character Create | Yes | A new picture; the words are worked out for the person. |
| Photo Remix | No | Its prompt keeps the template's camera, height, distance and lens. |
| Clone Pose | No | Its prompt keeps the photo's pose, camera and crop. |
| Clone Expression | No | Always a frontal, straight-on head. |
| Fashion Extract | No | Always a flat lay from above. |

In Image Workflow a Camera wired to a Generate of the last four is not sent, and the Generate card and settings say why. Camera words there only fought the tool's own prompt.

Other changes from the review:

- **Seen from behind, no face.** The words for what each angle shows depend on the side the camera sees (`facingOf`: front up to 60°, side up to 120°, back beyond). From behind they name the back of the head, the nape, the shoulders and the back, never the chin or the face. Character Create drops the expression from a back or three-quarter back view (`faceHidden`, from 135°, not on a turnaround sheet) and does not send a picked expression image for it.
- **Shot size apart from the angle.** The camera has a shot size (Auto, Close-up, Medium, Full body). The angle is only where the camera looks from; how much of the subject shows is a separate choice. With a size the distance is worked out from it (a frame of about 45, 95 or 195 cm on a standing adult). Character Create ignores it: its Framing decides.
- **Angle first.** For Prompt to Image the prompt is sent as the lead sentence ("Shot as a full-body shot, photographed from a low angle, looking up."), then the user's prompt, then the CAMERA block. Google's own guide puts composition after the subject; a short lead plus the details after covers both orders.
- **Contradictions pointed out.** Phrases in the user's own text that pull against the camera are flagged under it, with the reason: "eye level" or "from above" with a low camera, "looking at the camera", "front view" or "profile" with a back view, another shot size than the camera's. The text is not changed; the user takes the phrase out or changes the camera.
- **The standalone tools.** Character Create shows the same Camera panel as the workflow node in place of its View step; until the height or lens is changed it uses the default camera (eye level with an 85 mm lens, as before). Prompt to Image has a Camera section in its settings (off by default: the prompt alone decides).

A next step, not done yet: render a simple 3D mannequin from the camera's position and send it as a reference image, in place of the straight-on 2D proportion guide. That would give the model a picture of the angle rather than words.

## Third review: named steps

The first camera had a height in cm on a pole, a tilt and a pan in degrees and four focal lengths. A review with fal (the service the models run on) and their schemas settled what of that reaches the picture:

- **No camera parameters.** Nano Banana (all three), FLUX.2 and Seedream take the camera only as prompt text; "50 cm" and "20°" are words to them.
- **Numbers hint, they do not measure.** A model tells a low angle from eye level, and a camera near the floor from one above the head. It does not tell 15° from 20°, 50 cm from 70 cm, or 35 mm from 50 mm.
- **Free height and tilt contradict each other.** A camera 50 cm up, tilted 20° up, cannot hold a full body: the bottom of the frame misses the feet, while the words asked for "head to toe". The model then drops one of the two.
- **A pan reads backwards.** Turning the camera right moves the subject left. Saying where the subject is in the picture is plainer and followed more often.

So every control became a few named steps:

| Control | Steps | In place of |
|---|---|---|
| Direction | Front, ¾, profile, ¾ back, back, to either side (45° apart) | Any angle |
| Camera height | Ground, Low, Eye, High, Top; the camera always points at the subject | Height in cm and tilt in degrees |
| Lens | Wide 24 mm, Natural 50 mm, Tele 85 mm | 24, 35, 50 and 85 mm |
| Subject in the frame | Left third, Centre, Right third | Pan in degrees |
| Shot size | Auto, Close-up, Medium, Full body | Unchanged |

**The default camera is a fashion model shot**: front, Eye, Tele 85 mm, Centre, Full body. The whole figure, level, on a long lens from about 4.6 m, which keeps the proportions true and the background soft. It is what a new Camera node and Prompt to Image's Camera section start with; Character Create keeps its own default (eye level, 85 mm, its own Framing). For the leg-lengthening editorial look, pick Low.

A camera saved before this (a workflow's Camera node, a run kept for Reuse) is read into the nearest steps by `sanitizeCamera`: its height and tilt into the height it was named then, 35 and 50 mm into Natural, a pan of 10° or more into the third the subject sat in, and its direction onto the nearest of the eight marks.

fal also lists endpoints that take a camera as numbers on an existing image (for example `fal-ai/qwen-image-edit-2511-multiple-angles`: horizontal angle, vertical angle, zoom). They are another model, not used here: the pictures stay on the Nano Banana, FLUX.2 and Seedream models the tools already use.

None of this has been measured on these models yet. A cheap check: one prompt and one seed through the five heights on Nano Banana 3, and see which pictures differ.

## Limits

- The words steer; they do not measure. Expect the angle class and the lens look to come through, not an exact height or angle.
- Front and eye level come out most reliably; Ground, Top, back and three-quarter back views drift most.
- With a reference image (a pose, a character photo) the model tends to keep that image's angle, above all for a large turn.
- There is no roll (Dutch angle) yet. It would be one more step ("the camera is rolled, the horizon tilted").

## Sources

- Google DeepMind, Nano Banana prompt guide: https://deepmind.google/models/gemini-image/prompt-guide/
- Google Cloud, Ultimate prompting guide for Nano Banana: https://cloud.google.com/blog/products/ai-machine-learning/ultimate-prompting-guide-for-nano-banana
- Google, 7 tips to get the most out of Nano Banana Pro: https://blog.google/products/gemini/prompting-tips-nano-banana-pro/
- Runway, AI camera angle and shot type tips: https://runwayml.com/resources/ai-camera-angle-shot-type-tips
- Ideogram, Angle of view and perspective: https://docs.ideogram.ai/using-ideogram/prompting-guide/9-prompting-references/angle-of-view-and-perspective
- Perspective distortion: https://en.wikipedia.org/wiki/Perspective_distortion
- Photography Life, Does focal length distort subjects: https://photographylife.com/does-focal-length-distort-subjects
- Focal length and perceived faces, PMC: https://pmc.ncbi.nlm.nih.gov/articles/PMC4760932
- PreciseCam, precise camera control for text-to-image generation: https://arxiv.org/abs/2501.12910
- Camera control for text-to-image generation via viewpoint tokens: https://arxiv.org/pdf/2604.19954
