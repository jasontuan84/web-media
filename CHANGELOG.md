# Changelog

All notable changes to this project are documented here.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## Unreleased

## 1.15.0 - 2026-12-26

### Changed

- Settings: one section at a time (AI Connect, Sync, Storage, Appearance), picked in a side list, or a row of tabs on a phone. Each says where it stands, such as "2 of 4 connected". The page opens on AI Connect; links to a section still open it
- AI Connect: each service is one row with its balance and whether it is connected, and opens on its key form or its details, one at a time. The default service is marked on its row and picked with "Make default", in place of a second list of the same services
- AI Connect: the notes on cost, limits and privacy of Google Gemini and the local service, and "Your API keys stay on this device", fold away until asked for. The tools a connection unlocks are a row of chips

## 1.14.0 - 2026-12-26

### Added

- Local service: runs on Windows and Linux with an NVIDIA graphics card, next to Apple Silicon. A 4-bit build of FLUX.2 Klein 9B is loaded with diffusers and sent to the card layer by layer, so a 6 GB card is enough: about 25 seconds for a 1024 px image on an RTX 3060 Laptop GPU. Start it on Windows with `local_service\run-windows.cmd`; the install guide in `docs/local-model-flux2-klein-9b.md` has the Windows steps and what was measured
- Clone Hair: any photo of a person in, their hairstyle on a white mannequin out, as one sheet of three views (front, side, back). Up to two more photos of the same hair make the views the first one hides true to it. The framing follows the hair's length, read from the photo (Head, Bust or Half body, or pick one), so long hair is shown whole and short hair close up. A checkbox keeps the hair accessories; off, a ponytail or bun keeps its shape with a plain tie. Each result can be downloaded as its three views
- Gallery: a sixth gallery, Hair, where Clone Hair's results go
- Character Create: a Hair photo (step 2). The person wears exactly that hairstyle and the accessories in it; it comes before the hair of the character photo, a wig shown with the outfit and the description. A Clone Hair sheet works as the photo, and a Refine keeps the hair

### Changed

- Pose and expression picker, Custom tab: the newest image first, after the "Add your own" tile, which now leads the list
- Character Create: "Saved images" opens on Outfit for the outfit photo and on Location for the setting photo
- Character Create: picking a saved character replaces the description with their notes, where it added them to what was there
- Character Create: the four photo slots are two per row, Character and Hair, then Outfit and Setting
- Saved images: every thumbnail has the same tall frame, filled by its image; a tall image no longer stretched its card

## 1.13.0 - 2026-12-24

### Added

- Google Gemini as a third AI service, with a Google AI Studio key (Settings, AI Connect). Images are made by Google's own Gemini API, at its own prices: Nano Banana 3, 2.1, Pro, 2, 2 Lite and the first Nano Banana, three of which only Google runs. Reading a pose, an expression or an outfit goes to Gemini Flash under the same key
- Gemini's prices come from Google's token rates, and each run shows its actual cost, worked out from the tokens Google counted. Image models have no free tier there: a run on a key without billing is refused, costs nothing, and says how to set billing up. Google reports no balance, so the header shows the service without an amount
- The model list on Gemini holds only the models the key can call, read from Google's model list

### Changed

- The service switch beside the "Model" label names only the picked service once three are connected; the others show as their logo

## 1.12.0 - 2026-12-24

### Added

- OpenRouter as a second AI service next to fal.ai. Settings, AI Connect lists both: connect OpenRouter by signing in at openrouter.ai (nothing to copy) or by pasting a key, and see each service's key, balance and test. With both connected, "Default for image generation" picks the one new runs start on
- AI image tools and Image Workflow: a "Run on" switch above the model list, shown with two services connected, moves that tool to the other service; changing the default in Settings moves every tool back. The model list holds what the service runs: OpenRouter adds GPT Image 2 and has Nano Banana 3, Pro and standard, FLUX.2 Pro and Seedream 4.5; FLUX.2 Standard and Turbo stay on fal.ai
- Model list: a "Free now" or "% off" mark on a model the service is running a promotion on, and a line naming the other models on offer. fal.ai's come from its estimator (what it takes off the list price for this account), OpenRouter's from its public price list, read again every six hours; image models OpenRouter runs for free that the app does not list yet are named with a link
- Header: one pill with the balance of every connected service, the default one ringed
- Model list: only the models the picked service runs for this user. A model fal.ai has retired, one OpenRouter has dropped or the account's privacy settings leave out, and the models of a maker OpenRouter refuses for the region (it says so only when a run is refused: the maker is remembered from then on) are left out, named under the list with the reason; "Check again" brings the region ones back

### Changed

- AI image tools and Image Workflow: the model block takes three lines. The service switch sits beside the "Model" label, one line under the list says what stands out about the pick, and an info button (opens on click, and on hover with a mouse) holds the rest: free runs and offers, the models left out and why, the price note, when it was last checked and a Refresh button. A green dot on the button marks an offer, an amber one a model left out
- AI image tools: the paragraph under the run button about what is sent and how it is billed is one line, "Runs on …, with your key", with the full text behind "What is sent"
- AI image tools: what a run makes and what it costs share one row above the button. The line under the button about what is still missing is gone: the button itself says it ("Add a photo of a person to start") until the run can start
- Supported models, prices and offers come from one shared catalog: shown at once from this browser's storage, read again in the background when older than an hour (as a tool opens, and when the tab is looked at again), in one request a service, never on a timer
- Photo Remix on OpenRouter: placing the person in a new setting still cuts them out with a fal.ai model, so that step needs fal.ai connected too. Reading a pose or an expression runs on whichever service the tool is on

## 1.11.0 - 2026-12-24

### Added

- Prompt to Image, Character Create and Image Workflow's Camera node: the subject's place in the frame, in the left third, the centre or the right third
- A toast at the bottom right, shown for five seconds: adding an image to a gallery closes the dialog and says so there

### Changed

- Header: Workflow is a top menu of its own, first in line before Images, Audio and Video, since workflows are meant to chain every kind of tool; its word opens the tool straight away. Images, Audio and Video list their main tools first: Character Create, Audio Editor and Video Editor lead their menus
- Camera, shared by Prompt to Image, Character Create and Image Workflow: every choice is a few named steps, since the models take the camera as words. The direction goes in steps of 45° (front, ¾, profile, ¾ back and back), the height is Ground, Low, Eye, High or Top with the camera always pointing at the subject, and the lens is Wide 24 mm, Natural 50 mm or Tele 85 mm. The words name the camera's place by the body, with no cm or degrees. A camera saved the old way is read into the nearest steps, and a new camera starts as a fashion model shot: front, eye level, 85 mm, full body
- AI image tools: the price and the Create button are at the bottom of the right panel, which is no taller than the screen and scrolls its settings. Prompts, extra details and descriptions get taller text areas. Fashion Item Extraction gives the height a row of its own
- Character Create: Pose, Expression and Description come before Framing, the framing starts on Full body, and the camera is laid out in two columns
- Prompt to Image and the Size node of Image Workflow: the image size is a shape (9:16, 16:9, 1:1, 3:4 or 4:3) and a resolution (1K, HD or 2K, the default), each resolution with its pixels and price for the picked shape. Changing the shape keeps the resolution
- Add to gallery: the preview is on the left, the gallery and the category on the right, and a new category is typed above the tree
- Character Create and its Image Workflow node: an outfit photo is held closer. Its shoes, bag, belt, hat, glasses and jewellery are named and copied, each in the same place; a logo or print on a garment, shoe or bag stays, and only a mannequin, a hanger and a watermark or text laid over the photo are left out. Hair shown with the outfit (a wig on the mannequin, with its hairpins, ribbons, flowers, crown or veil) replaces the person's own, while a bald or headless mannequin or a flat lay leaves the person's own hair as it is. An outfit shown barefoot stays barefoot, and what the photo does not show is continued plainly, with nothing new invented. The outfit is said again at the end of the prompt, and a Refine is told which image is the outfit and which is the place
- Home page: the AI slide's demo character is Jason Tuấn

### Removed

- Camera: the height in cm on a pole beside a mannequin, the tilt and pan with the mouse, and the 35 mm lens. The named steps replace them

## 1.10.0 - 2026-12-23

### Added

- Character Create and the Pose node of Image Workflow: a Fashion pose set for women, 75 fashion-shoot poses in one tab, each sent with its words: standing (1 to 15), walking on a runway, in the street and strolling (16 to 30), leaning on a wall, a railing and a table edge (31 to 45), on a chair, on a box and squatting (46 to 60), and on the floor, on stairs and on a curb (61 to 75). It follows Viral floor in the women's pose grid
- `scripts/slice-character-sheets.mjs`: a set can span several sheets (`files`), its cells numbered on from one sheet to the next

### Changed

- Character Create and the Pose and Expression nodes of Image Workflow: the tabs of the pose and expression grids are in order from A to Z, and Custom comes last, in amber, apart from the built-in sets. The women's pose grid now opens on Athletics, not Kungfu

## 1.9.0 - 2026-12-23

### Changed

- Home page: one screen that fits the window with no scrolling: the header, a slider and a one-line footer. Four slides, Images, Audio, Video and AI, each say what the tools do with a drawn picture of them, and link to the tools. The slider moves on by itself every 8 seconds and waits while the pointer or the keyboard focus is on it; it also takes the next and previous buttons, the dots, a pause button, the arrow keys and a swipe, and stands still with reduced motion. `/#audio` opens it on that slide
- Header: Images, Audio and Video are now menus that list their tools with an icon and a line each, in place of the tool cards of the home page. On phones one button opens every tool, by category
- The AI slide leads to Settings until fal.ai is connected, then to Image Workflow

### Removed

- Home page: the drop zone, the tool cards and the tool search. Tools are opened from the header's menus

## 1.8.0 - 2026-12-23

### Added

- Character Create and the Pose node of Image Workflow: five new pose sheets for women, 15 poses each, each sent with its words: Chinese dance (classical Chinese dance: arm frames, balances, a leap, seated and kneeling poses), Sword dance (a straight jian with a red tassel: salute, thrusts, guards, a split leap), Spear dance (a long spear with a red tassel: guards, thrusts, sweeps, a jump), Flowers (photo poses with a bouquet, a single rose or a peony: standing, walking, seated, kneeling, reclining) and Dreamy portrait (waist-up poses gazing upward: hands at the heart, the chin, the throat, over the head). They follow Dance and Dresses in the women's pose grid

### Fixed

- Sync with Google Drive, with two accounts in one browser: a pass checked the saved account but called Drive with the token its own tab held, so after a sign-in with another account in another tab it could compare one account's bases with the other's Drive, delete records here and send one account's data to the other. The token now says its account, a pass runs as the token's account and only when the saved one is the same, a tab's token follows a sign-in or sign-out in another tab, and a pass refuses a token that changes account under it
- Sync with Google Drive: signing in no longer claims the bases outside the sync lock, where a pass still running in another tab could write its own under the new account's name; the pass claims them, and the bases are kept only if they still belong to the account the pass ran as, checked in the same transaction
- A tab shows the account another tab signed in with, or that it signed out, without a reload

## 1.7.2 - 2026-12-23

### Fixed

- Sync with Google Drive: the bases a device keeps (what it and Drive last agreed on) now belong to the account they were made with. Compared with another account's Drive, every record looked deleted there and would be deleted here; this was checked only at sign-in, and missed an account changed in another tab or bases kept from before. Each sync pass now checks the owner and, for another or an unknown account, forgets the bases and compares as a first sync, which never deletes. The same account signing in again goes on from where it was

## 1.7.1 - 2026-12-23

### Fixed

- Character Create and its Image Workflow node: a waist-up shot with a picked pose came out with a head too big for the body, and arms and hands to match. No proportion guide is sent with a pose, and the framing pinned the head at a quarter of the picture and the frame at 75 cm, which a pose with the arms out or up does not fit: the head kept its size and the torso was drawn smaller under it. The camera now steps back as far as the pose needs, the whole person at one scale; the adult pose mannequin also shows how big the head, limbs and hands are against the body; the expression mannequin, a close-up, is said to give no size; and every body block says the head against the shoulders as a ratio
- Character Create and its Image Workflow node: a full-body shot with a picked pose keeps one scale too: the camera steps back as far as the pose needs, empty backdrop around a low or seated pose is right, the head is never drawn bigger to fill the frame and the limbs never shortened to fit; the head-to-body numbers are said as those of the person standing straight
- Character Create and its Image Workflow node: the studio light is neutral white, daylight balanced, with no warm or yellow cast

### Changed

- Character Create and its Image Workflow node: when the description speaks of the skin ("fair skin", "da trắng mịn"), the skin tone and finish come from those words on the face and the whole body, not from the character photo or its light, with a neutral white balance. Fair or smooth skin asked in English or Vietnamese is also said in a SKIN line in English words the model follows; the prompt no longer repeats "natural skin", which pulled the skin warmer and more textured
- Character Create and its Image Workflow node: an adult woman's build is slim and slender-limbed, no longer "athletic" with "natural muscle"; the prompt asks for slender arms, slim thighs and calves, and to avoid thick or muscular arms and legs. A half-body shot keeps the full shoulder width, so a slim build does not make the head look bigger

## 1.7.0 - 2026-12-22

### Added

- Character Create and the Pose node of Image Workflow: eight new pose sheets for women, 15 poses each, each sent with its words: Kungfu (stances, blocks, punches, strikes and kicks), Dance (ballet, contemporary, jazz, Latin, tango, flamenco, hip hop, leaps), Dresses (short and long dress poses: twirls, curtsy, skirt toss, train), Singer (handheld microphone, mic stand, stool, floor, guitar), Ball sports (football, basketball, volleyball, tennis, badminton, table tennis, golf, baseball, bowling, archery, fencing), Athletics (sprint, hurdles, jumps, throws, gymnastics, skating, surfing, skateboard, diving, weightlifting, yoga, victory), Viral standing and Viral floor (popular photo poses). They come first in the women's pose grid, which opens on Kungfu
- A sheet can mix standing, seated and floor poses: each cell has its own seat, so a stool or floor pose gets the framing and camera of a seated pose
- `scripts/slice-character-sheets.mjs --set <gender>/<kind>/<id>` cuts one sheet into the existing list; a set can give its own boxes for the cell numbers
- Mannequin height in Clone Pose, as in Fashion Item Extraction: 175 cm for the Female mannequin and 192 cm for the Male to start, each kept on its own, with the same number field, − and + buttons, slider and live figure. The mannequin sent to the model is drawn at that height's proportions and the prompt says them; the photo still sets the crop and the size in the frame. A run keeps its height for Reuse and shows it in the note. In the tool and in the Image Workflow node; nodes and runs made before start at the defaults

### Changed

- The women's Standing, Playful, Chair and Seated pose sheets remade: the same poses in the same order on one shared grey studio backdrop (Standing 14 is now Runway walk), each sent with its words as written for the new sheets. Seated keeps its cube poses and its three floor poses, each with its own seat. Floor and the men's sheets stay as they were

### Fixed

- The words sent with the women's new pose sheets said their left and right were as seen in the image while the words meant the mannequin's own; the prompt now says whose left and right they are
- Cutting a sheet no longer smears a streak across the corner when a figure or a prop reaches the cell number

## 1.6.0 - 2026-12-22

### Added

- Sync with Google Drive (Settings › Sync), optional: sign in with an allowed Google account to keep the Gallery, saved workflows and their runs, Characters, custom poses and expressions, workflow templates and Video Editor looks the same on every device. Kept in the app's hidden Drive folder; works offline and catches up later; deletes and changes travel both ways, and a record changed on two devices keeps both versions. The fal.ai key is never synced. Needs a Google OAuth client id at build time (`VITE_GOOGLE_CLIENT_ID`)
- Sync marks on Gallery images and categories, workflows and Characters (synced, waiting, only on this device); Settings › Sync shows each kind of data with its counts and the step a running sync is at; Auto sync can be turned off per device to sync only on demand

- Gallery: a new **Gallery** menu, shown once fal.ai is connected, with five galleries (Location, Pose, Expression, Outfit, Photos). Each has its own categories, two levels deep, made, renamed, moved and deleted there; images are uploaded, moved, downloaded and deleted there. Kept in this browser, images as files in the site's private folder
- **Add to gallery** on every result of the AI image tools and in the viewer (also for Image Workflow outputs): pick the gallery (the tool's own first: Pose, Expression, Outfit or Photos) and the category, or make one on the spot
- Import in Image Workflow's menu, for a workflow exported as a .zip

- Fashion Item Extraction on a mannequin, now the default: the outfit of the photo worn by the Female (default) or Male white mannequin of Clone Pose, standing front on, full body, on a grey studio backdrop. A vision model first lists every item with its colour, fabric, cut, how it is worn and where (sides named as sides of the frame, where the bag hangs), then the image model dresses the mannequin in exactly that list, keeping the mannequin, its pose, framing, backdrop and light, and leaving out hair, face, skin, things held and the photo's background. Flat lay stays as the other choice. The Fashion Extract node of Image Workflow has the same choice and a new template, Dress a mannequin in an outfit; nodes and runs made before stay flat lays
- Mannequin height in Fashion Item Extraction: 175 cm for the Female mannequin and 192 cm for the Male to start, each kept on its own, set with a number field, − and + buttons or a slider, with a live figure drawn at that height's proportions. The mannequin sent to the model is drawn at those proportions and the prompt sizes every garment for that height, so hems fall where they do in the photo. In the tool and in the Image Workflow node

### Changed

- Characters moved into the Gallery menu; the Personalization section left the home page and the top menu
- Only Image Workflow saves projects (its workflows). The other AI image tools no longer save runs or forms: results stay for the visit, and the images to keep go to the Gallery. Their projects from earlier versions are deleted the first time the app opens. The project bar and the Projects page are gone (`/projects` opens Image Workflow)
- Saved images (the picker of inputs) lists the Gallery's images by gallery and category, beside My poses and My expressions
- Leaving or reloading a tool also asks first when it has results only kept in the page, or nodes on an unsaved workflow canvas

- Character Create starts at 175 cm for a woman and 192 cm for a man, age 24, in the tool and in a new Image Workflow node (the node started at 170 cm and 25). Switching the gender moves a height still at the other gender's default to the new one's; a height you typed stays
- Saved images are files, not database records: the results of the AI image tools, the images sent with each run, project covers, the images of a saved form and custom poses and expressions are kept as files in the site's private folder (the browser's Origin Private File System), one folder per project and one for custom poses and expressions. IndexedDB keeps only the data and a pointer to each file, so it stays small. The same image is written once per folder, deleting a project deletes its folder, and files no longer used are cleaned up. Images saved by earlier versions are moved to files the first time the app opens; browsers without the private folder keep them in the database as before

## 1.5.1 - 2026-12-22

### Added

- Full screen in Image Workflow and the Video Editor: a button on the toolbar shows the workspace alone, without the site's menu and footer, and puts the browser in full screen when it can. The button or Esc leaves it
- Image Workflow groups: double click a group's title (or F2 or Enter on it) to rename it on the frame; Enter or a click elsewhere keeps the new title, Escape leaves it as it was
- Image Workflow settings panel: the bar on its left edge (three dots) resizes it by dragging, with the arrow keys or Home and End when focused, and a double click goes back to the default width; the arrow button on the bar (or ⌘/Ctrl+\) collapses it to give the canvas the whole width and expands it again. Its width and whether it is open are kept in this browser
- Image Workflow wires: click a wire to select it and press Delete or Backspace to remove it; double click a wire to disconnect it (it stays, drawn dashed, and nothing travels on it until a double click connects it again)

### Changed

- Image Workflow templates: a template added to the canvas comes framed in a group titled with the template's name (such as Swap the person in a photo), measured around its cards, with the group selected; a saved template that already sits in one group keeps that group
- Image Workflow stacking order: one order for nodes and groups, kept with the workflow. The newest is on top, and what you select comes to the top with the groups it is in (a node dropped into another group brings that group up). A group is always drawn just below its own nodes, so a group and its nodes go up or down together and never split another group's nodes; wires sit above the group frames they cross and below the cards they join. Bringing to the top is not a step to undo
- Image Workflow: a press anywhere on a node selects it, not only on its title (Shift, ⌘ or Ctrl adds it to the selection or takes it out)

### Fixed

- Image Workflow groups: with two frames overlapping, moving one carried the nodes of the other that sat in the overlap, and the other frame too. Each node now keeps the group it was put in (stored with the workflow) while its middle stays inside that frame, so a group dragged over another, or raised above it, never takes its nodes; a node joins another group only when it is dragged out of its own into it. Where a new node lands in overlapping frames it goes to the one on top. A group sits inside another only when it fits entirely within it. Group (⌘/Ctrl+G) and an added template frame their nodes whatever group they were in

## 1.5.0 - 2026-12-21

### Added

- Image Workflow: the AI image tools as nodes on a canvas. Image, Text, Size and Camera nodes feed the tool nodes (Prompt to Image, Photo Remix, Fashion Extract, Clone Pose, Clone Expression, Character Create), which write the prompt for free; a Generate node renders it with its own model, images per run (1 by default), format and seed, and an Output node keeps every run of its Generate, newest first and marked when made with older settings, until you delete a run yourself; click an image to view all of them full size, tick one from any run to send it on, so one tool's result can feed the next. Run sits on each Generate card and in its settings and renders that Generate only: the free nodes above it are worked out first, and a Generate above it without a result is named instead of run. A Generate shows Done while nothing above it has changed since its run. Wires are type-checked (no loops, no many images into one), drawn by dragging or clicking dot to dot, and picked up again from a wired input. The Node library adds nodes by drag and drop or Add. Templates, a dialog of its own, holds ready workflows for every AI image tool, grouped by tool with a small map of each: Prompt to Image (prompt, edit with reference images, one prompt on two models), Photo Remix (swap the person; person, outfit and place), Fashion Extract, Clone Pose, Clone Expression, Character Create (plain, with a camera, in a place with objects) and Combined chains (outfit then remix, character then into a photo, an extracted outfit on a new character, pose and expression side by side), plus your own under My templates (saved from selected nodes, without their images, in this browser). Drag one onto the canvas or press Add. The Camera node sets the shot direction on the same dial as Character Create, the height on a marked pole beside a mannequin, tilt and pan with the mouse, and the lens; its words go into the prompt: the shot named as photographers name it (eye level, low angle, bird's-eye view and so on), the camera height against a body landmark, the aim, what the angle shows, and the lens's look. The angle is worked out from the distance, which the lens and the frame set, not from the height alone; for Character Create from the person's own eye height and framing, and a shot from above or below there goes without the straight-on proportion guide, is named in the first sentence, and lets the angle change the body's look (the proportions are given as the real body, without the rules that kept the view level). The tilt goes to 90° for a true bird's-eye view. The card shows the shot's name, the settings its prompt words. See docs/image-workflow-camera.md Character Create has the settings of its own tool (gender, height, age, framing, turnaround, pose and expression from the sheets or your own, description) and takes face, outfit, setting and object photos, the objects tagged @name from their file names. Its view comes from the Camera node only: without one the person faces the camera, shot level as on a reference sheet. Image nodes show their picture on the card; images dropped on the canvas become Image nodes. Drag with the middle mouse button (or scroll) to pan, Ctrl/⌘ with the wheel to zoom, drag a box on the background to select nodes (Shift adds); copy, cut and paste (⌘/Ctrl+C, X and V, or Copy in the node's settings and Paste on the toolbar: the copy keeps the nodes' settings, images and the wires between them, lands under the mouse, and can be pasted into another workflow opened in the same tab), duplicate (⌘/Ctrl+D), undo and redo. Group frames: select nodes and press Group (⌘/Ctrl+G) for a titled, coloured frame behind them; its title bar moves everything inside, its corner resizes it, a node dragged in or out joins or leaves it; Ungroup, Delete with nodes, and Duplicate or Save as template take the nodes inside along. Workflows: a bar above the canvas names the open workflow and lists every saved one (searchable, with runs and last change); New, Save (names and keeps a workflow at once, without a run; changes are saved by themselves after that), Save as copy (without the runs), Rename, Export and Delete. Leaving a canvas that was never saved asks first, and a first run saves it as Untitled workflow. Each workflow is a project, so it is also on the Projects page
- Image Workflow, a Run that stops at a node: the node at fault is marked in red with what is wrong, selected and brought to the middle of the view, the Generate says where it stopped, and the notice names both. An empty Image node wired into any input, optional or not, stops the run and is named (choose an image, or remove its wire)
- Saved images: a picker of every image this browser keeps, to use one again as an input without downloading it first. Results of every AI image tool's projects (filtered by tool, searchable, with the project's name), the photos runs were sent with (each once), and your poses and expressions. The Image node of Image Workflow has Upload and From saved images; every image slot of Photo Remix, Character Create, Fashion Extract, Clone Pose and Clone Expression has From saved images under it, and Prompt to Image's reference images a Saved button beside Add
- Image Workflow, Pose and Expression nodes: the pose and the expression of Character Create are nodes of their own, wired into its new pose and expression inputs. Each picks from the reference sheets or your own (the expression also in words), in the gender of the Character Create it feeds: there is no gender to set on them, and a pick moves to the same place on the other sheet when the character's gender changes, or takes an image wired in, such as the picked result of a Clone Pose or Clone Expression: the pose's name and what it rests on (standing, a chair, a seat, the floor) come along from Clone Pose, can be set by hand, and the pose or expression can be described in words to send with the image. Without them the person stands relaxed with a neutral face. Two Combined templates chain Clone Pose (and Clone Expression) into a new character
- Camera in Character Create and Prompt to Image: the Image Workflow Camera's height, aim and lens, from one shared module. Character Create's View step becomes Camera, the same panel as the workflow node (direction dial, height and aim, lens, the shot's name and words) with the turnaround option under the dial; until the height, aim or lens is changed it shows the default camera (eye level at the person's eye height, 85 mm, as before), and Default camera goes back to it. Its words are worked out for the person's height, pose and framing. Prompt to Image has a Camera section with direction, height, aim, lens and a shot size, off by default; the angle goes first in the prompt and the camera's details after it. A run keeps its camera and Reuse puts it back
- Camera shot size (Auto, Close-up, Medium, Full body), apart from the angle, for Prompt to Image and the workflow Camera node; Character Create keeps its own Framing
- Text that pulls against the camera ("eye level" with a low camera, "looking at the camera" from behind, another shot size) is flagged under the prompt or description of Prompt to Image, Character Create and the workflow Generate, with the reason
- Clone Expression: any photo of a face in, the same facial expression on a white mannequin head out (female or male), always 1K, framed, lit and backed like the faces of Character Create's expression sheets. A vision model finds the largest face and its mouth (a photo with no face stops before the image is paid for), describes a close crop of the face area by area as a sculptor would (forehead, eyebrows, eyes and cheeks, nose, mouth, chin) and reads the mouth from its own enlarged crop as plain facts (lips sealed or parted, dark gap, which teeth) that decide whether the mouth is open and what shows. One image request then sculpts that expression into the faceless mannequin of Clone Pose, with the face crop as the expression reference, in a six-part prompt: the images' roles, a perfectly frontal framing, the expression area by area, the glossy white material without eyeballs, what not to take from the person, and the dark charcoal backdrop with a rim light. A sealed mouth is said positively and teeth are named only when they show. Intensity (Softer, As in photo, Stronger) and optional extra details. Each result shows what was read and what fal billed for it, and can be saved to your expressions, so it appears in Character Create's Expression, Custom tab; runs are saved in projects
- Nano Banana 3 (`google/nano-banana-3` and its edit endpoint) in the model list of every AI image tool, asked for its resolution (1K, 2K or 4K) and medium thinking. fal bills it by tokens, so its price is an estimate from fal's token rates (about $0.051 at 1K, $0.071 at 2K, $0.145 at 4K, plus about $0.002 for each image sent) and is not asked of fal's estimator
- Clone Pose: Save to my poses on each result keeps it as a custom pose in Character Create's Pose, Custom tab, named after the pose read from the photo and with what it rests on (standing, a chair, a seat, the floor), which also shows as the note on the image
- AI image results can carry a short note from their tool, shown on the image and kept in the project
- Save to my poses (Clone Pose) and Save to my expressions (Clone Expression) also read the saved mannequin into words, as the reference sheets' cells have them (sides as seen in the picture), and Character Create sends those words with the custom pose or expression, as it does for a sheet cell. When the reading fails the image is saved without words, as before
- Character Create, Pose and Expression: an info button on each card of the picker (on hover or keyboard focus, always on a touch screen) and beside the picked pose or expression opens the words sent to the model with the image, beside the card (a bottom sheet on a phone), with Copy and Use this pose or expression. A custom image's words can be written or changed there by hand (Edit, Save, Cancel; ⌘/Ctrl+Enter saves, Escape cancels), kept with the image and sent with it from then on, also for a pose or expression already picked. A custom image without words says so and where words come from

### Changed

- Home page: Image Workflow is not a card in the Images block any more but a Workflow button at the right of the block's title (its icon only on a phone); the tool count counts the cards
- Image Workflow: a Camera wired to a Generate of Photo Remix, Clone Pose, Clone Expression or Fashion Extract is no longer sent: those tools keep their photo's camera or shoot in a fixed way, and the words only fought their prompt. The card and the Generate settings say so
- Camera words from behind name the back of the head, the shoulders and the back instead of the chin and face, and Character Create asks no expression (and sends no expression image) for a back or three-quarter back view
- Nano Banana 3 is the default model of every AI image tool; a saved choice of an older model list starts over from it

## 1.4.0 - 2026-12-20

### Added

- Clone Pose: any photo of a person in, the same pose on a glossy white mannequin out (female or male, picked from the two mannequin photos), on a mid grey studio backdrop that makes the pose stand out. A vision model (Gemini, through fal's OpenRouter) first reads the photo into a few fields: who to replace, the pose as one concrete sentence (working out what the photo hides or cuts off, so a crouch with the legs out of frame stays a crouch), the camera, the crop, the props and the clutter to remove by name. The image model gets those in a fixed "recreate the first image exactly, but replace … with the mannequin" prompt. The framing and crop stay the photo's own; what the person holds or sits, leans or rests on (a cup, a table, a chair) stays as a plain white or light grey prop, and everything else is left out. Optional extra details and resolution (2K by default), Nano Banana Pro by default; runs are saved in projects
- Fashion Item Extraction: a photo of a person in, a flat lay of their whole outfit out: every garment, the shoes as a pair, bag, hat, glasses and jewellery, each once, laid out from above on a plain light grey backdrop in soft studio light, with no person and no text. Optional extra details, shape (2:3, 3:4 or 1:1) and resolution (2K by default), Nano Banana Pro by default; runs are saved in projects
- Projects for the AI image tools (Prompt to Image, Photo Remix, Character Create, Fashion Item Extraction, Clone Pose): every run is saved in this browser (IndexedDB), with its result images, reference images, prompt and settings, and comes back after a reload. The first run of a tool starts a project named after it; a project bar above the tool picks another project, starts a new one, renames, exports or deletes it, and the open project is in the address (`?project=…`). Reuse puts a saved run back in the form to keep working on it. A run cut off by a reload shows as interrupted. Images are stored as they came from fal, not re-encoded
- Projects page (`/projects`, folder button in the header): every saved project as a card with a cover, its tool, runs, images, size and last edit; filter by tool, search by name, open, export or delete
- Export and import: a project as one `.webmedia.zip` file (`project.json` and the images), to back it up or move it to another browser or device. Importing adds it as a new project
- Settings, Storage: space used against what the browser allows, whether the browser may clear saved projects when the disk runs low (with Ask to keep), and Delete all projects. Saving a first project asks the browser to keep the data

- Character Create, Setting (optional): a photo of a place replaces the grey studio; the person is put into it in its light, at the right scale, with a contact shadow, leaving out any people in the photo
- Character Create, Objects (optional, up to 6): photos of things to put in the picture (a car, a motorbike, a guitar, a pet), copied as they are at their real size next to the person. Each has an editable @tag; typing @ in the description offers them (arrows, Enter or Tab), tag chips insert one at the caret, and "sitting on @vespa" reaches the model as "sitting on the vespa (image 3)". Renaming a tag renames it in the description, and an unknown @tag is flagged. Reuse puts the setting and objects back with their tags
- Character Create, Pose and Expression (optional): pick one from a grid of the reference sheets (white mannequins, separate lists for women and men: Standing, Playful, Chair, Seated and Floor poses, three expression sets, 15 each); the image goes to the model, which copies the pose or the face onto the person. × clears it, and the picture is made as before. The framing decides how much of a pose shows, a seated or floor pose in full body gets a squarer picture, and the view dial turns the person from the pose image's angle. `scripts/slice-character-sheets.mjs` cuts the sheets into `public/character-refs`
- Character Create, Custom poses and expressions: a Custom tab in both grids for your own images (files, drop or paste), a list per gender kept in this browser, renamed in place, deleted with a confirmation; a custom pose says whether it is standing, on a chair, on a seat or on the floor. Only the pose or the expression is copied, not the person in the image. Runs keep their custom images, and Reuse restores one deleted since

### Changed

- Projects keep the whole form of the AI image tools, not only the runs: every image, option and line of text is saved to the open project as it changes, and opening the project, coming back to the tool or reloading puts it back as it was left. Older projects open with their newest run's form, and New starts from an empty form with every input at its default. Exports carry the form. A refined Character Create run keeps the outfit, setting, objects and custom pose or face of the run it refined, so Reuse brings them back

- Character Create follows a picked pose and expression more closely: every one of the 150 poses and 90 faces is described in words, part by part (hips, weight leg, each leg and foot; eyebrows, lids, gaze, mouth, teeth), with the image winning where they differ. The expression is placed right after the identity and kept at full strength, not softened

- Character Create: the expression chips are replaced by the Expression picker. Tearful smile and Silent tears, which the sheets have no face for, stay in its In words tab; runs saved with another chip still reuse it
- Remove and Clear all on AI results delete the runs from their project, and ask first
- Each model sends as many reference images as fal documents for it (14 for Nano Banana Pro, 10 for Seedream 4.5, 4 for FLUX.2 Turbo and Standard, and 4 for Nano Banana and FLUX.2 Pro, which state none) instead of 4 for all. Character Create stops a run with more images than its model takes, with a note, instead of fal dropping some

### Fixed

- Character Create: a pose whose mannequin hides an arm in front of its body (back view, peace sign) could give the person a third arm; the cell's description was wrong and is corrected, the prompt now asks for exactly two arms and hands, and a bag from the outfit photo goes only in a free hand
- Character Create: posed people went barefoot like the mannequins, and bent or tucked legs (a jump) came out short with the skirt dropping toward the knee; the person now wears the outfit's shoes in every pose, keeps full leg length and keeps the outfit's hem length

## 1.3.0 - 2026-12-20

### Added

- Video Editor Speed tab for video and audio clips: 0.25x to 4x on a slider (1x in the middle), one-click presets, an exact value and a Normal reset. The clip keeps the same part of its media, so it gets shorter or longer, and the clips after it on its channel move with its end; fades scale with it, keyframes stay on their frames, and the clip shows its speed on the timeline
- Duplicate channel: the copy button on a channel row (shown on hover) or Ctrl/⌘ Shift D copies the channel with all its clips right above it, named "copy", "copy 2"... and selected. A channel masked by the channel above (track matte) is copied together with its stencil, so the copy keeps its look
- Keep voice pitch (on by default): sound at another speed is time-stretched in a worker, so voices keep their pitch; off, it plays like a tape. Until the stretched sound is ready, and for sources longer than 30 minutes, the clip plays at tape speed. Export waits for it
- Character Create (Images, AI): a person on a grey studio backdrop, drawn to their height, age and gender. Optional character photo (face, hair, skin) and outfit photo; without an outfit they wear the QT studio set (white T-shirt with a big red QT, white shorts, white sneakers with a red QT; regular fit and knee-length under 18). Framing: Close-up (4:5), Half body (3:4) or Full body (9:16); a camera dial to drag around the person, seen from above, snapping to front, ¾, profile and back and stopping at any angle in between (arrow keys too); a Turnaround sheet with front, profile and back in one 16:9 image; 12 expressions; a description. Proportions follow the age: about 4.5 head lengths at 2, 6 at 8, 7 at 14 and 7.5 for adults, with shorter legs in children, nudged by how tall the person is for their age and gender (an unusual height is flagged). A mannequin photo, stretched band by band to these proportions, shows the body in the form and is sent to the model as a proportion guide for body shots. A result can become the character photo, to make other views and expressions with the same face. Starts at Female, 175 cm, 24 years, Close-up and 2K (the same price as HD on Nano Banana Pro, with more detail in the face). The prompt names a build from the height for the age (tall, average or petite), describes the anatomy in words and spells out the face and hair to copy from the character photo. Refine the body, on each result, runs the picture again with the body corrected toward the proportions and the face brought back to the character photo (one more run). The view prompt says which side of the body is nearer the camera, so ¾ and profile views are no longer mirrored; a side view is a true profile and goes without the front-facing mannequin guide. An outfit photo is copied garment by garment (layers, colour gradients, trims, embroidery, ribbons, sleeves, hem and train), worn as designed, ignoring any mannequin, hanger, text or watermark in it
- Photo Remix keeps the original face, skin and light of an outfit swap (always, when no new person or setting is added). The AI model redraws the whole photo, so the face and skin used to change; now a human parsing model (SegFormer, one-time 29 MB download, runs in the browser) finds the clothes and arms in the template and the result, and only those are laid over the template. Face, hair, skin, background and light stay the template's own pixels, and the result has the template's full size (up to 4096 px). Shoes, bags, belts, scarves, hats and glasses are taken only when the outfit photo shows them, and small clothes patches apart from the outfit (white socks read as pants) stay the template's. The model runs on the CPU: on WebGPU it found no clothes, and the whole AI picture came back

### Changed

- Photo Remix: the swap prompt asks the model not to retouch, reshape or beautify the person, to keep their makeup, skin tone, skin texture, hands and fingers, to change only the clothing, and to fit it with natural folds and shadows in the template's light
- Photo Remix: a height in Extra details (175cm, 1m75, 1.75m, 5'9") is sent as body proportions, which image models follow better than a number: the head-to-body ratio (about 7.5 heads at an average height, up to 8.25 for a tall person), leg length as a share of the height, landmarks in head lengths as on a fashion figure, shoulder width, and anatomical limits (no stretched legs, oversized head or exaggerated waist). The gender is used when the details say it (nữ, woman, man...). The body is redrawn, so an outfit swap with a height does not keep the template's pixels; a line under the details shows what is sent
- Model dropdown in Prompt to Image and Photo Remix: Nano Banana Pro (the default, recommended for quality and likeness), Nano Banana, FLUX.2 Pro, FLUX.2, FLUX.2 Turbo and Seedream 4.5, all on fal.ai. Each option shows its price for the run, and the price next to the button follows the chosen model (flat per image for Nano Banana and Seedream, 4K billed double; per megapixel for FLUX.2). Saved choices from the old FLUX.2-only list move to the recommended model once. Models that take only an aspect ratio are asked for the nearest one and their result is cropped to the exact size; Seedream is asked for at least its 2560×1440 minimum and scaled back down
- Split, trim, waveforms, film strips, keyframes and background-removal masks follow the clip speed

### Fixed

- Image viewer: panning a zoomed tall image reaches its bottom edge

## 1.2.0 - 2026-12-19

### Added

- Video Editor Adjust tab, the hand grade of a clip, run by the same shader in the Preview and the Export (Basic, then the Filter look, Curves, Wheels, HSL, LUT, vignette and grain):
  - Basic: Exposure, Contrast, Highlights, Shadows, Whites, Blacks; Temperature and Tint with a white balance eyedropper, Vibrance, Saturation; Clarity, Dehaze, Sharpen, Vignette, Grain. Colored tracks, a dot on changed values, double click resets, and every value takes keyframes (Shift+K keys them all)
  - Curves: RGB, Red, Green and Blue, up to 8 points on a monotone curve that never overshoots, over the frame's histogram; click to add, drag, double click to remove, arrow keys and In/Out fields; presets
  - HSL for 8 color bands, by color or by property, with an eyedropper that picks the band; greys are left alone
  - Color wheels for shadows, midtones and highlights, each with a brightness slider
  - LUT: load a 3D .cube file (up to 65³) and set its intensity; it stays on the device
  - Scopes: histogram with clipping warnings, waveform and vectorscope of the frame on screen
  - Auto (exposure, whites and blacks from the frame), Compare (drag the Before / After split on the Preview, or hold \\), Copy and Paste, Apply to channel, Save as look; each group can be switched off or reset on its own
- Video Editor adjustment layers: an Adjustment layer in the Effects library grades every channel below it while it lasts, with keyframes like a clip

- Settings page (gear in the header) with Appearance (Light, Dark, System) and AI Connect
- AI Connect for fal.ai: paste a key, test it for free, then it is saved in this browser only; masked key, Test connection, Replace key and Remove key. The page states that the key never leaves the browser except in requests to fal.ai
- fal.ai logo and balance in the header once connected, refreshed after each run and on focus (needs a key that can read billing)
- In-page image viewer for AI results, attached images and remix slots: wheel, pinch and double-click zoom, drag to move, arrows and thumbnails between images, download and Esc; the Download button on results is now an icon
- Every tool asks before leaving once you have done something in it: an in-app dialog for links (Stay is the default), the browser's warning on reload or close; pages left untouched change silently
- Photo Remix (`/tools/photo-remix`), an AI tool shown once fal.ai is connected: a template photo plus an optional person, outfit and setting to swap in, and extra details. Everything not swapped, including pose, expression, camera angle and light, comes from the template. A new setting runs in three steps (swap, cut-out with BiRefNet and composite in the browser, then a blend with FLUX.2 edit), so the template's person, pose and camera survive. The tool writes the prompts, keeps the template's shape at 1K, HD or 2K, and shows where each part of the result comes from
- Prompt to Image (`/tools/prompt-to-image`), the first AI image tool, shown only once fal.ai is connected:
  - Image size as aspect-ratio thumbnails with the price of each, TikTok 9:16 (1080×1920) by default, plus Full HD 16:9, four 2K sizes (longest side 2048) and fal's six presets
  - The form locks while a run is in progress; Generate shows "Sending…", then "Generating…"
  - FLUX.2 Turbo, Standard or Pro; 1 to 4 images; PNG or JPEG; seed
  - Price per image and per run from fal's estimator at the account's own prices, and a warning when the balance may not cover a run
  - Reference images: attach up to 4 (add, drop or paste) with a countdown, to edit or combine them through FLUX.2 edit; HEIC and AVIF work, images are scaled to 2048 px and sent without EXIF or GPS; a result can be attached again
  - Queue position, timer and Stop; download, open full size, or open the result in the Image Converter

- Installable app (PWA):
  - Manifest with icons (including a maskable icon for Android), theme colours and shortcuts to the main tools
  - Service worker: the whole app shell is cached at install, so every tool's page opens offline; ffmpeg cores and codec files are cached the first time a tool uses them
  - COOP/COEP headers added to cached responses, so threaded encoders (HEIC, AVIF) and the Vocal Isolator keep working offline
  - "Install app" button in the header, an offline-ready notice, and a Reload notice when a new version is ready
  - "Open with WebMedia" for images, videos and audio on desktop Chrome and Edge, and sharing files to the app on Android; an /open page picks the tool, or goes straight to it when only one fits
  - The installed app asks for persistent storage so cached cores and models are not evicted
- Files dropped on the home page, opened or shared reach converters and editors all at once, not only the first one

- Images category, with the Image Converter tool (`/tools/image-convert`):
  - Convert between JPEG, PNG, GIF, WebP, AVIF and HEIC/HEIF, many images at once, with a stop button and a zip download
  - JPEG can be saved as `.jpg` or `.jpeg`, HEIC as `.heic` or `.heif`
  - Reads HEIC/HEIF in every browser (libheif outside Safari) and AVIF on older browsers (libavif); the real format is read from the file's bytes
  - Each image shows a thumbnail, size, transparency and animation, the size of the result and the change in percent, and a preview
  - Quality (Small, Standard, High), and advanced max size (3840 to 1280 px, never upscales) and background colour for formats without transparency
  - Photos are turned upright from their EXIF orientation; metadata such as GPS location is not copied
  - HEIC is encoded with libx265 in the multi-threaded ffmpeg core and packed into a HEIF file by the app
- `ffmpegThreadedEngine`: a second ffmpeg instance on `@ffmpeg/core-mt`, loaded only when used
- Home page: drop an image to see the image tools; HEIC and AVIF files without a MIME type are recognised by their extension

- Video Converter tool (`/tools/video-convert`):
  - Convert between MP4, MOV, MKV, WebM, AVI and WMV, many files at once, with a stop button and a zip download
  - Fast copy: streams the target container already takes are copied, not re-encoded, so MOV to MP4 or MP4 to MKV takes seconds and loses no quality; a failed copy falls back to a re-encode
  - Each file shows a poster frame, duration, codecs and resolution, and whether it will be copied or re-encoded
  - Quality (Small, Standard, High), H.264 or ProRes 422 for MOV, and advanced mode, resolution (1080p, 720p, 480p) and audio (keep or remove)
  - Preview of MP4, WebM and H.264 MOV results in the page
  - Clear errors for AV1 videos, which the ffmpeg.wasm core can only repackage

### Changed

- Video Editor Filter tab keeps the 30 looks and their intensity; its four manual sliders moved to Adjust, which has a link from there
- Home page and header list the categories as Images, Audio, Video
- The theme switch moved from the header into Settings
- The footer now says AI tools run on fal.ai
- Video Editor works like a desktop app: it fills the screen below the header, edge to edge, without the page title, so the Preview and the Timeline fit on one screen (from 1366×768)
- Video Editor panes can be resized: drag the bars between Library, Preview and Inspector, and above the Timeline (arrow keys and Home/End too, double click resets). Sizes are kept between visits; the Inspector starts at 680 px and gives way on narrow screens so the Preview keeps 320 px
- Video Editor is denser: 32 px buttons (40 px on touch screens), lower channel rows (52, 40 and 36 px) and a narrower channel column, one-row Inspector tabs that drop their labels when narrow, one-row sliders, and thumbnails that fill a wider Library
- Video Editor shortcuts and mouse hints moved from the Timeline into a Shortcuts button

## 1.1.0 - 2026-12-17

### Added

- Video Editor keyframes:
  - Animate position, scale, rotation and opacity, and a shape mask's center, size, rotation, feather, roundness and expand
  - A diamond by each value adds or removes its keyframe at the playhead; once a value has keyframes, changing it adds one
  - Keyframes bar in the Transform and Mask tabs: previous/next keyframe, add or remove all at the playhead (Shift+K), easing (Linear, Smooth, Ease in, Ease out, Hold), delete and clear
  - Diamonds on the selected clip in the timeline: click to go to a keyframe, drag to move it (snaps to the playhead), Alt+click to delete
  - Dragging the clip or its mask on the preview keyframes the change; a dashed motion path shows where an animated clip goes
  - Keyframes stay on the same picture when a clip is split or trimmed, and render the same in the preview and the export
- Video Editor pen mask:
  - Pen shape in the Mask tab: click on the preview to place points, drag for curves, click the first point or press Enter to close
  - Drag points, handles (Alt moves one side) or the whole outline; click a line to add a point; double click a point for a curve or a corner; Delete removes a point
  - Feather, expand and invert as for the other shapes; the outline itself can be keyframed and morphs between keyframes with the same number of points
- Video Editor masks and blend modes:
  - Mask tab with four kinds: None, Shape, Image/Video and Channel above
  - Shape masks: Rectangle, Rounded, Ellipse, Line, Mirror, Heart, Star and Polygon, with feather, roundness, points, expand, size, rotation and invert
  - Shape masks are edited on the preview: drag to move, corners to resize (Shift keeps the ratio), the top knob to rotate, the ring to soften the edge, double click to invert
  - Image or video masks from the Media bin, by luma or alpha, with fill/fit/stretch, play/loop/freeze timing and contrast
  - Track matte: the channel above becomes a hidden stencil (marked "Matte" on its label); "Fill with video below" in the Text tab shows a video only through the letters
  - 16 blend modes (Darken, Lighten, Contrast, Difference and Color groups) in an "Opacity & blend" section, previewed live on hover, with "Apply to channel"
  - Timeline badges for a clip's blend mode and mask
- Video Editor text and captions:
  - Text library tab with 19 style presets (titles, captions, social, lower thirds, Typewriter, Word by word), live hover preview and saved styles
  - Add text at the playhead (T), drag a style onto the timeline, type directly on the preview
  - Text tab (font, weight, size, spacing, alignment, case, fill, outline, shadow, background box, eyedropper) and Animate tab (in/out animations with adjustable duration)
  - Captions: import SRT/VTT, export SRT, and an option to save subtitles with the video export
  - AI auto captions with Whisper Base or Small, in a worker; the model is downloaded once with consent, pinned by revision and SHA-256, and cached
- Video Editor background removal ("Remove BG" tab for video and image clips):
  - Green screen: chroma key on the GPU with soft edge and spill removal, auto detection of the screen color, Green/Blue presets and an eyedropper with a loupe
  - AI: MODNet portrait matting in a worker (WebGPU or WASM); the 26 MB model is downloaded once with consent, SHA-256 verified and cached
  - Preview views (Result, Matte, Original), transparency checkerboard, apply to every clip of the same media, add a background on a new channel
- Video Editor tool (`/tools/video-edit`):
  - Media bin for video, image and audio, with audio and frame extraction from a video
  - Timeline with channels (show, mute, color, reorder), snapping, zoom, overview bar; drag a clip off its channel to make a new one
  - WebGL2 preview with free transform, 30 color filters and 30 transitions with adjustable duration and easing
  - Per-clip and per-channel audio through the Audio Editor engine
  - Project settings (aspect ratio, HD or Full HD, fps, background, audio) and MP4 export (WebCodecs H.264, muxed with ffmpeg.wasm)
- Themed scrollbars: slim, in the app's purple gradient, light and dark
- Video Editor effects (31 effects in 6 groups: Camera, Retro, Glitch, Light, Stylize, Particles):
  - Effects library tab next to Media, with search, group chips and tiles that play the effect on hover; hovering also tries the effect live on the preview
  - Effect channels work as adjustment layers: an effect segment changes every channel below it, and does not lengthen the project
  - Drag an effect onto an effect channel, onto a row edge for a new effect channel, or press + to add it at the playhead
  - Clip effects: drop an effect on a clip ("This clip only") to change that clip alone, up to 3 stacked per clip, with on/off and reorder, and "Use these effects on every clip of the channel"
  - Effects tab in the Inspector: intensity, speed, each effect's own settings, fade in/out, shuffle variation and reset
  - Effects render on the GPU (WebGL2) in the preview and in the export
- Video Extract tool (`/tools/video-extract`):
  - Pulls the soundtrack and the frames out of a video, with a video preview kept in sync with the frame grid
  - Three frame modes: keyframes (default, fast), scene changes, or every N seconds
  - Frames are extracted chunk by chunk, so the grid fills in while ffmpeg runs; cancel keeps the frames already extracted
  - Near-duplicate frames are hidden with a dHash, with a count of hidden frames
  - Multi-select frames (click, Shift+click, ⌘A), lightbox view, thumbnail sizes S/M/L
  - Save frames as JPG, PNG or WebP, one image directly or several as a zip
  - Save audio as the original stream (no re-encode) or as MP3, WAV, FLAC; open it in the Audio Editor
- Audio Editor tool (`/tools/audio-edit`):
  - Multitrack editor: tracks with volume, pan, mute and solo
  - Clips move across tracks and can be split, trimmed, faded, gain adjusted and duplicated; delete removes a clip for good (optional ripple)
  - Undo/redo, snapping, zoom
  - Web Audio playback with a level meter
  - Export renders offline to MP3, M4A, WAV or FLAC, with sample rate, channels and normalize options
  - Accepts videos: their audio track is extracted with ffmpeg first
- "Add to editor" button on the results of the Audio Converter, Audio Splitter and Vocal Isolator, opening them as new tracks in the Audio Editor
- Vocal Isolator tool (`/tools/vocal-isolator`):
  - Splits a song or video into Vocals and Music tracks, each with play, duration, a seekable waveform and Download
  - AI engine (HT-Demucs v4, onnxruntime-web, WebGPU or multi-threaded WASM) and Fast engine (center extraction, no download needed)
  - 166 MB AI model downloaded once with the user's consent: progress, speed, time remaining, Cancel, Skip; SHA-256 verified, stored in Cache Storage, deletable
  - Two model sources: self-hosted on the site, with automatic fallback to the Hugging Face CDN when the site does not have it
  - Settings for Quality, Music track (Instruments or Mix − vocals), and Strength and frequency band for Fast
  - Step-by-step progress, time remaining, Stop button
  - Export as MP3/M4A/WAV/FLAC, download each track or both as a zip
  - Key detection (major/minor, confidence, alternative key) and vocal range shown on a piano keyboard
- `pnpm models` command downloads the AI model into `public/models`
- Audio Splitter tool (`/tools/audio-split`):
  - Accepts audio or video, extracts audio from video automatically (stream copy when possible, otherwise FLAC)
  - CapCut-style timeline: each part is a selectable clip, handles on both ends adjust the cut points, zoom up to 32x
  - Split at the playhead (S), delete/restore clip (Del), split evenly into N clips, Reset to a single clip, undo/redo (⌘Z, ⌘⇧Z)
  - Snap: the playhead snaps to cut points and the start/end of the file, clip handles snap to the playhead; toggle with the magnet button (N), hold Alt to bypass
  - Cut a range: enter Start/End or take them from the playhead, press Apply to cut and select the clip in between
  - Quick range length (15s to 60s or Custom): End = Start + length, kept when Start changes and across repeated Applies
  - Preview each clip, export clip by clip, download individually or as a zip
  - "Original" export with no re-encode for MP3/AAC, lossless and sample accurate for WAV/FLAC/ALAC
- Engine: mounts files (WORKERFS) instead of copying them, `inspect()` reads stream info, recovers automatically when ffmpeg.wasm crashes
- Audio Converter waveform: hover to see the time, click to play from that point, drag to seek

### Changed

- Drag and drop now lands on the blocks of the page (drop areas, file card, file list, editor tracks and new-track zone) instead of a full-page overlay; drops elsewhere are refused

### Fixed

- Waveforms of long files are no longer fully decoded in the browser (avoids using gigabytes of memory)

## 1.0.0 - 2026-12-16

### Added

- Audio Converter tool (`/tools/audio-convert`):
  - Converts between MP3, M4A (AAC or ALAC), WAV (16, 24, 32-bit float) and FLAC (16, 24-bit)
  - Many files at once: pick files, drag and drop, or drop anywhere on the page
  - Each file has a play button, its duration and a click-to-seek waveform
  - Converts the whole list with per-file progress and a stop button
  - Each file's Download button is enabled only after it is converted, download everything as a zip
  - Quality levels with plain names, estimated output size, a warning when converting from lossy to lossless
  - Advanced options: sample rate, channels; settings are remembered for next time
- Purple creator UI: dark theme by default, aurora background, frosted glass, rotating gradient borders, glowing buttons
- Footer with author info and version number (read from `package.json`)
- Vitest with tests for the convert, zip and waveform logic
- README, TODO and CHANGELOG

### Fixed

- Cancelling a job now fully stops ffmpeg: previously the worker kept encoding
- Reusing the same input data for several jobs no longer fails with a detached buffer error

## 0.1.0 - 2026-12-16

### Added

- Project scaffold: Vite 8, React 19, TypeScript, React Router, `@/` alias
- Tailwind CSS v4, light, dark and system themes, no flash on page load
- Biome for lint, format, import and Tailwind class sorting, VS Code settings
- WebAssembly layer (`src/wasm`):
  - Shared ffmpeg.wasm engine: lazy load, job queue, progress, cancellation, temp file cleanup
  - `useFFmpeg()` hook
  - Browser capability detection (WASM, SharedArrayBuffer, WebCodecs, core count)
- COOP/COEP headers for dev, preview and static hosting (`public/_headers`)
- Tool registry: types, Audio and Video categories, search, MIME filtering
- Home page:
  - Hero with a file drop zone that detects audio or video and highlights the matching category
  - Audio and Video blocks with a placeholder when no tools exist yet
  - Tool search box, shown once tools exist
- Tool page `/tools/:slug` (lazy loaded) and 404 page
