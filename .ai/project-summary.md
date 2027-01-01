# Project summary

Last true on **2026-12-25**.

## What it is

Cutting Boards designs a cutting board before any wood is cut: pick a pattern and a size, and it
draws every stage of the build in 3D and writes the cut list and the instructions. It is an
Electron desktop app and, from the same code, a web page at <https://boards.longshotsw.com>.
`readme.md` has the directions for using it and the description of how it models wood.

## Where it stands

- `main` is at **0.28.1** (2026-12-25: pull requests 42 and 44 are merged, the side detail and
  the inlay piece drawn over the piece it is set into). The branch `ui/wizard-band-and-inlay`
  adds the accent band board to the wizard and the Target board tile (`bandBoard`, `BandChoice`
  and `Offer.asks` in `presets.ts`; the wizard asks for its three woods and a drawing when it is
  picked): a `ui:` change, so 0.29.0, which `package.json` says (2026-12-25). Its woods are
  picked from the built-in woods only, and the wood-on-hand way into the wizard does not offer it.
  The same branch (2026-12-28) stops calling wood thicker than any ticked lumber a dead end: its
  strips are ripped as wide as the wood is thick from lumber that mills to their width and turned
  on edge (`lumberFor`'s `widest` and `BuyLine.how` `'turned'` in `buylist.ts`).
  The branch `ui/open-menu-recent` (2026-12-28, cut from that one and from `docs/designs-folder`,
  which puts the boards built so far in `designs/`) makes Open a menu (`ui/Menu.tsx`: arrow keys,
  a submenu, Escape, a press outside). On the desktop it holds Open…, Recent (the ten boards last
  opened or saved, kept by the desktop program in `recent.json`; a ✕ takes one off the list and
  never deletes a file) and Show this board's folder; the app no longer lists a designs folder.
  And a board's file changed by another program is noticed when the window is come back to, at
  the start, and before Save (`checkFile` in `App.tsx`, `stampOf` and `SavedAs.seen`/`clean` in
  `storage.ts`, `designs:readAt` in `electron/main.cts`). A `ui:` change: 0.30.0, which
  `package.json` says. Left as they were: the bridge's `list`/`read`/`write`/`remove`/`pathOf`/`dir`,
  which only the app's self test now uses, and New, Add step and Export, which close as menus
  do but are not yet worked by the arrow keys.
  The same branch (2026-12-28) lets Boards be more than one on a board that is one glue-up
  (`canSplit` and `splitOf` in `pipeline.ts`, the `divide` action in `actions.ts`): the
  strips are that much longer, the last step ends with **Cut the panel into boards**, and the
  finishing is written for one board and done on each, its wood counted once for each. Not
  done: a different inlay on each board, and the other boards drawn beside the one shown.
  Before that, `main` was at 0.27.0 (pull requests 37 to 41 are merged; 40 attached a face of the board
  once, cut a trial half as deep with its fit cut in the step, and said how fast BenchPilot
  feeds). Pull request 41, merged on 2026-12-24, gives
  a juice groove one margin on all four sides, takes the groove out of the pockets' run, and
  flows the printed steps round their pictures with the Origin's screens at the head of each:
  it also takes the as-built sizes when their field is left, writes the sizes of the board and the
  groove round the plan that places an inlay, anchors a drawing to the groove or the edges, has
  Save write the Origin's files beside the board, and keeps a reopened board's file.
  A `model:` or `ui:` change is a minor one; the workflow works the number out from the last tag.
  The branch `model/side-handles-and-sheet-pan-space` adds the side detail and a juice groove
  left off over a sheet pan's space (below): its merge would release 0.28.0, which
  `package.json` said (2026-12-25). The branch `view/inlay-piece-inside-another` is cut from
  it and draws an inlay piece set into another piece above it in the 3D view (`depthsOf` in
  `bitfit.ts`), where both were drawn at one height and showed through each other: a `fix:`,
  so 0.28.1 once the other is merged, which `package.json` says (2026-12-25). Not done: the
  steps still cut every pocket in one round, and a pocket inside another piece wants a second
  round after that piece is glued in and flush. On Electron 45. 939 tests (`npm test`) and
  126 checks of the real window (`npm run smoke`) pass (2027-01-01).
  Also in the working tree, to go out on a branch of its own as a `fix:` (issue 48): on a phone the About box at a first visit had its
  tick and OK under the browser's bars, since it was sized by `100vh`; boxes are now sized by `100dvh`, and a box taller than the
  screen scrolls (`.modal-back`, `.modal.about` in `styles.css`).
  The branch `ui/inlay-outline` (2027-01-01, not yet committed: a change to the window waits for the owner to look) gives an inlay
  piece a line of another wood round its outside (`InlayShape.outline`). The piece stays as drawn and the pocket grows by the line's
  width, as the owner asked: `outlined` in `bitfit.ts` gives the bigger pocket and the band; `Placed.d` is then the pocket, and
  `piecesOf` in `inlay.ts` gives the band and the piece as the two pieces cut. Setting a line in the editor moves the drawing to keep
  its distance from the groove or the edges (`withOutlineHeld`), which the owner also asked for. With `outline.inside` (Interior
  outline) each opening of the piece is lined too, or filled when nothing of the board would be left in it (`Outlined.inner`).
  The same branch adds birdseye maple to the woods and lists woods by name (`byName` in `species.ts`; `BUILTIN_SPECIES` keeps its own order).
  Also there (2027-01-01, as the owner asked): one picker for every place a wood is chosen (`WoodPicker` in `inputs.tsx`, a button and a
  list to search), more board woods, and woods not for boards listed apart with a reason (`Species.avoid`, `woodsFound` in `species.ts`).
  The reasons were checked on 2027-01-01 against the Wood Database (hardness and pores of each wood, its chart of allergies) and a few
  guides: zebrawood and mahogany went back among the board woods, sycamore came out, chestnut is "too soft", "allergen" is "strong sensitizer".
  one path with its opening in the pieces file: the Origin cuts "Outside" of a filled shape on both its edges, by a Shaper employee's
  account on their forum, which has not been tried here, so the step tells the person to look at the cut line first.
  A `ui:` change: 0.31.0, which `package.json` says.
- A side detail (`Finish.sides`; `'sides'` is the first of `TOUCH_ORDER`, and it is off in a new
  design and in one saved before there was one) is, for each of the four sides (`each`), nothing,
  a handle or a space for a sheet pan cut into the side at the bottom: the owner asked for a choice a side,
  with a handle picked for the side across too (`withSide`). `sidePlans` in
  `src/model/finish.ts` works the cuts out from the board in the order they are made, with why
  for each that does not fit, and `finishPanel` cuts them (`sideRegion`; `upTo` for the pictures
  between). `sideStages` in `src/model/shaper.ts` writes the steps: two for each cut, the
  board stood up with that side up, and the cut made from its file. On a Workstation the board
  stands against its stops, the Vertical Alignment Pins on the left of the Clamping Face and the
  Support Bar, which the owner asked for on 2026-12-25: one scan and one grid, made for the
  first cut; a second handle cut from the outline placed for the first; another file placed on
  the same grid; and a longer side shown to the Origin with "Add to Scan". What the screen shows
  as cut is erased before each cut after the first. On a bench each side is scanned afresh.
  A space is cut on edge unless the card's "Cut the space" has it face down (`Finish.sides.panFace`),
  and on a Workstation a side longer than 422 mm (`STAND_MOST` in `tools.ts`, the owner's figure,
  given on 2026-12-25) cannot be stood up: a space under it is cut face down whatever was picked
  (`cutThroughFace`), through the bottom face with the board attached as for any face cut
  (`panLies`, `panFaceFile`), and a handle in it is left off. Every side file carries the
  depth of its cut, by hand as well as for BenchPilot, which the owner asked for. The owner's
  Origin would not go the 31.8 mm of a space cut face down with the 1/2″ groove bit: it said
  "Cut depth is too large; defaulting to maximum cut depth" and set 17.4 mm (2026-12-25). The
  app does not know how deep an Origin reaches with a bit, so it refuses nothing: every step
  that cuts a side says to cut nothing on that message (`originReaches`), and has a hint
  (`DEPTH_REACH`). A figure of the bit's reach in Tools would let the card refuse the cut. By
  hand a side's "Pocket" passes end with an "Inside" cut to the line (`cutting`), since the
  Origin holds a pocket a quarter of the bit's width off it (Shaper's "Pocketing Procedure");
  in Pilot Mode none follows ("Pocket Cuts on BenchPilot"). The owner's screen showed a hatched
  band inside the line during a Pilot run (2026-12-25): what it means is not in Shaper's pages.
  A space is drawn the width of its bit past the edge it runs out through (`panPast`), on edge
  and face down, and its file placed that far beyond the zero (`placeFile`): closed at the
  edge it left the bit's round in each corner and a tapered skin, and the owner cut it again at
  an offset of −2.3 mm to get the square entry wanted (2026-12-25). A review of the side detail
  (2026-12-25) left these unchecked, none of them written yet: an inlay's pocket over a space or
  a handle (nothing compares the two cuts), a foot under the mouth of a space (`feet` are placed
  without regard to it), the reach of a stood-up cut with BenchPilot's limits measured (it is
  rated as if the board could go anywhere), an edge detail's step still saying "all the way
  round" along a space cut before it, and a groove's gap outliving a space that is later refused. The
  handles come first and then the spaces, the owner's order. A space is cut through its side
  and not through the bottom face, which the owner corrected on 2026-12-25: so cut it is only
  as deep as it goes into the side, and the board stands with its top face against the
  Workstation and its bottom face toward the person, where the bit runs out. `sidesFilesFor`
  gives the Origin's files for the board as measured, each a side seen square on: a handle's
  for the ends and one for the edges, and the same of the spaces. BenchPilot cuts them unless
  `PilotSetup.sides` is false, which only the tick on the card sets. Shaper says the Workstation's Clamping Face holds a board on end and gives no
  method for it: the steps that stand the board up and set its grid are written by analogy
  with a board lying flat. That the left pins are the ones to use is this project's choice, made
  so that the grid's zero is at the pins: the owner did not say which side. The steps as they
  are written have not been tried at a bench.
- A sheet pan's space is cut with the bit its cut is told (`Finish.sides.bit`, which the
  pipeline's `sidesGiven` gives from the person's `panBit`: the Origin's clearing bit, or the
  juice groove's round-bottomed one, the owner's two). `sideRegion` cuts it as one convex
  region, the two upper corners seen on the side rounded to the bit's radius and, for a
  round-bottomed bit, a cove where the back of the space meets its walls; the file's corners and the bit the step fits come
  from the plan (`SidePlan.pan.bit` and `round`). It is 1/2″ deep into the side unless more is typed (the
  owner: a full inch adds nothing) and 3/16″ higher than the pan typed (`PAN_CLEAR`, checked
  against one maker's pan listed as 13″ × 9.6″ × 1.1″, the page in `SOURCES`). Nobody has cut
  one at a bench.
- A juice groove can be left off over a sheet pan's space (`Finish.groove.forPan`, the
  person's; the pipeline's `pansOf` hands the groove's cut the side detail as `pans`, and
  `finishPanel` makes each space a gap, `GroovePath.gaps`). The owner's rule is that a space
  takes away the groove over it and nothing more, so the groove still turns every corner and
  stops in a round end either side of the space. `src/model/groove.ts` works everything out
  from the path: the runs, the corners, the round ends, the open lines the bit follows
  (`grooveChains`), what is cut of the face and what is left. The runs are cut in the order
  edge A, edge B, end A, end B, which the golden snapshots depend on. A groove with a gap is
  always the Origin's from a file (`grooveBroken`, in `originFilesOf` and `grooveStages`),
  each line followed from end to end with its passes set by hand, AutoPass being used only for
  a line that closes. A router's step has the stops marked on the board (`grooveStopWords`).
- The movie of a build is laid out in `src/model/movie.ts` as shots (`shotsOf`): the stage on
  screen, the words beside it fitted to the panel (`pagesOf`, with a measure of text passed in so
  the model draws nothing), and how long each lasts at a pace (`PACES`: Play speed, the default,
  is `PLAY_STEP`, which Play under the board uses too). `src/view/movie.ts` records it as it
  plays: a second `BoardScene` at a fixed size, out of the page, is copied into each frame
  (`onDraw`) beside the words, and the browser's `MediaRecorder` keeps the frames, MP4 first
  (`MOVIE_TYPES`). `src/ui/MovieDialog.tsx` asks the pace, shows the frames, and offers the file
  as a link. Recording is in real time: faster would need an encoder and a file writer of our own.
  `movie=check` in the address makes every shot a fraction of a second (`CHECK_PACE`), for the
  window checks only.
- The About box (`src/ui/About.tsx`, its words in `src/model/safety.ts`) holds shop safety and
  the terms of use under the credits: Norm Abram's words, quoted and not to be reworded, a line
  on hearing and dust protection after the quotation, and the terms the app is used on
  (`SAFETY_TERMS`: as it is with no warranty, at the person's own risk, the author not liable,
  no tool maker or person quoted speaking through it). The first time the app is opened the
  same box lies over it (`first`) until "Acknowledged" is ticked and OK pressed. That is
  remembered in storage: change `SAFETY_KEY` when the terms change, to put it up again. Opened
  from the toolbar the box also lists its sources (`SOURCES` in `src/model/sources.ts`): add a
  page there when a step or setting is taken from one. Its words scroll in `.about-body`; the
  title and the buttons do not. The
  code is under the MIT License (`LICENSE`, and `license` in `package.json`), chosen by the owner on 2026-12-21. A window the checks open has none (`boards.testRun`, set by `electron/main.cts` for a
  test run only) unless the check asks with `safety=ask`.
- A BenchPilot (epic #36) carries the Origin: it is kept with the Origin's setup
  (`ShaperSetup.pilot`, `PilotSetup` in `src/model/tools.ts`), not in the table of jobs, and
  `originFor(tools)` says which of the Origin's jobs it does (`OriginUse.byPilot`, `pilots`).
  `src/model/pilot.ts` says whether a cut is within reach (`pilotReach`: fits measured limits,
  check on tool, or out of reach) and plans a cut as the board lies (`pocketPlan`, `groovePlan`,
  `freeReach`); the steps (`inlayStages` and `grooveStages` in `shaper.ts`) and the picture on a
  card (`src/ui/PilotPlan.tsx`) are both made from that plan. Its files are separate and named
  for it (`pilotName`): pockets marked as pockets, pieces with no depth. The files for cutting by
  hand are byte for byte what they were. `fitToBit` marks each place the bit cannot follow an
  outline (`Fitted.marks`), which the placing window rings. Built for a Workstation. Not yet: the
  tape a bench-mounted BenchPilot needs, a two-bit pocket in Pilot Mode, anything tried on a real
  BenchPilot. The steps follow Shaper's pages as they were read on 2026-12-21: the spindle is
  switched on and off by hand, a path's cut type is set with the Origin over it, a path is chosen
  with "Edit Selection" and the green button, a cut on the line takes no offset
  (`OriginScreen.offset` is then "none"), and a file's depth is cut in place of the Origin's own.
  Those pages do not say what Pilot Mode does at a neck narrower than the bit, whether the
  preview shows how far BenchPilot can go, or how a rounded edge is probed: the steps have the
  reach tried by hand (`PILOT_TRAVEL`), the pockets looked at, and the probe lowered to the flat
  of a shaped edge (`shapedEdges`). With the Shelf Upgrade Kit ticked the work is levelled with
  the kit's leg (`kitShelf`, `levelAndScan`).
- What the review of pull request 37 changed in BenchPilot's model: a box of the limits or of
  the board's place is null until it is typed (`TypedLimits`, `measuring`), and a cut in the
  board fits only when all six are; `validPilot` keeps each saved figure that is a length from 0
  to 100 and drops the rest; the reach of the pockets counts the first fit run in (`fitOut`,
  `PilotReach.widen`); a place given for the board fits when typed back in either unit
  (`settable`); "Pass Depth" is a setting (`setting`), the bit's width unless a shallower pass is typed (`pilotPass`, `passFor`),
  and passes are counted from figures as entered (`filePasses`, `screenPasses`, with
  `OriginUse.metric` from `originFor(tools, board)`); every run is preceded by `PILOT_SECURE`
  and followed in its step by `pilotStopped`; an inlay with nothing cuttable has one step and no
  files. Shaper's pages, read again that day, do not name the control that stops a run.
- Every file the steps name for the Origin (`originFilesOf` in `src/model/pipeline.ts`: the inlay's,
  the side detail's and, when it is cut from a file, the juice groove's) is written beside the design by Save in the
  desktop app (`designs:writeBeside` in `electron/main.cts`, which writes only a drawing or a list,
  only beside a design the person chose a place for, and deletes nothing). A browser is given them
  as a zip under Export, where alone that item is.
- The design the app reopens at the start keeps the file it was saved to. The page says which file
  the open design has, or that it has none (`designs:keep` in `electron/main.cts`, which notes it
  only when it is a file the person chose); at the next start the desktop program hands that file
  back if it is still there (`designs:resume`, which takes no path from the page). The page keeps
  the name and a mark (`loadSavedAs` in `src/model/storage.ts`), and the file is handed back only
  under that mark: a copy of the app with its own designs cannot save over another copy's file.
  What the app started with is state (`started` in `src/App.tsx`), so hot reload does not lose it. A window check that starts the app more
  than once names the profile the runs share (`launch` in `scripts/smoke.mjs`).
- Save saves the design the screen shows: the length fields hand over text typed and not yet taken
  up (`takeUpTyping` in `src/ui/inputs.tsx`), which a field that waits to be left would otherwise
  still hold at Ctrl+S. A file for the Origin that could not be written is named, and word of
  anything that went wrong stays up longer than word that all went well.
- A drawing of an inlay can be anchored to the juice groove or to the board's edges
  (`InlayArt.anchor`), and carries how it is held (`InlayArt.held`: the nearer side and how far, or
  the middle). `withAnchors` in `src/model/pipeline.ts`, called where the app takes an edit
  (`setDesign`), runs the recipe once and has `anchored` in `src/model/inlay.ts` put a drawing the
  edit left alone where its hold says, and write the hold again for one the edit moved. The hold
  is kept through a groove that is for a moment not there. Its place is still `x` and `y`.
- Board feet are never converted (`showBoardFeet`). In print and in the preview the last row of a
  table does not start a page alone (`KEEPS` in `src/ui/paginate.ts`, and the print styles).
- An inlay's outlines are fitted to the Origin's small bit unless `Inlay.round` is false
  (`fitToBit` in `src/model/bitfit.ts`, which uses `clipper-lib`, the app's one new dependency):
  `placedShapes(inlay, size, bit)` gives them as cut, and the files, the steps and the view take them from it.
- The first finishing stage measures the glued board (`finish: 'built'`, `measureStage` in
  `pipeline.ts`). With an inlay, the stage that mills the inlay's wood is hoisted ahead of it,
  written for the wood as designed, so that the wood can be measured in the same step. The measuring
  stage has that wood beside the board (`Stage.beside`), as thick as it was measured. The stage
  carries `Stage.entered`: what was typed into the app and what follows, drawn under its actions.
  `Design.built.thickness` is the board's own thickness as measured, which the owner asked for
  on 2026-12-25 because a side detail's files are as wide as the board is thick: `asBuilt`
  stretches the board to it from the bottom face, and the stage asks for it to be measured only
  where a side detail has a side picked or a thickness was typed, so other boards' steps are as
  they were.
  `Inlay.test` ("Cut Test Pocket" on the card) adds the stages of a trial in scrap, titled
  "Test Inlay: …", before the stage that attaches the board: `inlayStages` writes the cut of the
  pockets once, for the board or the scrap (`Where`, which carries the depth). A trial is cut half as deep as the board's
  pockets (`testDepth`), in its file and in its steps, as the owner asked: it finds the offset, and the depth is not
  tried in scrap. The trial is two stages, as the owner asked and not one to an operation:
  "build the test pocket" (scrap fixed and scanned, file placed, pockets cut) and "verify the inlay
  fits", which tries the pieces and carries the cut that widens a tight pocket, an "Inside" cut at a small
  negative offset, with the Origin's screen for it (`Stage.screens`): the owner, at the bench, found the step
  without it unusable. After a trial the stage that inserts the inlay cuts the found offset before any piece is tried.
  Every run of BenchPilot's says how fast to feed (`pilotFeed` in `shaper.ts`) and gives a figure to start at
  (`feedStart`), which the owner asked for as an opinion to test and adjust: Shaper's one figure, for an Origin moved
  by hand (`FEED_BASE`), changed by rules of the app's own for the depth of the pass, a cut that only skims a wall, and
  woods harder than hard maple (`HARDER`). The step says it is the app's opinion. A trial is cut at the board's feed.
  The same figure is on the drawing of the run's settings (`OriginScreen.pilot.feed`, from `pilotScreen`), since the owner
  asked for what BenchPilot is set to beside what the Origin is. The pockets' run in a face that already has its groove has
  an action of its own that takes the groove's line out of the selection (`leaveOut`, from what is left in the workspace, `LeftIn`:
  a groove BenchPilot cut, one cut by hand, or, in the second face attached on a Workstation, what was drawn for the cut made in the first): the owner found it still selected
  at the bench, and was saved only by a first pass shallower than the groove.
  The board's stages go the same way, as the owner asked: a stage is something made, with one picture, and not one operation.
  Fixing the board down, scanning it and setting the grid are one stage (`attachBoard`; titled `ATTACH_TITLE` on a Workstation
  and `TAPE_TITLE` on a bench, with no "Inlay:" or "Juice groove:" in it: `Stage.finish` says whose it is). Placing the
  pockets file leads the first stage that cuts the board (`fromFile` in `inlayStages`), and trying the pieces, cutting a tight
  pocket wider and gluing them in are the one stage "Inlay: insert the inlay". A juice groove is an attaching stage and one
  stage that places its file, or draws its rectangle, and cuts (`grooveStages`).
  A face of the board is attached once for everything the Origin cuts in it, as the owner asked. `together` in `build`
  (`pipeline.ts`): with the groove the Origin's and in the top, the groove is cut in the inlay's attaching, just before the
  pockets, wherever its card is, and the finishing order is rewritten to that for every stage (`clearOf`). `grooveStages`
  is then given how the board lies (`on`), attaches nothing, leaves the board on, and draws its file and its BenchPilot
  plan turned when the inlay is cut turned (`grooveSvg`, `groovePlan`). How a board lies for its groove is one fact
  (`grooveLies` in `pilot.ts`) and the groove has one line (`grooveLine`), made in the board's own places and moved
  point by point to where the board lies: the file, the plan and its picture are that line, so a groove of any shape is
  the right way round in all three. A change to the groove's shape belongs in that one line. A cut in the other face
  is attached again; on a
  Workstation it is not scanned again but goes back to the first scan's workspace (`scannedFor`). Wood
  lying beside the board (`Stage.beside`) can carry what is cut in it (`Stage.besideCuts`: the
  pieces on their wood, the pockets in a trial's scrap and the pieces tried in them), which the view draws on its top
  (`buildCuts` in `scene.ts`, the cut round a piece from `band.ts`). The trial states no tolerance: it finds the offset that
  fits, from 0 outward by the fit step, and `fitAt` writes every fit offset as so many of the step
  as the Origin takes it (`fitOut`), so a metric Origin gets 0.03, 0.06, 0.09 mm. The Tools dialog
  writes the Origin's and BenchPilot's fields in the Origin's units (`unitsFor`), not the board's.
  `Tools.lumber` is how the buy list's boards are written (`write('lumber')`): the preferred way unless set.
  `ShaperSetup.pass` and `PilotSetup.pass` are null until one is typed: a pass is then as deep as its bit is wide
  (`passFor`), by hand and in Pilot Mode. BenchPilot's groove goes by `pilotPass` with the groove's own bit and no
  longer by `groovePass`, which is for a hand or AutoPass; `GROOVE_SCORCH` in `hints.ts` says what to change if a
  trial scorches. `unsaidPasses` in `tools.ts` takes the two old default depths (1/8″ and 0.1″) as
  unsaid in tools saved before this release. `OriginScreen.kind` names the bit of a cut, and
  `PassSettings` in `ui/OriginScreens.tsx` draws what is set for a cut's passes. `Design.built`
  is the length and width it was measured at: the finishing stages are
  then made from the board stretched to that size (`asBuilt`), and the recipe is left alone.
- A Shaper Origin inlay is a finishing step (`Finish.inlay`, in `finish.order`): SVG files are read
  as outlines in inches (`readSvg` in `src/model/svg.ts`, no browser needed), copied into the design
  and placed as whole drawings (`src/model/inlay.ts`), each outline with a wood. `src/model/shaper.ts`
  writes the stages (`inlayStages`, each with numbered `Stage.actions`) and the files for the tool
  (`shaperFiles`); the bits and settings are the shop's (`Tools.shaper`, `BEST_SHAPER`), passed to
  `run`. The view draws `Stage.inlay` on the top face (`buildInlay` in `scene.ts`); the pieces are
  not cut. `src/ui/InlayEditor.tsx` places drawings and sets woods; a right click on an outline, or the
  Delete key, deletes what is picked (`withoutShapes`) or gives it a wood. A drawing is placed
  by typing its distance from any edge, measured to its outlines as cut (`outlinesBox`, and
  `boxOf` in `svg.ts`, which is exact round a curve); lines to the four edges show the distances, and a drag lands on
  the rounding step from the nearer edges (`snappedMove`). A juice groove is drawn on that plan, and
  the distances start from its inside edge when it is in the top (`grooveFrame`). Drawings are added, replaced by a
  newer file (`withArtReplaced`) and removed in that window too; `src/ui/inlayFile.ts` reads one. The Origin is a tool in the
  list with the jobs `inlay` and `groove`; `originFor(tools)` says whether it cuts the juice groove,
  and then `grooveStages` writes the groove as an attaching and a cut from `Stage.groovePath`,
  with no template; a groove whose margin is taken from the pattern (`Finish.groove.align`) is cut from a file instead (`grooveFile`).
  A groove's margin is one distance on all four sides: the value typed, or from the pattern the
  side's own distance that sits evenly on the pattern on the most sides, then the one that leaves the groove clearest of the
  pattern's lines (`grooveClearance` in `finishPanel`), of those the board has room for all round, which the card says (`grooveMarginNote`),
  and the groove card's tick sets the tool (`withGrooveBy`). `ShaperSetup.workstation` swaps the taping for a Shaper Workstation. Each bit has
  a flute (`clearFlute`, `detailFlute`) that the steps name and follow, and a larger bit, the
  clearing bit or an optional `wideBit`, clears a pocket only where it reaches 80% of the outline
  (`clearingBit`, from `reachOf` and `leftOf` in `bitfit.ts`). Not yet: zoom in the
  editor, anything tried on a real Origin.
- Show step and Show finished on the toolbar: `viewFinished` in `App.tsx` holds the view on the
  last stage (`index`) while the step picked (`at`) still outlines its card and places a new step.
- A board can start as one wood, the base (`Layup.base`, `src/model/base.ts`): a row of places of
  one width, any of which can be given another wood or have stripes let into it (`withPlace`,
  `withStripeAdded`), in a mirror while it is symmetrical (`placesOf`). A width typed changes that
  strip alone (`withStripeWidth`); only the base wood gives way, and when the board is held at its
  size only the base wood is milled to fit, the other woods being marked locked (`stripsOf`). The
  strips of a place are milled together (`StripSpec.place`, `milledStrips`), places keep their
  distance from the middle when the count changes, and a base read from a file is made sound
  (`baseOf`, `mendedBase` in `storage.ts`). Rows are picked and dragged by their handles
  (`withStripsMoved`). The layup's strips are written from the base each time (`withBase`) and taken
  once; the fit counts places where it counts a pattern's repeats (`withRepeats` in `fit.ts`), and
  the strips run the long way. The Rip the strips card chooses it under Layout. Not yet: a starter
  design for it in the New list.
- The Tools dialog (epic #25, first part): the shop's tools and how each is read, kept on the machine
  and not in a design (`src/model/tools.ts`, `loadTools` in `storage.ts`). Each stage carries its
  job (`Stage.job`, set in `act`), and the instructions write each size for that job's tool
  (`showStep`, `showMilled`). The Make flat card and the finishing cards are typed in their tool's units.
  Not yet: kerf by saw, the other fields typed in a tool's units, tools named in steps.
- The flatten step is called Make flat (its type is still `flatten`, as saved designs say); it is
  one of two jobs by the panel's grain (`flatten`, or `flattenAcross` for end grain and mixed grain,
  `mixedGrain` in `actions.ts`), and its card leads with "Plane to" or "Sand to". A chamfer can be
  cut at the table saw (`by: 'saw'`, the rip job), and sanding names its grits (`GRITS`). The
  finishing steps are done in `finish.order` (`orderOf`, `moved` in `finish.ts`): corners before
  edges. The steps before finishing can no longer be moved, only added and removed: their order is
  the board. The finishing steps are Corner detail, Bottom edge detail and Top edge detail: an edge
  is a roundover or a chamfer (`profile`), and the corners take a corner radius jig by its R mark
  (`corners.by`, `jigMark` in `src/model/finish.ts`).
- A design is saved and shared as a `.board` file (`BOARD_FILE` in `src/model/storage.ts`, `SUFFIX` in
  `electron/main.cts`); `.board.json`, its ending before 0.14, is still listed and opened, and saving replaces it.
- On the desktop, Save as and Open are the system's boxes (`pickSave`, `pickOpen` in
  `electron/main.cts`); the page may write only a path one of them gave (`chosen`), and a test run
  answers them without showing a box. `savedPath` in `App.tsx` is the open design's file.
- A chess board (a design with `Design.counts`) always has square squares and is as many squares
  wide as it is long; its Squares tile sets the square, and its Length and Width follow
  (`squareOf`, `withSquare`, `squareTarget` in `src/model/fit.ts`).
- `Design.batch` makes several boards from the first glue-up, with spare slices and spare
  strips: longer stock, a "Pick the slices" stage after the first cross cut, and wood counted
  for every board (`batchOf`, `spareStrips` in `src/model/pipeline.ts`). Only recipes whose one
  panel is cross cut square take more boards and spare slices, and a batch whose strips
  would be over 12 feet is not made: the first step warns of it (`batchProblem`).
- The Instructions panel and the print sheet are the same thing (`sheetBody` in `src/App.tsx`);
  the toolbar's Buy list, Step pictures and Piece tables buttons set what is on it. Printed
  pages and the PDF say "Page n of m" at the foot (the `@page` rule in `src/styles.css`).
  The print preview lays the sheet out as those pages (`src/ui/paginate.ts`), by the same rules
  as the print styles: the two lists of what is never split must be changed together.
- No board has been built in wood from its instructions yet. Until one has, the recipes are
  checked by geometry and by reading, not at the bench.
- Twelve designs in three levels: single wood, stripes, stripes in a border, checkered squares,
  chess board (beginner); brick, grid, bordered brick, chevron (intermediate); double border, basket weave, 3D board
  (advanced). **New → Custom** starts from the strips alone, and every design can be rebuilt that
  way (`src/model/custom.test.ts`).
- A board can be started from the wood on hand (`src/model/stock.ts`, the wizard's first page):
  rough boards are listed, each design is fitted at the biggest usual size the wood allows, and
  the cut list says how each rough board is broken down. A thick plank is resawn, with the
  strips made up to 1/4″ thinner where that lets it be (`Defaults.ResawGive`), and resawing and
  planing to thickness are the first stages of the recipe (`withPrep`). A board started from a
  size has a buy list in its cut list instead (`src/model/buylist.ts`). Epic: issue 20. Not yet
  done: cross cuts and rips of the rough boards as steps of the recipe, more than one first
  glue-up, a search over every size.
- A design is a list of steps, each carried out by primitive actions (`src/model/actions.ts`),
  with one stage per operation at the bench (`src/model/pipeline.ts`). End or edge grain is a
  switch on the open board (`src/model/grain.ts`). The 3D board has a recipe for each grain
  (`src/model/blocks.ts`, `src/model/blocksFlat.ts`).
- Units, rounding, saw kerf and the thinnest strip are settings of the design; the board drawn is
  built from the rounded sizes. Size boxes are in the design's units, and a size typed in the
  other units (`43mm`, `3/4"`) is converted. The Dimensions tile takes the starting
  thickness of the wood as well as the finished thickness of the board, and the instructions say
  where a size is set for good. The brick board starts in hard maple.
- A Windows installer is built by `npm run installer` (electron-builder, per user, unsigned) and
  attached to a release on GitHub. There is no installer for macOS or Linux.
- The web version is an Azure Static Web App on the Free plan. A change that lands on `main` is
  released by `.github/workflows/release.yml`: version worked out from the commit subjects and
  recorded as a tag, unit tests, installer, site uploaded and verified by hash, release
  published. `main` takes only pull requests that pass `.github/workflows/checks.yml`. Neither
  workflow runs the window checks. The release workflow had not yet run on 2026-11-27.

## History

The project began on 2026-11-17 as a folder of a private repository of shop projects and moved
here, with its commits, on 2026-11-27. Commit messages before the move begin `cutting-boards:`
and may mention pull requests of that repository.

## Known gaps

See "Known limits" in `readme.md`. Beyond those:

- With rounding on, a held board finishes near its target, not on it.
- The feet are drawn grey, not brass.
- An accent strip that is itself a slice of another glue-up is described in one long instruction.

## Next

1. Build a board from the instructions and correct what the bench shows to be wrong.
2. Decide whether chevron belongs under Advanced.
3. A whole-project spelling and markdown lint sweep, and a lint command in `package.json`.
