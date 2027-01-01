# Cutting Boards

Design a cutting board before you cut any wood. Pick a pattern and a size, choose your woods, and
the app shows the board in 3D at every stage of the build, then writes the list of stock to mill
and step-by-step instructions you can take to the shop.

**Use it now, with nothing to install: <https://boards.longshotsw.com>**

![The app with a basket weave board open: the design on the left, the board in 3D on the right](docs/basket-weave.png)

It runs in any modern browser, on a computer, a tablet or a phone. There is also a desktop app for
Windows, with an installer, that keeps your designs as files ([Install the desktop app](#install-the-desktop-app)).

> The sizes and steps are worked out by software, and no board has yet been built from them.
> Check every measurement against your own stock and tools before you cut.

## Contents

- [Your first board, in five minutes](#your-first-board-in-five-minutes)
- [The window](#the-window)
- [Set the size and how sizes are written](#set-the-size-and-how-sizes-are-written)
- [Choose the woods and strips](#choose-the-woods-and-strips)
- [Watch the build](#watch-the-build)
- [Change the recipe](#change-the-recipe)
- [Finishing touches and feet](#finishing-touches-and-feet)
- [Take it to the shop: cut list, print, PDF](#take-it-to-the-shop-cut-list-print-pdf)
- [Save, open and share designs](#save-open-and-share-designs)
- [On a phone or tablet](#on-a-phone-or-tablet)
- [The designs](#the-designs)
- [Build your own pattern from nothing](#build-your-own-pattern-from-nothing)
- [Keyboard shortcuts](#keyboard-shortcuts)
- [Install the desktop app](#install-the-desktop-app)
- [Reference: everything it does](#reference-everything-it-does)
- [Known limits](#known-limits)
- [For developers](#for-developers)
- [Licence](#licence)

## Your first board, in five minutes

1. Open <https://boards.longshotsw.com>. A board is already on screen; you can change it, or
   start a new one.
2. Click **New**, then **Board wizard…**.
3. **Page 1, Size.** Type the length, width and thickness you want the finished board to be, then
   press **Next: design**.
4. **Page 2, Design.** Every pattern is drawn at your size, easiest first, under Beginner,
   Intermediate and Advanced. Click one and press **OK**, or double-click it.

   ![The wizard's second page, with a picture of each design](docs/wizard.png)

   Have wood on the rack already? On page 1 choose **Start from the wood I have** instead: see
   [Starting from the wood you have](#starting-from-the-wood-you-have).

5. The board opens. On the left, under **Target board**, choose **End grain** or **Edge grain**.
6. Under **Rip the strips** (step 1), change the woods to the ones you have.
7. Press **Play** under the board to watch it being built, one operation at a time.
8. Click **Instructions** in the toolbar for the stock to mill and the written instructions.
9. Turn **Step pictures** or **Piece tables** on if you want them, then click **Print** to print the instructions as shown, or **Export** for a PDF.

That is the whole loop. The rest of this page explains each part.

## The window

| Part | Where | What it is for |
| --- | --- | --- |
| Toolbar | Along the top | **New**, **Open**, **Save**, **Save as**; **Undo**, **Redo**; **Add step**; **Export**, **Print**, **Picture**; **Instructions**, **Buy list**, **Step pictures**, **Piece tables**, **Hide panel**; **Tools**; **About**. |
| Side panel | Left | Two views, swapped with **Instructions** in the toolbar, which is in reach however far down the panel is scrolled. The design is where you change the board. The cut list and steps are what you take to the shop; the button then reads **Design** and takes you back. |
| The board | Right | The board in 3D, as the selected step leaves it. |
| Step card | Top left of the board | The step being shown, the size it leaves, and how many pieces. |
| View buttons | Top right of the board | **3D**, **Top**, **Side**, **End**; **Glue lines** on or off; **Spread pieces** draws loose strips or slices further apart so you can see them; it is shown only on a step that leaves loose pieces, not on a glued panel or the finished board. |
| Player | Under the board | **Play**, back and forward one step, jump to the start or the end, and a dot for every stage. |

The design reads from top to bottom in the order you work:

1. **Target board**: which design, and which grain is on top.
2. **Dimensions**: the finished size, the units, and your saw.
3. **The steps**, numbered. Step 1 is always the strips. Click any step to see the board as that
   step leaves it.
4. **Finishing**: handles or a space for a sheet pan, rounded corners, chamfer, round-over, juice groove, feet.

Drag the bar between the panel and the board to make the panel wider or narrower.
Anything you change can be undone with **Undo** (Ctrl+Z).

The first time the app is opened, in a browser or on the desktop, the
[About box](#about-shop-safety-and-the-version) lies over it, to be read and acknowledged: who
made the app, shop safety, and the terms the app is used on. Tick **Acknowledged** and press
**OK**, which does nothing until the tick is made; nothing else closes it. It is not put up
again on that computer or in that browser, and **About**, in the toolbar, opens it to read again.

## Set the size and how sizes are written

Everything here is in the **Dimensions** card. Set the units first: they say what a number you
type means. A size typed
here is taken up when you press Enter, leave the box, or click anywhere else, the board included;
not while you are still typing it.

- **Units**: inches as fractions, inches as decimals, or millimetres, like the modes of a
  caliper. Every size on screen and on paper is written that way, and every size box is in those
  units: in inches you can type shop fractions (`1 1/8`, `3/4`), in millimetres you type
  millimetres. A size typed in the other units is converted: type `43mm` into a board in inches
  and the box changes it to `1.693`; type `3/4"` into a board in millimetres and it becomes
  `19.05`.
- **Length, Width, Desired thickness**: the size the finished board should be. With
  **Keep the board at this size** ticked (it starts ticked), the app works out how many strips
  and how much stock are needed, and works them out again whenever you change something. The line
  beside it, "Finishes at…", is the size the recipe really ends at.
- **Starting thickness**: how thick your wood is when it goes into the first glue-up. It is the
  wood you have, and on an edge-grain board the app never changes it to suit the thickness you
  want. Each Make flat step is an allowance of one rounding step off the thickness: its instruction
  says to take only what the glue-up needs to come flat, up to that much. So flat stock 2″
  thick, rounding to 1/8″, in a board with two glue-ups comes out 1 3/4″. If that is over the
  thickness you want, the last Make flat step's instruction says by how much and to keep going down
  to it; if it is under, it says so, and the board is made all the same. The step that mills
  the wood says how many Make flat steps there are and what they leave. How much really comes off
  depends on how flat your glue-ups are, and nobody can tell 1 1/2″ from 1 7/16″ in a finished
  board. On an end-grain board the slices are
  stood on end, so the wood's thickness becomes the length of each block and the board's
  thickness is how wide the slices are cut.
- **Round to**: the finest step you can actually cut to, such as 1/16″ or 0.5 mm. Every size in
  the instructions is rounded to it, and the board drawn is built from those rounded sizes, so
  what you read is what you get. Choose **Exact** for no rounding.
- **Saw kerf**: how thick your blade cuts (1/8″ to start with). Every cut allows for the wood the
  blade turns to dust.
- **Thinnest strip**: the thinnest single piece of wood you can make, 1/8″ to start with.
  A planer stops at about 1/4″, so raise it to 1/4″ if you would sooner not sand strips down from
  there. A step that asks you to mill a piece thinner is flagged. It is about
  loose pieces only: once a strip is glued to another it can be ripped or planed down further, so
  a line thinner than this in the finished board is not flagged. Set it to 0 to turn the check
  off.

### Tools that read in different units

A shop is rarely in one unit: a table saw's fence may read in fractions of an inch while the
planer reads in millimetres. **Tools** in the toolbar is where you say so.

- Tick the tools you use, and for each choose **How it is read**: as the board is written (the
  notation above), fractions of an inch, decimal inches, or millimetres.
- The instructions then write each size the way the tool that makes it is read. With the planer in
  millimetres and the saw in fractions, a step reads "2″ wide, 34.9 mm thick and 23 1/4″ long", and
  a piece in the cut list reads 34.9 mm × 2″ × 23 1/4″.
- **Which tool does each job** matters when you have two that could do it: a mitre saw and a
  table saw for cross cuts, a planer and a drum sander for flattening.
- **Lumber, on the buy list** says how the boards to buy are written, apart from the preferred
  measurement, which it follows until it is set. Set to inches, the buy list is in inches while the
  finished board and the glue-ups are in millimetres. The volume of lumber is in board feet either way.
- **Preferred measurement** is for sizes no tool makes: the buy list, the finished board, the
  width of a glue-up.
- The board is still built on the one rounding chosen above, so a size shown for another tool is
  converted, not rounded again: 1 1/2″ reads 38.1 mm, not 38 mm.
- The tools are kept on this device for every board. They are not saved in a design, so a board
  you send to a friend is written for the friend's tools. Until you change something, every size
  reads as it always has. **Reset** puts it all back.
- The design panel, where you type sizes, stays in the board's own notation.

To change the board to a different pattern at the same size, pick another one from **Design** in
the **Target board** card. **End grain / Edge grain** in the same card turns the board round: end
grain is kinder to knives; edge grain uses thinner stock and is simpler to make.

## Choose the woods and strips

Step 1, **Rip the strips**, is the first glue-up: the strips laid side by side.

- Each row is one strip: its **wood** and its **width**. The buttons at the end of a row move it
  up or down, copy it, or remove it. **S** marks it a spacer: a cheap strip that is sawn out later
  to leave a gap for an accent.
- **+ Add strip** adds a row. **+ Custom wood** adds a species that is not in the list, with a
  colour you pick.
- A wood is chosen with the same picker everywhere a wood is chosen: a button with the wood's
  colour and name. It opens a list with a box to search it. First come the woods boards are
  commonly made from, in the order of their names, your own custom woods among them: hard maple,
  black walnut and cherry to yellowheart, bloodwood, birdseye maple and ebony. Under
  **Not for cutting boards** come hardwoods a shop often has that board makers advise against,
  each with the reason after its name: red oak (NO: open pores), poplar (NO: too soft), cocobolo
  (NO: strong sensitizer). They can still be chosen, and the button then says NO after the name.
- Typing in the box narrows the list to the woods with every word typed, in the name or in the
  reason: "maple" finds the maples, "no:" the woods to stay away from, "pores" those with open
  pores. Up and Down move along the list, Enter picks, Escape shuts it.
- The reasons are the common advice of board makers set down in one place, checked against the
  hardness and pores the Wood Database gives for each wood; they are not a ruling on what is safe
  with food. The colours are a guide chosen by eye.
- **Stock length** and **Thickness** are the size of the strips before the first cut.
- **Repeat** is how many times the set of strips repeats across the board, and
  **End with first strip** adds one more of the first strip so the panel is symmetric. While the
  board is held at its size, the app sets the repeat and the stock length for you.
- **Layout** chooses between that, **Strips as listed**, and **A base wood with stripes**: a
  board that starts as one wood. Pick the **Base wood** and the **Strip width**; the card then lists
  every strip across the board as a numbered place. Give a place another wood and it keeps its
  width. **＋** on a row adds a stripe to that place, let into its base wood: a place of 1 5/8 becomes
  a 1/4 line and 1 3/8 of the base wood, and the board is as wide as it was. A place with no base
  wood left in it is made wider by the line.
- **A width typed for a strip changes that strip and no other**, in either layout. With **Keep the
  board at this size** unticked the board is wider or narrower by the difference. With it ticked the
  board holds its size, and on a base wood with stripes only the base wood is milled narrower or
  wider to make up the difference: a stripe of another wood is never touched by a change to another.
  The handle at the start of a row drags it: within its place, or into another. Click a handle to
  pick its row, Ctrl-click to pick several, Shift-click to pick a run; dragging one of them moves
  them all, and every strip of a place picked moves the place itself, the others shifting along.
  **Symmetrical** does to the place opposite whatever is done to a place; untick it to change one
  side only. The strips run the long way of the board, and how many there are follows its width.
- The coloured bar under the rows shows the panel the strips make, and the line under it says how
  many strips and how big.

## Watch the build

- **Play** runs the whole build as an animation. The arrows beside it go back and forward one
  operation; the outer buttons jump to the first step and to the finished board.
- Click a step on the left, or a dot under the board, to stop on that step. The card at the top
  left says which step you are on, and **Show finished board** takes you back to the end.
- **Show step** and **Show finished** on the toolbar choose what the board follows. With Show step
  it is drawn as the step you pick leaves it. With Show finished it stays the finished board
  whichever step you pick or change, so you see what every change does to the board you will have;
  Play still runs through the steps, and a button under the board goes back to Show step.
- **Export → Movie of the build…** records the build as a video to watch or to send: the
  finished board under the board's name, then every step as the 3D view plays it, with its
  number, title, size and instructions beside it and a bar along the bottom that fills as the
  movie goes. It is 1920 × 1080, an MP4 file where the browser can record one (the desktop app
  can) and WebM where it cannot. Choose how long each step stays up:
  - **Play speed**, chosen to begin with, is the build as Play runs it, a step every second and
    a half. It is the one for showing a board off: about half a minute for a board of 16 steps.
    A step with more instructions than the panel holds shows as many as fit.
  - **Quick** keeps each step up long enough to see what it is; pause the movie to read one.
  - **Read along** keeps each step up for as long as its instructions take to read, and gives a
    step with more than the panel holds a second page.

  The box says how long each would be. The movie is recorded as it plays, so making it takes as
  long as watching it; the frames are shown as they are recorded, and **Stop and discard** gives
  it up. Keep the window in view: recording waits while it is hidden or minimised. When it is
  done the movie plays in the box, and **Save the movie…** saves it. It is kept only until the
  box is closed, so until it has been saved only **Close** and the ✕ close the box, not Escape or
  a click beside it.

  ![The 3D board part-way through: slices stood on end, before they are slid together](docs/3d-board-step.png)

- Drag on the board to turn it. Scroll, or pinch, to zoom. **Top**, **Side** and **End** look
  straight on; **3D** goes back to the angled view.
- Hold the pointer over a piece to see its wood, its size and which way its grain runs.
- The line above the player is the instruction for the step on screen.

Each stage is one operation at the bench: mill, glue, cut, turn, place. Nothing smaller than a
strip or a slice of a panel is ever handled on its own.

## Change the recipe

A board is a list of steps, and you can change the list.

- **Change a step**: click its card and edit its fields: how wide the slices are, the angle of a
  cut, how far to slide, how much to trim. Every card has a line for a note of your own, which is
  added to that step's instruction.
- **Add a step**: click the step it should follow, then **Add step** in the toolbar, and choose
  from the menu. Steps that do not fit there are greyed out and say what they need.
- **Remove a step**: the ✕ at the top right of its card. These steps cannot change places: each
  works on what the one before it leaves, so their order is the board. To put a step somewhere
  else, remove it and add it where it belongs. The finishing steps can change places (see below).
- For **Turn**, **Flip** and **Offset**, click slices in the 3D view to choose which ones the
  step applies to.

The steps you can add:

| Step | What it does |
| --- | --- |
| Cross cut | Cuts the panel into slices, square or at an angle. |
| Rip the panel | Saws the panel lengthways into strips. |
| Turn to end grain | Rolls slices 90° so the end grain faces up. |
| Flip | Turns slices end for end, or face down. |
| Offset | Slides slices along their length (brick, steps). Tick **Half a repeat** and the slide is half of one repeat of the strips, worked out from them, so brickwork stays brickwork when a strip's width changes. |
| Insert accent strips | Adds thin strips between the slices. |
| Glue up | Glues the slices into a new panel. |
| Trim | Squares up the edges. |
| Make flat | After a glue-up: the glue comes off and both faces are made flat, down to a thickness. **Plane to** is the thickness it leaves (**Sand to** where the drum sander does it), and typing it takes the same off the top and the bottom; **Off the top** and **Off the bottom** set each face on its own. Long grain running one way is the planer's job; end grain, and grain running more than one way (a border across the ends, a basket weave), is the drum sander's, and the instruction says so. The three sizes are in that tool's measurement (see Tools). |
| Quarter-turn panel | Turns the panel 90° so the next cut is a rip. |
| Add a border | Glues a frame round the panel, with a thin line inside it if you like, and **Mitred corners** if you want the four pieces to meet at 45°. A border with a line is made up first: each line is glued to its border piece, then the pair is mitred and glued on as one. |
| Start another panel | Sets the slices aside and glues up a second panel, for a pattern one panel cannot make. |
| Interleave the slices | Brings back the slices set aside and puts a new slice after each. |

If a step cannot be done (a cross cut with nothing glued yet, a strip thinner than your planer
allows), its card says so in plain words and the board is drawn up to the step before.

## Finishing touches and feet

Under the steps are the finishing cards. Each is off until ticked, has its own sizes, and becomes
a numbered step with its own picture and instruction:

- **Design meets reality** is the first of them whenever there is a finishing step, and has no
  tick. A board rarely comes out of the clamps at exactly the size on paper, so its step says to
  measure it, and to come back to the app if it is off by more than 1/32″. Under its actions the
  step says what was typed into the app ("You entered…"), and then, in colour, what that means for
  the steps after it. With an inlay, the wood for its pieces is milled in the step before, so that
  the same step measures it too: to within 0.005 in, since the cut that frees a piece goes only
  0.01 in past the wood. The inlay's card then writes its number with that step apart: "6, 8–17".
  When only one of the two sizes was typed, the step says which, and that the other is taken to
  be as the recipe makes it.
  If the board is the size the recipe makes, nothing changes. If not, type the **Length as
  built** and **Width as built** and save the design: every finishing step after it, the juice
  groove, an inlay's place and the files for the Shaper Origin are then worked out for the board
  as measured, to be printed and exported again. A measured size is written as it was typed in
  every step after: 18.9 in stays 18.9 in, whatever the design rounds to. A side left as the
  recipe makes it is not a measurement, and goes on following the recipe. The recipe and the cut list are not changed, and
  the board is drawn stretched evenly to the measured size. **As designed** puts it back.
  **Thickness as built** is the board's thickness as calipers give it. A handle and a space for a
  sheet pan are placed across the thickness, and their files are drawn as wide as the board is
  thick, so with a handle or a space picked for a side the step asks for the thickness to be
  measured as well, at the middle of each side. A thickness typed is the one every step after is
  written for; one under 1/4″ or over 12″ is marked in its field and changes nothing.
  A measurement is taken up on Enter or on leaving its field, never at a pause in typing: the 314
  of `314mm`, in a design in inches, is not read as 314 inches while its `mm` is still to come.
  A size over the 120 in a design keeps is marked in its field and changes nothing.
- The finishing steps are done in the order of their cards, and the **↑** and **↓** on a card move
  it: the juice groove can be cut first, while the board is still square, and the top edge before
  the bottom. The corners always come before the two edge details, which follow them round, and
  the groove's template stays with its groove.
- **Side detail**: unticked on a new board, which cuts nothing. Ticked, each of the four sides of
  the board has its own choice, made with a Shaper Origin: **Nothing**, **A handle** or **A space
  for a sheet pan**. The sides are named as the Top view draws the board: end A on the left, end B
  on the right, edge A away from you and edge B toward you. It is the first of the finishing
  cards, so it is cut while the board is still square, and it moves among the rest like any of them.
  **A handle** is a slot with rounded ends in the middle of its side: a third of the side long,
  to the nearest 1/8″, a third of the board's thickness wide, to the nearest 1/16″, and as deep
  as **Handle depth**, 1/2″ to begin with. A handle picked for one side is picked for the side
  across from it too, since a board is lifted by two; either can then be changed by itself. The
  board is stood up for each handle in turn. On a Workstation it stands against the stops: its
  side on your left against the Vertical Alignment Pins on the left of the Clamping Face, and the
  side that is up against the Support Bar. The first side is scanned and its grid set. Every
  side after it stands where that one did, with its corner on the grid's zero, so nothing is
  scanned or probed again, and the second handle is cut from the outline placed for the first.
  Between two pieces of scrap on a bench there are no stops, and each side is scanned for itself.
  **A space for a sheet pan** is cut into its side at the bottom, in the middle of the side and
  open to the bottom face, so that a pan slides under the board to take what is scraped off it.
  Under two sides across from each other, the spaces are also what the board is lifted by.
  **Space depth** says how deep it is cut into the side, which is how far under the board the pan
  goes, 1/2″ to begin with. The pan's length, width and
  height are typed, with a quarter sheet pan's filled in (13″ × 9 1/2″, 1″ tall). Quarter sheet
  pans are not all one size, so measure yours, rim and all: one maker lists its own as 13″ × 9.6″
  and 1.1″ tall. A change to a size changes the space, the board as it is drawn and the file. A
  space is 1/2″ longer than the side of the pan that goes in first: its long side where the side
  of the board has room, its short side where it has not, and the card says which, since the
  pan's other side then changes nothing. It is 3/16″ higher than the pan is tall, less the height
  of the feet when the board has them, so a pan a little taller than the one typed still goes in.
  **Bit for the space** is the bit the space is emptied with: the Origin's clearing bit, or the
  juice groove's round-bottomed bit, which is one bit fewer to fit when the groove is cut with it
  too. The bit comes in through the side, so it leaves the two upper corners of the space, as
  the side shows them, rounded to half its own width, and a round-bottomed one rounds the back of
  the space as well. The board is drawn as the bit leaves it, the file's corners are the bit's,
  and the step names the bit to fit.
  The handles are cut first, and then each space, the board stood up for it as for a handle, with
  that side up: its top face against the Workstation and its bottom face toward you, since the
  space is at the bottom face and the bit runs out through it. The cut is only as deep as the
  space goes into the side, 1/2″ unless more is typed, whatever the height of the pan.
  On a Workstation a space is cut against the same stops and on the same grid as the handles. A
  side longer than what was scanned has the scan added to, with **Scan** and **Add to Scan**, so
  that the screen shows the whole of it: the zero is right without that. Its file is placed on
  the grid as it is, and the outline placed for the handles is left alone, or taken out of a run
  in Pilot Mode. Before every cut after the first the step erases what the screen shows as cut,
  with **Erase Cuts**: that blue is the side before's, and a run in Pilot Mode goes on from it.
  **Cut the space** says how the board is held for a space. **On edge, the board stood up** is
  the easier, and what a space gets unless the other is picked: the cut is only as deep as the
  space goes in. **Face down, through the bottom face** lays the board bottom face up and empties
  the space from a file of the whole bottom face, as deep as the space is high, so the bit needs
  cutting edges that long; it then rounds the two inside corners of the space, seen from below.
  The 3D view draws each rounded corner of a space as a curve of six flats, within 0.002″ of the bit's true arc.
  Either way the space is drawn the width of its bit past the edge it runs out through, so the
  bit leaves the wood and the space meets that edge square, with no round in the corner and no
  skin of wood left standing. The file is that much bigger than the side or the face, and the
  step that places it types that figure, negative, for its corner: the blue outline then lies on
  the board. Face down, the bit cuts that far into the stock set against the edge.
  A handle is cut with a bit a little narrower than itself: one the Origin's small bit is too
  wide for is not cut, and the card says why. A space is refused where the edge detail on the top
  edges would cut through the wood left over the pan. BenchPilot cuts a side stood up only at a
  Workstation: fixed to a bench it cuts a space face down, and the cuts made stood up are by
  hand. With no Workstation the board stands between two pieces of scrap, the grid is set from
  the face of the scrap toward the person, and the file is placed that scrap's thickness further
  away, as calipers give it.
  The Origin itself has to reach that deep with the bit that is in it, and with a short bit it
  does not: it says **Cut depth is too large; defaulting to maximum cut depth** and puts its own
  most in **Depth**. Every step that cuts a side says to cut nothing when it does, and by hand
  tries the whole depth with the spindle off before the first pass; the step's hint says why,
  and that the cure is a longer bit, a space cut on edge, or feet under the board.
  By hand a **Pocket** cut stops a quarter of the bit's width short of its line, which is the
  Origin's way: each side's step ends with an **Inside** cut at the whole depth that takes the
  wall to the line, and a handle too narrow to be emptied as a pocket is cut round its wall
  alone. In Pilot Mode the pocket is cleared to its line and no such cut follows.
  A Workstation takes a side no longer than 422 mm stood up, which is its owner's figure from the
  bench. Under a longer side the space is cut face down whatever is picked: the choice is greyed
  and the card says why. A handle can only be cut through its side, so one in a side that long is
  left off, with the reason. Face down, the spaces come last, after every cut made stood up.
  A cut is left off, with the reason on the card, where the board has no room for it: 1/4″ of the
  board must be left over the pan, a handle must clear the corners, the edge details and the
  juice groove, and two cuts must not run into each other. The rest are still cut. The card says
  the sizes the board gave.
  The files are made for the board as measured, and the card offers each: **end handle.svg** and
  **edge handle.svg**, one side seen square on and placed on each side that has that handle, and
  **end sheet pan space.svg** and **edge sheet pan space.svg**, the same of a space, drawn
  against the face that is toward you. A space cut face down has **sheet pan space, bottom
  face.svg**, the whole bottom face as the board lies. Each cut carries its depth in the file. With a BenchPilot the card has
  **Cut with BenchPilot**, for this job alone. Shaper says the Clamping Face holds a board on end
  and that BenchPilot cuts there, and publishes no method for it: the steps that stand the board
  up and set its grid are ours.
- **Corner detail**: the four corners rounded. **Tool** says how: sawn and sanded to a marked
  line, to a radius you type, or at the router table with a corner radius jig, by the radius
  marked on the jig in millimetres (15 for a jig marked R15). The instruction names the jig as
  it is marked.
- **Bottom edge detail**: a chamfer, which lets fingers get under the board, or a roundover.
- **Top edge detail**: a roundover or a chamfer.
- A chamfer has a **Tool**: a chamfer bit at the router, which follows rounded corners, or the
  table saw with its blade at 45° and a thin rip jig, which cuts straight along the four sides.
- The sizes on these cards are in the measurement of the tool that does the edges (see Tools); a
  chamfer cut at the table saw is in the saw's.
- **Sand and oil** names the grits in order (80, 120, 180, 220, and 320 on an end-grain board)
  and says when to pop the grain: after the last grit, with a damp cloth, before the oil.
- A juice groove in the top: the width of the router bit, the depth, and how it turns the corners.
  Its margin, from the edge of the board to the groove's outer edge, is set one of two ways on its
  card: **Set the juice groove margin to this value**, or **Set the juice groove margin based on
  the board pattern**. Either way the margin is the same on all four sides. From the pattern, the
  groove goes to the nearest place to that value that sits evenly on the pattern, centred in a row
  of blocks or on an accent line, and the card says what margin that gave. Where the ends and the
  long sides would take different margins, it is the one that sits evenly on the pattern on the
  most sides, a side with no line along it being free to follow; and of those the one that keeps
  the groove clearest of the pattern's lines, so that no side of it runs along a glue line. A
  margin the board has no room for all round is passed over, not refused.
  **Face** puts it in the top or the bottom: the bottom keeps it clear of an inlay and leaves a
  plain face to turn up, and its step says to turn the board over. A groove in the top that runs
  through an inlay is warned of on its card, and the inlay is not drawn where the groove cuts it.
  Once a side of the board has a space for a sheet pan (see **Side detail**), the card has **No
  groove over the space for a sheet pan**. Ticked, the groove still goes round the board and
  turns every corner, but over each space it is not cut: it stops in a round end where the space
  begins and starts again where the space ends, so what runs off the board between falls into the
  pan. The step says where it stops. Cut with a router, the stops are marked on the board first.
  Cut with the Origin it is always from **juice groove.svg**, whose line stops either side of the
  space: the Origin follows each line from one end to the other, with every pass set by hand and
  AutoPass off, or BenchPilot follows it. The plan an inlay is placed on draws the groove so too.
  With **Cut with the Shaper Origin** ticked on its card, which is the same choice as the Origin
  for **Juice groove** under Tools, it is cut with the Origin and there is no template. A groove
  whose margin is based on the pattern is cut from a file: the card offers **juice groove.svg**, the whole
  face of the board with the middle of the groove drawn on it. It is two steps. The first fixes
  the board down: it is taped and scanned, or attached to the Workstation, and the grid is set.
  The second places that file with its corner on the grid's zero and routs along its line, with
  no offset: the Origin gives a cut on the line none. Saving the board saves that file beside it
  too. One
  whose margin is the value typed needs no file. Its second step
  draws a rectangle on the Origin the size of the board with its corner on the grid's zero, and
  routs inside it with the distance from the edge as the offset: a pass at a time (the **Groove
  pass, by hand** under Tools, 2 mm to begin with and never more than the bit is wide), then once
  more 0.1 mm deeper. With **AutoPass**
  ticked under Tools the passes are left to it. A groove that turns its corners at a radius is
  cut inside a rectangle that is its outer edge.
  Where the edges are already rounded over or chamfered when the grid is set, the step lowers the
  probe to the flat part of the edge between them, and a hint says how to cut the groove first.
  With a BenchPilot the groove is always cut from the file, in equal passes: see
  [Cutting with a BenchPilot](#cutting-with-a-benchpilot).
- **Shaper Origin inlay**: shapes of other woods let into the top, cut with a Shaper Origin. See
  [Inlays with a Shaper Origin](#inlays-with-a-shaper-origin).
- **Add the feet**: a round foot under each corner, sized for the common screw-on brass-and-rubber
  feet (0.82″ across, 0.35″ tall, 1″ in from each edge). All three sizes can be changed.

**Sand and oil** is always the last step before the feet.

## Take it to the shop: cut list, print, PDF

Click **Instructions** in the toolbar.

![The cut list and steps beside a brick board](docs/cut-list.png)

- **Finished board**: the size the recipe ends at, against the size you asked for.
- **Buy list**: what to ask for at the lumber yard, a table at the top with one board for each
  wood at each thickness of lumber. Rough lumber is bought by its thickness in quarters (8/4 is
  2″) and at length, so every size of piece that comes from the same wood at the same thickness
  is cut from the one board, one after another along it, and a line under the board says what
  each stretch of it is for. The lumber is the thinnest that holds the piece and its milling
  allowance. The board holds the strips side by side in rows, a saw kerf between each and a
  little to straighten the first edge: four strips cut 3 5/8″ wide want a board 7 1/2″ wide for
  two rows of two. The width asked for is the narrowest of at least 6″ that keeps the board to
  8 feet, or the widest of up to 12″ when none does, and then it says to buy it as several
  boards. Where a wider board would need less length it says so, and where the last row is not
  full it says how many more it has room for. A line too thin to mill is ripped off the edge of
  a board planed to its other side, with an inch more to hold for the last rip; a thin piece
  too wide for that (the faces of a basket weave) is resawn from the face of the lumber, several
  to a strip. Spacers that are sawn out are scrap and are not bought. It allows nothing for
  knots, sapwood or checked ends. A board started from the wood you have shows how that wood is
  cut up instead. The strips of the first glue-up are bought at the **Starting thickness**, which
  is the wood you have, and ripped to width from it: strips 2 1/4″ thick want 10/4 lumber, since
  8/4 is only 2″ before it is planed. Typing a **Desired thickness** changes the board at once, whether or not
  it holds its size: on an end-grain board it is the width of the cross cut, and on an edge-grain
  board it sets the Starting thickness to what finishes there, so the buy list follows (ask for
  1 3/4″ and the wood is 1 7/8″, which is 8/4; ask for 2″ and it is 10/4). Only a board started
  from the wood you have keeps its wood. Type a Starting thickness yourself and it is kept; where
  that finishes over or under, the note under Dimensions offers "Start from wood … thick" to go
  back to what finishes on the Desired thickness. Under Dimensions an edge-grain board says which
  lumber its wood comes from, with a link to the thickest board the next thinner lumber makes
  ("Finish at 1 3/4″ to use 8/4"): thick lumber costs a good deal more.
- **Starting wood**: the tile above Dimensions lists each thickness of rough lumber (4/4 to
  16/4). Tick the ones you buy and say what each **mills to** in your shop: 8/4 is 1 7/8″ unless
  you say your boards come out at 2″. The buy list asks only for lumber that is ticked, by what
  it mills to. On an edge-grain board **Board up to** is the thickest board each lumber makes,
  and asking for a board thicker than any ticked lumber makes is flagged under Dimensions, with
  the thickness that does fit. Wood thicker than any ticked lumber is still made when the strips
  are narrow enough: each is ripped as wide as the wood is thick from lumber that mills to the
  strip's width, and turned on edge. The tile and the buy list then name that lumber and say so.
  The settings are kept with the design and carried to the next.
- The note under the strips says how big the glued panel is. On a board that is cross cut, the
  panel is longer than the board, and the note says why: the saw kerf between slices and the
  trim at each end come out of it.
- **Extra strips**, under Dimensions, is how many strips to rip beyond what the first glue-up
  takes, so you can pick the best. They follow the pattern (two extra on a two-wood board are
  one of each), the buy list and cut list count them, and the first step says how many more to
  rip and how many to use. The board does not change. (Repeat pattern is not for this: it makes
  the board itself wider. On a chess board, which is always as many squares wide as it is long,
  Repeat pattern is greyed out, and a board saved with another repeat opens 8 by 8.)
- **Boards** and **Extra slices**: to save a glue-up, make the first one big enough for more
  than one board. **Boards**, in the Target board tile, is how many; **Extra slices**, under
  Dimensions, is how many slices to cut beyond what the boards need, so you can pick the best
  and keep a spare to swap in or to patch a damaged corner with. Neither changes the size of a
  board. The strips are glued up that much longer (the note under them says by how many
  slices), and after the cross cut a step, **Pick the slices**, says how many to choose for
  each board and how many are spares. From there each step is shown for one board and is done
  once for each: borders, juice grooves and the rest. The glue-up of the slices says the boards
  can share the clamps with waxed paper between them. The cut list and the buy list count the
  wood for every board. Both fields are greyed out on a chevron, basket weave and the 3D
  board, and on a board started from the wood you have.
- **Boards on a board that is one glue-up** (stripes, an accent band, any edge-grain board with
  no cross cut): the one panel is glued up long enough for all the boards, with a saw kerf
  between each. A step is added after the board's own, **Cut the panel into boards**, which
  cross cuts the flat panel into that many boards. From there each step is shown for one board
  and is done once for each: handles, a sheet pan space, an inlay, the edges, a juice groove.
  The wood an inlay takes is counted once for each board, and its step says so. The boards are
  the same in their wood and their finishing. Extra slices is greyed out on such a board.
  A batch whose strips would be over 12 feet long, or that would be cut into more slices than
  one cross cut makes, is not made: the first step says so in a warning, and the steps and the
  wood stay one board's until fewer boards or spares are asked for.
- A border with a line inside it is two woods, and its first instruction says the whole order
  before any wood is cut: plane, rip and cut to length the border pieces, then the lines; glue a
  line to each piece; mitre them if the corners are mitred; and only then glue them to the board.
- **Squares**: a chess board has a tile of its own between Starting wood and Dimensions. Its
  squares are always square. Type a **Square size** and every strip is milled that wide and cut
  that long, and the board is eight squares and its border; Length and Width under Dimensions
  say that size, and typing either of them sizes the squares to it. With "Keep the board at this size"
  ticked, the square typed sets the board's Length and Width instead, and typing either of those
  sets the other and the square. Typing one strip's width, or the squares' length on a step, does
  the same. On an end-grain board a square is as long as the wood is thick, so the tile says the
  largest square the thickest lumber ticked under Starting wood makes.
- **Stock to mill**: for each wood, how many pieces, the size to **rough cut** them and the size
  to **mill** them to. Sizes are thickness × width × length. The **Rough extra** boxes set how
  much you allow for jointing, planing and snipe. Underneath are the board feet and how much of
  the wood ends up in the board, or in all of them when the wood is for several. Board feet stay board feet in a design in millimetres, in the
  Buy list too: it is the measure lumber is sold by, like the quarters of its thickness.
- **Order of operations**: the numbered instructions, one operation each.

To get it on paper:

- What **Instructions** shows in the side panel is what is printed and exported. Three buttons
  beside it on the toolbar set how it looks, each on or off: **Buy list** (the lumber to ask
  for, at the head), **Step pictures** (a drawing at the head of every step) and **Piece tables**
  (under each step that cuts wood, a grid of how many, which wood, and the width (W), length (L)
  and height (H) of each, to read at a glance at the saw). Pressing one shows the instructions.
- On paper a step's words flow round its picture: they start beside it and run on under it from
  the left margin of the page. No column is kept for pictures, so a long step uses the whole
  width of the sheet. Its actions keep their numbers, each hung clear of its words. A step starts
  on the page that has room for its picture and the head of its text, in the preview and in print.
- **Print** (Ctrl+P) shows those instructions as they will print; print or save a PDF from there.
  The preview shows the pages as they will print: one sheet of paper after another, each
  saying "Page 2 of 4" at its foot, as the paper and the PDF do, so loose pages at the bench can
  be put back in order. A heading, a paragraph, a picture and a table row are never split across
  two pages, and the last row of a table never starts a page alone: the row before it goes over
  with it. A step starts on the page that has room for its picture and the head of its text; a
  long one runs on over the page, and no page is left empty before it. The pages are US Letter, as the PDF is; a
  printer set to another paper size breaks
  them elsewhere.
- **Export → PDF of the instructions…** saves the same sheet.
- **Export → Movie of the build…** saves the build as a video: see [Watch the build](#watch-the-build).
- **Picture** saves the view of the board as a PNG image.

## Save, open and share designs

- **Save** (Ctrl+S) keeps the design under its name. **Save as** (Ctrl+Shift+S) gives it a new
  name. **Open** is a menu: see below for what it holds in a browser and in the desktop app.
- **The Open menu works as a menu does.** The arrow keys move along it, Right opens a submenu and
  Left closes it, Enter picks, and Escape or a click anywhere else closes it. The other toolbar
  menus (New, Add step, Export) close on Escape and on a click elsewhere too.
- A design names itself from its woods and pattern ("Hard maple and black walnut grid") until you
  save it or name it yourself.
- **In the browser**, designs are saved *in that browser on that device*. They are not uploaded
  anywhere, nobody else can see them, and they are not on your other devices. Clearing the
  browser's site data removes them, and an iPhone or iPad can clear them after a week or so without a visit.
  The board you are working on is remembered between visits even if you never press Save.
- **To send a board to someone, keep it safely, or move it to another device**, use
  **Export → Export for sharing…**. It saves one file, named for the design and ending in `.board`.
  Send that file any way you like; they bring it in with **Open → Open a shared board (.board file)…**
  in the browser, or **Open → Open…** in the desktop app, and get the whole design to change as they please.
  In the browser, **Open → Saved in this browser** lists what you have saved there; the ✕ beside one deletes it.
  (Files ending in `.board.json`, the name before version 0.14, still open the same way.)
- **In the desktop app**, Save as and Open are Windows' own Save and Open boxes. **Save as**
  asks where to put the file, starting in `Documents\Cutting Boards` (the project's `designs`
  folder when run from the source) with the design's name, and you can save anywhere; the design
  takes the name of the file. The folder a design is saved to or opened from is remembered, from
  one run of the app to the next: Save as, Open and
  **Export → PDF** all start there from then on, and in the designs folder again if that folder
  has gone. **Save** writes that file again without asking, and asks where
  the first time. A board with files for the Shaper Origin has them written beside it by every
  Save and Save as (see the inlay, below). They are the board as it was last saved: save again
  after a change to the board, or to the Origin's bits under Tools. A file that could not be
  written is named in the message, which then stays up longer, and one of that name already there
  is from an earlier save. Save saves what the screen shows: a size still being typed is taken up
  first, so Ctrl+S with the cursor in a field does not save the board without it.
  The app starts with the board it was closed with, and **Save** then goes on writing that
  board's file without asking where, as it would have had the app stayed open. It asks again
  if the file has gone, or the board was never saved. In a browser the board keeps the name it was
  saved under in the same way. **Open → Open…** (Ctrl+O) opens a `.board` file from anywhere.
- **Open → Recent** (desktop app) lists the ten boards last opened or saved, wherever their files
  are, each with its folder under its name. Pick one to open it. The ✕ beside one, or Delete
  with it picked, takes it off the list and does not touch the file. A board whose file is not
  there (a drive not plugged in) is left off, and comes back when the file does.
  **Open → Show this board's folder** shows the open board's file in File Explorer; to delete a board, delete its file there.
- **A board's file changed by another program** (desktop app) is noticed when you come back to
  the app's window, and when the app starts. If nothing here is unsaved, the file is opened as
  it is now, the message says so, and Undo brings back the board as it was. If the board here
  has unsaved changes, the app asks first: OK opens the file (Undo still brings yours back),
  Cancel keeps yours. **Save** asks before replacing a file that was changed since the app
  last read or wrote it. A file that can no longer be read as a board is said so and left alone.

## On a phone or tablet

Open the same address. On a narrow screen the side panel starts hidden so the board has the whole
screen:

- The blue **☰ Edit** tab on the left edge opens the panel.
- The blue **Show the board ›** bar along the bottom goes back to the board.
- Drag with one finger to turn the board; pinch to zoom.

On an iPhone or iPad, **Share → Add to Home Screen** makes it open like an app. Designs saved
there are kept separately from the ones saved in Safari, so export any you want to carry over.

## The designs

| Level | Design | What it is |
| --- | --- | --- |
| Beginner | Single wood | One species all through: the plain butcher block. |
| Beginner | Stripes | Wide strips of two woods with thin lines of a third between them. |
| Beginner | Stripes in a border | Striped panel with a border glued round it. |
| Beginner | Checkered squares | Squares of two woods, turn about, as many as the size takes. It is not a board for a game: that is the Chess board, eight squares each way. |
| Beginner | Chess board | Exactly eight squares each way, so the board is square. Tick "Keep the board at this size" and it stays that size and eight by eight whatever is changed: add a border and the squares get smaller, never fewer. Where rounding the squares to sizes that can be cut would leave the board a little over or under, the border takes it up, and its card says the width to cut it. |
| Intermediate | Brick | One species; every other row slides half a block, like brickwork. |
| Intermediate | Grid | Squares of one wood with thin lines of another both ways. |
| Intermediate | Bordered brick | Bricks of one wood with a thin line of another round every one; every other row slides half a brick. The grid's recipe with an offset step. |
| Intermediate | Chevron | Three woods cut at an angle and flipped into zigzags. |
| Advanced | Double border | Blocks each ringed with a second wood, in a grid of a third. Three glue-ups. |
| Advanced | Basket weave | Bars woven over and under, with a square at every crossing. Two panels. |
| Advanced | 3D Board | Tumbling blocks: diamonds in three woods that read as stacked cubes. |

Every design can be made end grain or edge grain except basket weave and chevron. All of them are
also listed under **New** at a default size, and each is only a starting point: change its woods,
sizes and steps as you like.

## Build your own pattern from nothing

**New → Custom** starts a board with only the strips and their glue-up: no pattern, no finishing.
Set up the strips in step 1, then build the rest with **Add step**. Checkered squares, for example:

1. In step 1, two strips of different woods, the same width.
2. **Add step → Cross cut**, with slices as wide as the strips.
3. **Add step → Turn to end grain** (leave this out for an edge-grain board).
4. **Add step → Flip**, applied to every other slice.
5. **Add step → Glue up**, then **Trim** and **Make flat**.

Every design in the table above can be built this way, step by step.

## Keyboard shortcuts

| Keys | What it does |
| --- | --- |
| Ctrl+S, Ctrl+Shift+S | Save; Save as |
| Ctrl+O | Open a file |
| Arrows, Enter, Escape, Delete | In the Open menu: move, pick, close, and take a board off Recent |
| Ctrl+Z, Ctrl+Y | Undo; Redo |
| Ctrl+P | Print preview |
| Ctrl+B | Hide or show the side panel |
| Space | Play or pause the build |
| Left, Right | Back or forward one step |
| Up, Down in a size box | Nudge the size by 1/16″, or by 1 mm when the units are millimetres |
| Esc | Close a dialog |

## Install the desktop app

The desktop app is the same program in its own window, with designs saved as files on your
computer.

### On Windows, with the installer

1. Go to the [Releases page](https://github.com/joelong01/Cutting-Boards/releases) and download
   `Cutting-Boards-Setup-<version>.exe` from the newest release.
2. Run it. Windows will show a blue box saying **Windows protected your PC**, because the
   installer is not signed with a paid certificate. Click **More info**, then **Run anyway**.
3. It installs for you alone, with no administrator password, and opens the app when it is done.

After that, open it from the Start Menu as **Cutting Boards**.

- **Your designs** are saved in `Documents\Cutting Boards`, one `.board` file each, so they
  can be backed up, copied or sent like any other file. (A design saved before version 0.14 ends
  in `.board.json`; it is still listed, and saving it again renames it.)
- **To update**, download and run the newer installer. It replaces the old version and keeps your
  designs.
- **To remove it**, use **Settings → Apps → Installed apps → Cutting Boards → Uninstall**. Your
  designs are left where they are. So is a small settings folder, `%APPDATA%\cutting-boards`,
  which remembers the board you had open; delete it by hand if you want nothing left.

Windows 10 or 11, 64-bit. There is no installer for macOS or Linux yet: use the browser version,
or run it from the source.

### On any system, from the source

You need [Node.js](https://nodejs.org) 22 or newer and [Git](https://git-scm.com).

```sh
git clone https://github.com/joelong01/Cutting-Boards.git
cd Cutting-Boards
npm install
npm start
```

`npm start` builds the app and opens it. Run this way, designs are saved in the `designs` folder
of the project.

- **On Windows** the app adds itself to the Start Menu as **Cutting Boards**, unless the installed
  app is already there. The shortcut opens the last build, so run `npm start` once after
  updating. To remove it, delete
  `%APPDATA%\Microsoft\Windows\Start Menu\Programs\Cutting Boards.lnk`.
- **To update**, run `git pull`, then `npm install`, then `npm start`.
- If `npm install` reports that Electron's install script was skipped, run
  `node node_modules/electron/install.js` once.

To use the browser version from your own machine instead of the public site, run `npm run web`.

## Reference: everything it does

The sections above are the directions. This is the full list, for looking things up.

- **Toolbar.** Along the top, laid out like an Office ribbon: groups of buttons (File, Edit,
  Steps, Share, View, Shop, Help), each button an icon over its label. The design's name is in the window's title
  bar; **Save as** (Ctrl+Shift+S) gives it a new name. It is the same in the
  desktop app and the web page; on a phone the buttons shrink to one row and lose the group names.
- **Hide the panel.** **Hide panel** in the toolbar, the blue **‹ Board** tab beside the panel,
  or Ctrl+B gives the 3D view the whole window; **Show panel** or the blue **☰ Edit** tab brings the side panel back. On a phone-width screen the panel starts hidden and,
  when shown, takes the whole width, so the toggle switches between editing and the board; the
  tab then becomes a **Show the board ›** bar along the bottom, clear of the panel's controls, so
  there is always something on screen to tap.
- **Grain switch.** **End grain / Edge grain** in the Target board card turns the open board
  round, keeping its woods, pattern and size: end to edge takes out the turn step and mills the
  stock to the board's thickness; edge to end cuts and stands the slices up. A board whose
  slices were only stood up and glued back (stripes made end grain) loses that cross cut and
  glue-up as well when it goes to edge grain, so it is stripes again and not sawn squares. Greyed out for
  basket weave and chevron, which cannot be turned round. On the 3D board it swaps the whole
  recipe for the other one.
- **Target board.** The first tile: which design the board is, in a dropdown of every design on
  offer, and the grain switch. The designs are listed easiest first, under Beginner, Intermediate
  and Advanced, here, in the board wizard and under New. Picking another design changes the open board to it at the same
  size (Ctrl+Z brings the old one back).
- **Dimensions.** The second tile, which scrolls with the rest of the side panel: the size to
  build, the starting thickness of the wood and the size the recipe finishes at, plus the
  settings below, which are saved with the design.
  - **Units**: inches as fractions, inches as decimals, or millimetres, like the modes of a
    caliper. Every length in the window, the cut list, the instructions and the printed sheet is
    written that way, and it comes first in the tile because every size box is in those units
    too. A decimal point typed twice running (`0..5`) is taken as one. A number typed with the
    other unit's mark (`43mm`, `4.3cm`, `3/4"`, `2 in`) is converted
    to the design's units when the box is left. A box shows the size held, not rounded: a
    fraction, a decimal to a thousandth of an inch, or millimetres to a thousandth.
  - **Round to**: 1/64 to 1/8 inch, 0.001 to 0.01 inch, or 0.1 to 1 mm, or Exact. Every size is
    rounded to it where it is used, so the board drawn is built from the sizes the instructions
    give, and "Finishes at" is where those sizes really land. A coarse step moves the board off
    its target, visibly. A size smaller than one step (a saw kerf, a 1/16 inch flattening pass)
    is kept as it is, and a trim is not rounded: it is sawn to the size it leaves. New boards
    start at 1/16 inch.
  - **Saw kerf**: how thick the blade cuts, 1/8 inch to start with. Every cut in the recipe uses
    it, the cutting steps have no kerf field of their own, and the stock is sized to allow for it
    (on the 3D board, the boards are also wide enough for the corner a bevel rip wastes).
  - **Thinnest strip**: the thinnest single piece the planer or sander can make, 1/8 inch to
    start with. A step that mills anything thinner is
    flagged, and strip widths cannot be typed below it. It is a limit on a loose piece: wood left
    thinner after it is glued to another piece and ripped, trimmed or flattened is not flagged.
    Every thin line in a starter design, and every accent strip, border line or glued-on face
    added from the toolbar, starts at this size. The size is one value in the code,
    `Defaults.ThinnestStrip` in `src/model/defaults.ts`; the size under which the cut list marks a
    strip "rip thin", 3/8 inch, is another there, `Defaults.RipThinBelow`.

  Clicking either tile shows the finished board.
- **Strips.** Step 1, "Mill strips for first glue-up": species, width, order, a repeat count, and
  "end with first strip" for a symmetric panel; or a base wood whose strips can each be given
  another wood or be split into stripes. Lengths accept shop fractions (`1 1/8`, `3/4`);
  Up/Down nudges by 1/16.
- **Accent strips.** An "Insert accent strips" step takes a list of strips, like step 1 does:
  each gap between slices gets the whole stack, in order (walnut, maple, walnut, say). A strip can
  also be a slice of a second glue-up, a panel with a strip pattern of its own: click its
  **Panel** row to edit that panel's strips, where it starts, and how far every other one is slid
  along. A panel strip can be a plank "faced both sides" with another wood. The step's instruction
  says how to make the panel and the cut list has its stock.
- **Border.** "Add a border" glues a frame round a panel, with a thin line inside it if you
  want one. On an end-grain board the border is end-grain blocks, so it moves with the board.
- **A second panel.** Some patterns need two different panels. "Start another panel" sets the
  loose slices aside and glues up a new panel from its own strips; flatten, trim, cross cut and
  turn it with the usual steps, then "Interleave the slices" brings the first set back with a new
  slice after each. The panel sizes itself to the slices set aside unless you untick that. While
  the second panel is being worked, the 3D view shows the set-aside slices waiting beside it.
  A strip of either panel can be a plank "faced both sides" with another wood.
- **Basket weave.** Walnut bars lying alternately along and across, a maple square where four
  bars meet, a cherry line round every piece, in a walnut border. It is two panels made with the
  same steps: the square rows, and the bar rows, whose across bars are walnut planks with a
  cherry face glued to each side. They are interleaved and every other bar row is slid over by
  one bar. Change a wood in step 1 and the second panel and border follow; change the bar width
  and the second panel's widths and the slide have to be changed to match, by hand.
- **Steps.** Click a step to select it. **Add step** in the toolbar opens a menu of the steps
  there are, says which step the new one will follow, and puts it straight after the selected
  one, so steps can be added in the middle of a recipe. Steps that do not fit there (a flip with
  nothing cut yet) are greyed out and say what they need. Each step shows the size it leaves. Steps that do not fit the current state (a cross
  cut with no glued panel) say so instead of failing silently.
- **3D view.** Drag to orbit, wheel to zoom. Hover a block for its species, size and grain
  direction. With a Turn, Flip or Offset step selected, click slices to choose which ones it
  applies to. Play runs the build as an animation; Left/Right step through it. Selecting a
  step shows the board as that step leaves it; **Show finished board** goes back to the end.
  With a Trim step selected, the panel's sides are tagged Edge A, Edge B, End A and End B to
  match the step's fields.
- **Target.** With "Keep the board at this size" ticked (the default), a new desired thickness typed
  under Dimensions changes the board to it. On an end-grain board the cross cut gives way. On an
  edge-grain one nothing does: the wood keeps the starting thickness typed, and typing either
  thickness, or changing the rounding, sets every flattening to its allowance of one rounding
  step off the thickness, half off each face (1/16″ in all with no rounding; `withAllowances`
  in `src/model/fit.ts`). Every flattening's instruction gives its amounts as "up to". A board
  that would finish over or under the thickness wanted, by more than half a rounding step, is
  told so on the Dimensions tile and in the last Make flat step's instruction, and is not an error.
  Turning a board to the other grain is not a change of wood and leaves its flattenings alone.
  A stock length too short to build from (1 1/2″ typed into Stock length, say) does not leave
  the board broken: the stock is the fit's to find, and it finds it again. The target length and
  width are held: change a strip width, the stock thickness or a step, and the app finds the
  repeat count and stock length again, so the wood changes and the board does not. The board
  finishes at the smallest size its blocks allow that is not under the target. Untick it to type
  the repeat count and stock length yourself.
- **The board finishes at the size asked for.** The target length, width and thickness are what
  the board comes out at, exactly, in either grain. With "Keep the board at this size" on, a fit
  first finds the fewest strips and the shortest stock that make a board at least that big, at
  the sizes you typed; then the sizes give way so it is not over at all. Across the board, the
  strips that are not locked are milled a little narrower (thin accent lines, under 3/8″, and
  spacers are locked, so they keep their width). Along the board, the blocks are made a little
  shorter: the strips' thickness when the slices stand on end, the cross-cut width when they do
  not. A brick slide keeps its proportion to the blocks. The widths you typed stay as typed and
  the strips card says what to mill them to; fitting again, or going to another size and back,
  gives the same board. Two patterns are left "at least the size": basket weave, whose two
  panels must match piece for piece, and chevron, whose angled cut moves both sides at once.
- **Finishing.** Four touches, each a card of its own under the steps, ticked on or off, with its
  own size: round the corners, chamfer the bottom edges, round over the top edges, and a juice
  groove in the top. Each one that is on is a numbered step with its own instruction, drawn in
  the 3D view as that cut alone leaves the board, and a last step, Sand and oil, follows them.
  Curves are drawn as short flat facets. A touch that does not fit the board is left off with a
  warning on its own card. The groove is cut as a router cuts it: with the path corner radius at
  0 (a router guided by straight rails) its outside corners take the bit's radius and its inside
  corners stay sharp.
- **Cut list and steps.** Stock to mill by species, board feet, yield, finished size against the
  target, and numbered instructions, every length written and rounded the way the Dimensions
  tile says. The printed sheet and PDF follow it too.
- **Names.** A design names itself from its woods and pattern ("Hard maple and black walnut grid")
  and keeps that up to date as the woods change, until you save it or give it a name of your own
  with **Save as**. The name is shown in the window's title bar.
- **Save, open, export.** In the desktop app, Save as and Open are the system's own boxes and Save (Ctrl+S)
  writes the file chosen, by default `designs/<name>.board` in
  the app's folder. The app keeps a list of the boards last opened or saved (Open → Recent) and
  never deletes a board's file; in a browser, designs are kept in the browser's storage. Undo and redo
  with Ctrl+Z and Ctrl+Y.
- **Print preview.** **Print** shows the instructions as they will print: exactly what the
  Instructions panel shows, with the buy list, step pictures and piece tables
  that are turned on in the toolbar. Print it or save it as a PDF from there. **Picture** saves the current 3D view as a PNG.
- **Export.** A PDF of the instructions as they are shown, a movie of the build (every step as
  the 3D view plays it with its instructions beside it, at Play's speed or slower), or
  **Export for sharing**: the design itself as a `.board` file, which **Open → Open a shared board** brings back.

**New ▸ Board wizard** has two pages. The first asks for the finished size, or for the wood you
have (see "Starting from the wood you have"). The second shows every
pattern once, already resized to fit, each with a picture; picking one opens it for editing, where
its woods, its sizes and which grain is on top are changed like any other board's. Among them are
a chess board, always 8 × 8 squares, each of them square, and as wide as the board asked for,
in walnut and maple (it stays 8 × 8 when its grain is changed), and a
double border board. A double border board is square blocks, each
ringed by a second wood, in a grid of a third wood that also frames the board, with every
crossing matching. It starts as maple, walnut and white oak with a cheap spacer wood (poplar), and fits a whole
number of 1 1/2″ blocks to the size. It takes three glue-ups: after the
usual two, the panel is turned, sawn through each spacer strip of the first glue-up, with a kerf
as wide as the strip, and the third wood is glued into the kerfs. An "Insert accent strips" step
can also put its strips on the outside of the first and last slice, which this board uses to
close the pattern at the edges.
End grain or edge grain is not a kind of board: it is only whether the recipe stands the slices
up after the first cross cut ("Turn to end grain"). The **End grain / Edge grain** switch on the
Target board card puts that step in or takes it out of the open board, and swaps the stock
thickness with the cross-cut width so the blocks stay square (`src/model/grain.ts`); a board
with no cross cut gets one, with a turn and a glue-up. Basket weave (two panels) and chevron
(angled cuts) cannot be switched. The 3D board has a recipe for each grain and switches between them.
Picking a design opens it for
editing. A design is a pattern, not a grain: its name and description say nothing of which
grain is on top, and each is listed once (single wood is one design, not one for each grain). The
starting designs are also listed under **New** at their default sizes. Each opens
in the grain it is usually made in, and the switch on the board changes it.

One design asks for something before it is started. **Accent band** is one wood with a band near one edge: a wide
strip of a second wood between thin lines of a third. Picked, it shows **Main wood**, **Big accent**, **Small accent**
and **Drawing to inlay (SVG)** under the list, and its picture is drawn again as each is set. The strips of the main
wood are all one width, as near 1 1/2″ as divides the width evenly. A drawing is inlaid in the big accent's wood, low
in the corner away from the band and clear of a juice groove, at its own size unless that is too big for the corner.

**The 3D board** (tumbling blocks) is diamonds in three woods, three round every point, that read
as stacked cubes. No row of straight cuts through a striped panel makes that, so its strips are
not square (`src/model/blocks.ts`). Its steps are the ordinary ones:

1. **Mill the boards**: one square board of each wood, 10 1/4″ wide and 14″ long for a 16 × 12 board.
2. **Bevel rip**: each board ripped with the blade tilted 30° into six strips, every one a
   diamond in cross-section.
3. **Glue up**: one strip of each wood into each hexagonal log.
4. **Glue up**: the six logs side by side, flat to flat, into one row.
5. **Cross cut** the row into slices as long as the board is thick, plus the flattening. Each
   slice is a whole row of the pattern in one piece.
6. **Turn to end grain**: stand the slices up.
7. **Offset**: slide every other slice half a log along, so the points of one fit the hollows
   of the next.
8. **Glue up** the slices. The top is the pattern.
9. **Trim** the board out of the ragged block, and **Make flat**.

Nothing smaller than a slice is handled: eight slices for that board, not loose pieces.

The thickness of the boards the strips are ripped from sets the size of the blocks. Holding the
board's size counts the logs and the rows again and sets how many strips there are and how long.

That is the end-grain recipe. The grain switch changes it to the other one: the same design with
face grain on top, made entirely from strips (`src/model/blocksFlat.ts`). Nothing smaller than a
slice of a panel is handled, and every step is an ordinary one:

1. **Rip the strips**, square: the two face woods one width, the top wood about half that.
   **Glue up** in the order left, top, right, top, repeated, and **Make flat**.
2. **Cross cut** the panel 30° off square into slices.
3. **Flip** every other slice face down and **Offset** it half a repeat, then **Glue up** and
   **Make flat**: a zigzag panel.
4. **Trim**, then **Rip the panel** into strips, each cut along the middle of a top-wood band.
5. **Flip** every other strip face down and **Glue up**: the half-diamonds meet as whole ones.
6. **Trim** to size and **Make flat**.

The fit sets every size from the face strips' width and the target, and finds the stock by
running the recipe: the slices from the two ends of the angled cut are short and are sawn off.
Its sizes are not rounded, since they follow from the 60° of the diamonds.

In either recipe each step is one operation at the bench, with its own picture and instruction.

### Starting from the wood you have

The wizard's first page has a second way in, **Start from the wood I have**, for when the wood is
already on the rack and the question is what it can become.

- **List the rough boards**: a row for each, with its wood, thickness, width, length and how many
  there are, as they come off the rack before any milling. **Use as** is normally left on Auto,
  which gives the wood there is most of the biggest part in the pattern; set it to make a board
  the main wood or the accent, or **Leave out** to keep it whole.
- **Answer what the wood cannot say**: which grain is on top, how thick the board is to be, and
  the largest board wanted (or as big as the wood allows).
- **Say what your shop does**: **Min strip thickness**, the thinnest single piece you are willing
  to make (1/8″ to start with; a planer stops at about 1/4″), which becomes the board's Thinnest
  strip; and **Deepest cut of the saw** (3″ to start with). Wood thicker than the saw cuts is
  ripped in two passes, turning it over between them, and wood more than twice as thick cannot
  be ripped.

**Next: boards** then shows what that wood can make. Each card is a board drawn at the biggest of
the usual sizes the wood allows, and says how many such boards the wood makes, their size, and
which rough board is resawn for them (and ripped narrower first, where it is too wide to resaw).
A board started this way keeps the units, rounding and saw kerf of the board that was open. No board offered needs more wood
than was listed: every piece its cut list asks for, at its rough size and with a saw kerf at
every cut, has been placed on one of the boards. The first card is the board made for the wood
itself: wide and narrow stripes with two woods or more, brick with one. A thin second wood suits
**Bordered brick** and **Grid**, whose lines are made as thin as the minimum strip thickness, so
a 3/4″ board split in two gives all of them. The designs the wood
cannot make are listed underneath with the reason: it needs three woods, the two woods are too
alike for the pattern to show, a board is too thin or too short.

Four things are done to a design to suit the wood. Its woods are replaced by yours, the one it
uses most by the one you have most of. Its thin lines are made no thinner than the minimum strip
thickness. And where its main strips are wider than your wood is thick, they are narrowed, all
alike, to what the wood gives: 1 1/2″ checkered squares become 7/8″ squares from ordinary 1″
lumber, and thin stock is turned on edge to make narrow stripes. And a plank thick enough for two
layers of the strips is **resawn**: where it comes within 1/4″ of holding two, the strips are made
that much thinner so that it does. A 3 1/8″ plank wanted for 1 1/2″ strips is resawn down the
middle into two boards that plane to 1 3/8″: with edge grain on top the board comes out a little
thinner than asked (the card says its size), and with end grain on top the blocks are a little
shorter and the board keeps its thickness.

A board opened this way starts its recipe with getting the wood to thickness, each an operation
with its own picture: **Rip the wood to resaw it** (only for a board wider than the saw reaches
through from both edges, which is ripped into the fewest equal pieces it can reach through),
**Resaw the wood**, and **Plane the wood to thickness**. A board that is already near its
thickness gets only the planing. Only as many boards of a row as are needed are resawn; the rest
are left whole. A rip or a resaw deeper than the saw cuts says it is made in two passes. A board
is planed here only when everything cut from it lies flat at that thickness: one whose strips
are turned on edge, or ripped again into thin lines, is left as the saw left it, since those
pieces need the thickness. The first step's card is numbered for all of these, 1–4 say.

Picking a card opens the board like any other. Its cut list then starts with **From your wood**:
for each rough board, the cuts that break it down into the stock the recipe mills, one operation
a line (resaw, cross cut to length, rip into strips, lay a strip on its side and rip it again), and what
is left over. Change the board afterwards and this is worked out again; if the board now needs
more wood than you listed, that section says so and says which wood, in place of the plan.

What it does not do yet: cross cutting and ripping the rough boards are in the cut list, not
drawn as steps of their own; a
board uses one first glue-up, so a short thick plank limits an end-grain board's size even when
there is plenty of wood in it; and the sizes tried are the usual ones, not every size.

### Tools

**Tools** in the toolbar lists the table saw, track saw, mitre saw, band saw, jointer, planer,
drum sander and router table. Each has a tick (in my shop) and how it is read; the jointer sets no
size in the instructions and has only the tick. Under them, each job (bringing strips to
thickness, ripping to width, cross cutting to length, making a long-grain glue-up flat, making
an end-grain or mixed-grain glue-up flat, corners and edges, the juice groove, inlays) names the tool that does it,
from those ticked that can; a job with no tool ticked is written the preferred way. An
end-grain or mixed-grain glue-up is the drum sander's once it is ticked, and the planer's until then.

In the instructions (the panel, the caption under the board, the print sheet and the PDF) a step
that is one job is written whole the way that job's tool is read. A milling step is three jobs,
so each of its sizes goes by what it is: the thickness is the planer's, the width the rip's, the
length the cross cut's. Trimming is written as the rip is. Gluing, turning and sliding are no
tool's. The cut list and the piece tables write thickness, width and length each by its tool.
Kerf and rounding are still set under Dimensions, and the tools are kept in the browser's or the
app's storage on the device.

The **Shaper Origin** is in the list of tools, unticked until you have one, with **Inlays** as
its job: the sizes in an inlay's steps are written as the Origin is set to read. Once it is
ticked, **Shaper Origin, for inlays** is the tool's setup: the bit that clears the large pockets, the bit
for detail, the deepest pass, the speed dial, the offset of a roughing pass and the step a tight
fit is eased by. Each of the two bits says how it is wound: up-spiral, down-spiral, compression or
straight. The steps name the bit that way, and follow it: an up-spiral or compression detail bit
goes round each pocket's wall 1/32″ deep first, which keeps the edge that shows clean, and a
down-spiral bit is vacuumed out between passes. **Wider bit, if any** is a third bit for clearing,
such as a 16 mm bottom-cleaning bit. A larger bit is used in a pocket only when it can reach most
of it, 80% or more, going by the outline and not the box round it: a figure with thin legs is
left to a smaller bit, and the step says how much of the pocket the bit reaches. **Best practice**
fills in what Shaper's guides say to start from in hardwood with the two bits every Origin comes
with: 1/4″ and 1/8″ up-spiral, speed 4, 0.020″ and 0.001″, and **Deepest pass** left empty. Empty,
every bit goes as deep in a pass as it is wide, the 1/4″ bit 1/4″ and the 1/8″ bit 1/8″; a figure
typed there is used wherever it is less than the bit's width. An inlay's
instructions name every one of them. **On a Shaper Workstation** is for a shop that holds the work
on one: it has ShaperTape of its own, so the steps fix the work to its Shelf, bring it level with
that tape and scan it there, and lay no tape on the work. Best practice leaves that tick alone.

A **BenchPilot** is the last tool in the list. It carries the Origin and cuts its jobs by itself:
see [Cutting with a BenchPilot](#cutting-with-a-benchpilot).

### Inlays with a Shaper Origin

**Shaper Origin inlay** under Finishing is off until ticked, like the other finishing cards, and
its arrows move it among them. It starts first, before the corners and edges are cut, while the
board's edges are square to set the Origin's grid from.

- **Add an SVG drawing…** brings in a drawing: one made for the board, or any SVG file from
  elsewhere. Every closed shape in it becomes an outline to inlay, at the size the file says.
  Open lines, text and pictures cannot be inlaid and are left out, and the card says so. A
  drawing too big for the board is made smaller to fit. More than one drawing can be added.
  A file whose size and view box are of different shapes keeps its proportions, as a browser
  shows it. A file that is damaged, or made to be slow to read, is read no slower than a sound one.
- A file made for the board can say more. A shape's `data-wood` is its wood, by the wood's name
  or id; its `data-role` is a group it belongs to; and a blue rectangle the size of the board, or
  one with `data-role="guide"`, puts the drawing exactly where it was drawn.
- **Place and set woods…**, or a double click on the inlay's card, opens the board seen from above, with four cards beside it:
  **Drawings**, **Position**, **Size**, and **Outlines and woods**.
- **Drawings** lists the SVG files on the board. **＋ Add SVG…** brings in another; a click on
  one in the list makes it the one that Position and Size work on; **Replace…** reads it again
  from its file, or from another, leaving it where it is at its size, with the woods its outlines
  already had; **✕** takes it off the board. A right click on the bare board offers **Add SVG…**
  too, and a right click on an outline offers to replace or remove its drawing.
- Drag any outline and its whole drawing moves. A drag lands on the design's rounding step
  (**Dimensions**), measured from whichever end and whichever edge the drawing is nearer.
  **Size** sets its width or height or size in percent, and turns it a quarter turn at a time.
- To place a drawing exactly, type how far it is **From end A**, **From end B**, **From edge A**
  or **From edge B**: 1 in From end A and 1 in From edge B puts it one inch in from that corner.
  The distances are measured to the drawing's outlines as they will be cut, and only to those
  still in it. Dashed lines from the drawing to the four edges show each distance, written as
  the fields write it, and follow the drawing while it is dragged.
- A board with a juice groove has the groove drawn on the plan. With one in the top the distances,
  the lines and a drag start out **Measured from** the inside edge of the groove, which is the
  boundary the eye sees: 1 in From end A is then an inch inside the groove. Choose **The board's
  edges** to measure from those instead. A groove in the bottom face is drawn faint and dashed.
- Tick **Anchor to the juice groove** under the distances and the drawing goes with the groove: when a
  wider bit or another margin moves the groove, the drawing keeps its distance from the groove at the
  nearer end and the nearer edge, and one in the middle stays in the middle. With **The board's
  edges** chosen the tick is **Anchor to the board's edges**, for a board measured as built or a
  recipe changed. Each drawing has its own tick. Not ticked, a drawing stays where it is from the
  middle of the board, as designs saved before there were anchors do.
- An anchored drawing keeps which end and which edge it is held from, and how far. Moved, turned or
  made another size, it is held from where it was put. A groove taken off the top leaves it where it
  is; when the top has a groove again it goes back to its distance, unless it was moved meanwhile.
  So a groove's width typed in two halves ends where the same width typed at once does.
- Round the plan are the sizes of what it shows. Above it and beside end A, the board's length and
  width, each marked **as built** when it was typed in under **Design meets reality**; a size not
  typed is the recipe's. Nearer the board, the length and width inside the juice groove. Under the
  plan, in words, how wide the groove is and how far its outer edge is in from the board's edges.
- Click an outline to pick it, Shift or Ctrl click for more, or drag a box on the board to pick
  all it touches. The buttons pick every outline of one wood, one group or one size. The wood
  chosen is given to all that are picked.
- Right-click an outline for a menu: **Delete** takes it off the board, and a wood chosen in its
  picker of woods becomes its wood. With several picked, a right click on one of them does it to them all. The
  **Delete** key, and the Delete button beside the count of what is picked, delete what is picked
  too. The outlines that are left stay where they are. **Ctrl+Z** in this window undoes the last
  change, a deleted outline or a wood, and **Ctrl+Y** does it again.
- **Outline**, beside the wood of what is picked, puts a line of another wood round the outside of each
  picked piece, 1/8″ wide unless **Its width** says otherwise. The piece stays the size it is drawn:
  the line is added outside it, so the pocket is that much bigger all round. Two pieces fill it: the
  piece itself, and a band of the line's wood round it. An opening in the piece, where the board
  shows through, is not lined unless **Interior outline** is ticked: then a band of the same wood
  and width goes inside each opening, and the board shows through what is left. An opening too narrow
  to have anything left, a mouth, is filled with the line's wood. Where two parts of a piece are closer than the line and the bit can
  get between, two toes, the gap is all band. The distances from the juice groove or the board's edges
  are to the outside of the band, and a drawing is moved to keep them when a line is added or changed.
  The band is drawn on the plan and on the board, its wood is milled and gets its own
  pieces file, and the steps say how to cut the band, lift it, and fit and glue the two together.
- The drawings are copied into the design, so a `.board` file with an inlay is whole on its own.
- A piece set into another piece (the eye of a frog, in its head) is drawn over it in the 3D view. The steps do not
  yet cut its pocket in a second round: glue the outer piece in and make it flush, then cut the pocket inside it.
- Each inlay wood's piece in the cut list is its outlines with 1″ of wood all round: the bit takes
  some of that, and the frame that is left holds together until the last pass frees the pieces.
- **Pocket depth** and **Inlay wood thickness** start at 3/16″ and 1/4″: a quarter of an inch is
  the thinnest most planers make, and the pieces stand 1/16″ above the board until made flush.
- **Round corners to the bit** is ticked to start with. A round bit cannot cut a sharp corner:
  not one that points outward when it cuts the pocket, nor one that points inward when it cuts the
  piece. So every outline is fitted to the small bit set under Tools before it is cut: its corners
  rounded to the bit's radius, and anything thinner than the bit left out. The pockets and the
  pieces are cut from the same fitted outlines, so they match, and the board, the placing window
  and the files all show them as they will be cut. The card says how many outlines changed and by
  how much; one that already suits the bit, a round dot say, is left exactly as drawn. Unticked,
  the outlines are cut as drawn and the steps say to square the corners with a file or a chisel.
  The window that places the drawing rings each place the bit cannot follow an outline: orange
  where fitting takes wood off the shape, blue where it fills a corner in. Unticked, those are the
  places a piece and its pocket will not match, and the card says how many there are and by how much.
  The drawing in the design is never changed, so a different bit fits it afresh. A changed outline
  is written to the files as short straight lines, a quarter of a thousandth of an inch off a
  true curve at most. The fitting uses the Clipper library (`clipper-lib`).
- The card offers the files for the Origin: one of the pockets, the whole top of the board with
  its outline as a guide and each pocket as an inside cut at its depth; one of pieces for each
  wood, laid out on the piece of wood they are cut from as outside cuts; and a list of every
  piece as a CSV. They are in millimetres at true size.
- With them is a file for a trial cut, "name - test pockets.svg": the same pockets alone, half as
  deep, an inch in from the corner of a piece of scrap just big enough for them. Routed into scrap
  first, it shows whether the pieces fit before the board is cut. The step that fixes the board
  down says how big a piece of scrap it needs.
- A trial is cut half as deep as the board's pockets, because it is there to find the offset and
  not the depth: the wall decides the fit, a piece is only started in a dry pocket, and it lifts
  out of a shallow one more easily. That is half the cutting and thinner scrap. The depth is not
  tried in scrap, and the trial's steps and hints no longer measure it.
- **Cut Test Pocket**, on the inlay's card, makes that trial part of the instructions. Ticked, two
  steps called **Test Inlay** come just before the step that fixes the board down. The first builds the test
  pocket: the scrap is fixed and scanned, the test pockets file placed, and the pockets cut with
  the small bit as the board's are cut (by hand or with BenchPilot). The second verifies that the
  inlay fits. The trial states no tolerance to pass: the pockets are cut at offset 0, the size of
  the pieces, and then wider a fit step at a time until a piece just starts, and that offset is
  written down for the board.
- The second has the pieces tried, and says in the step itself how a pocket too tight is cut
  wider: an "Inside" cut round the wall at a small negative offset, a fit step at a time, at the
  depth the pocket was cut to. The Origin's screen for that cut is drawn at the head of the step. It says
  that the cut is neither "On-line", which cuts half the bit past the line, nor "Outside". Its
  hints say the rest, shortly. Outlines cut as drawn have their sharp corners eased before any
  wall is cut wider, as in the board. With BenchPilot the scrap is put within reach before it is
  fixed down. Unticked, as it is to begin with, the steps are as they were. The tick is saved
  with the design.
- After a trial, "insert the inlay" cuts every wall of the board to the offset the trial found
  before any piece is tried, and says so first. With BenchPilot it is made at the feed the
  trial's fit run was made at. Without a trial the pieces are tried first.
- The picture of a step shows the wood it is done to. A step that routs a wood's pieces shows that
  wood beside the board with the pieces drawn on it as their file lays them out, the cut round each
  as wide as the bit. Both steps of a trial show its scrap, in the wood there is most of in the
  board: with its pockets cut, and then with the pieces standing in them, each in its own wood.
- On an Origin read in millimetres the fit steps are even: a thousandth of an inch is entered as
  0.03 mm, and the cuts after it are at 0.06 mm and 0.09 mm, in the trial and in the board.
- At the bench the inlay is a run of steps, each written one numbered action at a time, with
  every setting the Origin needs: mill the wood, measure it with the board, rout each wood's
  pieces, fix the board down, cut the pockets (clear the large ones, then rout the small ones and
  every wall), insert the inlay, and make the pieces flush. The pieces are cut first so
  each can be tried in its pocket while the board is still scanned. Tape laid by hand goes past
  the cuts on the side away from you, where the Origin's forward camera looks.
- A step is something made, with one picture of it. Fixing the board down is one step, **Tape and
  scan the board**, or **Attach the board to the Workstation** with a Workstation ticked under
  Tools: the board is fixed, scanned, and its grid set from edge B and end A. The first step that
  cuts the board then places the pockets file and cuts: its picture is the board with its pockets.
  "Insert the inlay" tries each piece dry, cuts a tight pocket wider a fit step at a time, and
  then glues the pieces in: its picture is the board with the pieces in it. So the pictures, the
  step list and the movie of the build have one view for each thing made, not one for each action.
- A face of the board is fixed down once for everything the Origin cuts in it. With the juice
  groove the Origin's and in the top, the board is fixed down, the groove is cut, then the
  pockets, and the board comes off only when the pieces fit: wherever the groove's card is in
  the order, which the card says. The groove's step leaves the board as it lies. A groove too
  near an edge detail that is cut after it is left out, and said to be, as it is when its card
  comes first. An inlay with no outline the bit can cut fixes nothing down: its groove then has
  the step that fixes the board down for itself, and the board comes off when the groove is cut.
- The step that fixes the board down says to keep the grid's touches clear of corners that are
  already rounded, whichever cut the board is fixed down for.
- "Z Touch" is said to be made over wood that has not been cut: over a groove or a pocket the bit
  finds the floor of it, and the next cut is that much too deep.
- The juice groove's file is the board as it lies when the groove is cut, not as the design draws
  it: end A on the left for a board fixed down as drawn, end B for one turned end for end for
  its inlay, and turned over for a groove in the bottom. It matters for a groove that is not the
  same all round. No board's groove is so today, its margin being one distance on all four sides,
  but a line that differs from end to end is drawn the right way round, which a test holds it to.
  The file, BenchPilot's picture and the distances the step has you
  measure are one line, turned once, so they cannot disagree. Save the board again after
  changing which edge is at the top at the Origin: a file saved before is the other way round.
- A groove in the bottom is another face, so the board is fixed down again for it. On a
  Workstation it is not scanned again: the Workstation's tape has not changed, so the step goes
  back to the workspace of the first scan, under **Scan → Workspaces**, and sets the grid afresh.
  It scans anew only if that workspace is greyed out. On a bench the tape came off with the
  board, so each face is taped and scanned.
- **Design meets reality** draws the wood milled for the pieces beside the board, as thick as it
  was measured: the two are measured in that one step.
- A wood's piece is held to the scrap under it by painter's tape on both and CA glue between, and
  lifted from its widest part: carpet tape grips so hard that a thin part breaks as it is lifted.
- With an inlay ticked, **Design meets reality** also has **Inlay wood as built**: the thickness the
  inlay's wood really came out at. The pieces are then cut through that thickness, and the pockets
  are deeper or shallower by the difference, so the pieces stand as far above the board as designed.
  The steps, the Origin's files and the screen pictures all follow, and the measuring step asks for it.
  A thickness greater than the board's, or than 2″, is refused and the field marked: 6.7 typed for
  millimetres into a field of inches is not quietly made 2″. Type it as 6.7mm.
- A bit's diameter is given to the Origin exactly: 3.175 mm for a 1/8″ bit, never 3.2 mm, which would cut
  every piece a little big and every pocket a little small. A bit is still called by its size.
- The rough cuts round an inlay's pieces stop 1/64″ short of the bottom of the wood, and only the clean
  cut goes through: the skin left holds a piece and its thin parts until then.
- A tight pocket is cut wider 0.001″ at a time (it was 0.003″), starting from the offset a test pocket
  found. A piece is fitted to start under light pressure from a finger and is pressed home, not tapped.
- The inlay's card says when the pieces would stand more than 1/16″ above the board, and when
  they would stand less than 0.3 mm above it: wood is not all one thickness, a piece that sits low
  cannot be brought up, and what stands above the board is sanded down in no time.
- The window that places an inlay has **At the Origin**: which edge is at the top, away from you, when the
  pockets are cut. With edge B there the board is turned end for end, edge A toward you and end B on your
  left. The design is not changed. The plan says where you stand, and the steps, the corner the grid is
  set from, the distances checked before placing and the pockets file all follow. It says when the other
  edge at the top would bring the inlay nearer to you.
- When the board was measured at another size, the head of the instructions says so: the size as measured,
  the size the recipe makes, and that the steps up to **Design meets reality** are for the recipe's board.
- From the step that fixes the board down to the fit, each step's picture shows the board as it lies at the Origin, turned end for
  end if it is, with its two edges and two ends named, on screen and on the printed sheet.
- Under Tools, the Shaper Origin's and BenchPilot's own figures are written the way the Origin is read:
  with the Origin set to millimetres, a bit is 3.175 mm, a pass 2.54 mm and BenchPilot's limits are in
  millimetres, whatever the board is written in. The rough offset and the fit step are still typed
  in thousandths of an inch.
- A bit is called by its name on an Origin read in millimetres too: the 1/8″ bit, not the 3.2 mm bit. Only
  the diameter typed into the tool is in millimetres, exactly. A bit sized in millimetres is written so.
- The distances checked with a rule before a file is placed are rounded from the size itself: to 1/32″, or
  to half a millimetre, and not to 1/32″ first and millimetres after.
- Gluing strips into a panel says their order from edge A across to edge B, each wood and width, and an
  order that repeats once with how many times it comes. Strips all alike have no order to say.
- A board whose inlay pieces are already cut is kept with the tests, with the files it was cut from: a
  change that would alter the pockets still to be cut in it fails a test. The designs made so far, and
  the Origin files exported for them, are in `designs/`.
- With **Fit step** under Tools coarser than 0.001″, a hint at "insert the inlay" says what that costs, a gap
  that shows by the third cut, and where to change it.
- The steps that clear a pocket say to plunge again in any part shut off by a narrow neck, at every depth,
  and name the outlines the small bit clears by what was done to them. The grid's step checks for tape
  where the edges are probed. A step's opening sentence gives the same depth as its passes, 5.78 mm.
- The Origin keeps a bit back from the wall when it clears a pocket, a quarter of the bit's width. The steps
  allow for it: a part of a pocket too narrow for the larger bit and that margin, yet wider than the cut
  round the wall takes, is cleared with the small bit first, so no wood is left standing under a piece.
  The step that clears with the larger bit says how much it clears with the margin counted.
- **Buy list**, **Step pictures**, **Piece tables** and **Hints** stay as they were left: the choice is
  kept in the browser, or in the desktop app, and a page loaded again or the app started again shows
  the instructions the same way.
- **Hints** on the toolbar puts hints under each step, in italics, each led by "Hint:" on a line of
  its own. A hint is not an instruction: it says what to watch for, what goes wrong and what it costs.
  A step stands without its hints. They follow the board: an edge-grain board's strips are told that
  width is what cannot be put right, a face of end grain that a planer can break it, a panel that is
  not trimmed again how to keep snipe off it. The inlay's and the groove's steps say how to fix the
  wood and the board to the bench for the Origin. Print and Export give them when they are shown.
- With **Piece tables** on, each step cut with the Origin has a table of its cuts at its head: on the
  left a drawing of the Origin's screen set for that cut (depth, cut type, offset, bit diameter and
  AutoPass), on the right the same settings in words. The inlay's cuts and the juice groove's have it.
  It comes before the step's words: what the tool is set to is looked at first. With **Step
  pictures** on it is beside the step's picture on paper, and under it in the side panel.
  The words begin with the bit itself, "Bit: 1/8″ up-spiral", ahead of the diameter typed for it.
  A cut BenchPilot makes shows the count of passes and the Pilot button instead of AutoPass.
  Where a cut's passes are set on the Origin, in Pilot Mode or with AutoPass, a second drawing under
  the screen lists what to set there: each setting by its name, its switch on or off, and its value.
  For a run BenchPilot makes it ends with the feed to start the run at, which the words give too,
  so that everything BenchPilot is set to is in one picture beside what the Origin is set to.
  It is a list drawn from Shaper's names for the settings, not a copy of the Origin's own panel.
  The band the bit cuts is drawn where the cut type and the sign of the offset put it: a fit run,
  "Inside" at a negative offset, reaches outside the line, which is the pocket cut wider.
  A cut on the line takes no offset on the Origin: its table says so, and its drawing has a dash.
- With a Workstation ticked under Tools, the board is fixed to its Shelf and scanned there, with no tape
  laid, in the step **Attach the board to the Workstation**: the inlay's, or the groove's own.
  Shaper writes no method for a flat board bigger than the Workstation's Shelf: the step says to
  prop what hangs past it, and the tape indicator is the check that the far pockets can be cut.
- The button names, the tape, the grid, the cut types and the offsets are from Shaper's own
  guides. Shaper publishes no written method for inlays: the depth, the corners, the glue and
  making flush are ordinary practice. A negative offset moves an inside cut outward, which
  widens a pocket: the step that inserts the inlay says so.
- **Saving the board saves its files for the Origin.** In the desktop app, **Save** and **Save
  as** write every file the steps name beside the `.board` file: the inlay's, which are the ones
  the buttons on its card save one at a time, the juice groove's when that is cut from a file, and
  the side detail's (a handle for the ends, one for the edges, and the spaces for a sheet pan).
  Each is called what the steps and the cards call it, the board's name and what it is
  ("Hard-maple-brick - pockets.svg"), and the app says how many it wrote. A file of the same name is
  replaced without asking, as the board's own file is: it is made from the board, and one left as
  it was would not be the board that was saved. A file the board no longer has, an inlay taken
  off say, is left where it is: the app deletes nothing beside a board.
- A browser has no folder to save a board into, so there **Export → SVG files for the Shaper
  Origin** gives the same files as one zip, and says how many there are and what they are. It is
  in the menu only in a browser, and only while the board has such a file.
- A wood's name goes into its file's name with anything a file name cannot hold made a dash, and
  two woods that would share a name get a number. An outline the small bit cannot cut is left out
  of the files, the list and the steps, and the card says how many there are.
- Milling the wood for the pieces is the planer's and the saw's work: its sizes are in the cut
  list with the rest of the wood and are written as those tools read. Everything typed into the
  Origin, the offsets included, is written as the Origin reads.
- The board is drawn with the pockets empty from the step that cuts them and filled from the
  glue-up on. The wood for the pieces is in the cut list.

### Cutting with a BenchPilot

A **BenchPilot** carries the Shaper Origin and moves it by itself, in Pilot Mode. It is the last
row of the tools under **Tools**, unticked until you have one. It does nothing without the Origin
it carries: ticked while the Origin is not, its row offers **Tick Shaper Origin**.

- Ticking it gives it the jobs that are already the Origin's: inlays, and the juice groove when
  the Origin cuts that. A groove the router table cuts stays there. In the table of jobs each of
  the Origin's jobs then has a second choice, **Handheld** or **BenchPilot**, so one job can be
  taken back into the hand. The inlay's card and the groove's card have the same choice as a
  tick, **Cut with BenchPilot**. A job keeps its choice when BenchPilot is unticked and ticked
  again. A side detail, its handles and its spaces for a sheet pan, is BenchPilot's too: its choice is
  the tick on its own card, and it has no row in the table.
- **BenchPilot**, under the Origin's setup, says how it is used. **Mounted on** is a Workstation
  or a bench, and is the same setting as the Workstation tick. On a Workstation, **Shelf** is the
  standard one or the Shelf Upgrade Kit's, which changes what holds the board up and not how far
  the bit travels. With the kit's Shelf the steps level the work as its manual has it: the Shelf
  pushed up to the Support Bar and locked, the Adjustable Support Leg stood on the floor, and its
  Fine Adjustment Dial turned until no gap shows under the bar. **Pilot pass depth** is the most
  the bit goes down in one pass in Pilot Mode, for an inlay's cuts and a juice groove's alike. It
  is empty to begin with, and a pass is then as deep as its bit is wide: that is where the Origin
  itself starts "Pass Depth", and Shaper's page for its 1/4″ ball-nose bit says never to cut
  deeper than the bit's diameter in one pass. Shaper gives no figure for a 1/2″ round-nosed bit.
  Tools saved by an earlier version held 0.1″ here and 1/8″ under **Deepest pass** whether or not
  anyone had typed them: those two are taken as empty the first time such tools are read, and any
  other figure is kept. A figure typed there is used wherever it is less
  than the bit is wide, and never where it is more: with a narrower bit the step sets the bit's
  width and says why. The groove no longer goes by the **Groove pass, by hand**, which is shallow
  so that a hand can feed the wide bit steadily: with a 1/2″ bit a groove 1/4″ deep is one pass.
  Its hints say what to change if a trial in scrap comes out scorched: the spindle speed down a
  step, which is Shaper's advice for hardwood, or the feed up at the knob on BenchPilot, and a
  pass added with "+" if the Origin labours. A pass depth is a setting of the Origin, so it is written in
  the Origin's units as it is typed, 0.0938 inch or 2.38 mm, and never rounded as a size of the
  board is. The passes a step counts are counted from those figures as they are entered.
  **Adaptive Speed on** is what the steps say to set.
- BenchPilot has no units, bits or offsets of its own: the Origin's are used, and cutting by hand
  keeps its own settings.
- Shaper gives the range only roughly: about 18″ × 11″ on a Workstation, and about 18″ × 17 1/2″
  overall on a bench. A cut bigger than that is **Out of reach**. One that is smaller is **Check
  on tool**, never taken as fitting, because nothing says where the range lies over the board.
- Tick **I have measured how far the bit can go** to have a cut checked properly. Pick one fixed
  point at the far left of the Workstation or bench, on the side away from you. Measure from it
  to the middle of the bit at each end of its travel, and say where the board's far left corner
  lies from the same point. The six boxes start empty, never at Shaper's figures, and an empty
  box is not a 0: where the bit reaches your point, or the board's corner lies on it, type the 0.
  Until all four limits are typed none is used, and limits that give the bit nowhere to go are
  said to be a slip. With the limits typed and a **Board** box still empty, a cut in the board is
  still **Check on tool**, since nothing says where the board lies. The dialog says which of
  these it is waiting for. A cut inside all
  four limits **Fits measured limits**, and the side with the least room is named. One that
  passes a limit is **Out of reach**: the card and the step name the side and how far, and where
  moving the board would bring it in, how far to move it and what to type under Tools for where
  it then lies: a figure that fits when it is typed back as written, in inches or millimetres.
  An inlay's pockets are checked with the first fit run counted in, since a tight pocket is cut
  wider where the board lies, and the card says how far an offset can go before the bit meets a
  limit. Work that is put where it suits, the pieces and the trial cut, is tried a quarter
  turn round as well. Each mounting keeps its own measurements, Reset keeps them, and unticking
  puts them by for the next time. Settings damaged in storage keep each figure that is still a
  length and leave the rest as empty boxes.
- Nothing is clipped, moved or resized to make a cut fit. A cut out of reach is said, with the
  choice of moving the board or cutting that job by hand.
- The card of a job BenchPilot cuts draws it from above as the board lies in front of you: the
  face that is up, each edge and end named, the grid's zero, the cut, the line the middle of the
  bit follows, and the reach. Measured limits are drawn where they are. Shaper's range is drawn
  dashed round the cut, since where it lies is not known. The Shelf Upgrade Kit's Shelf is drawn
  for its size. An inlay's card also rates the trial cut and each wood's pieces, which are put
  where the bit can reach them.
- The inlay's files are made for BenchPilot and named so: "name - pockets for BenchPilot.svg".
  The pockets are marked as pockets, grey with no line, so each is emptied in one cut at the
  file's depth. The pieces carry no depth: the rough run and the clean run are each given theirs
  on the Origin's screen. The files for cutting by hand are unchanged, and are what the card and
  Export offer when the inlay is cut by hand. The groove's file is the same either way.
- The steps are written for Pilot Mode, one action at a time: fix and scan the work with the
  Origin in the hand, set the grid, place the file, then dock, tap **Pilot**, set **Pass Depth**,
  check the cut type of each path with the Origin over it, push the Origin by hand right round
  the cut with the spindle off to see that the bit gets everywhere, count the passes on the blue
  pill, **Preview Cuts**, switch the spindle on, **Start Cut**, switch it off, and undock. The
  spindle is switched on and off by hand: it never starts by itself. Before every run the step
  has BenchPilot checked, as Shaper's safety guide does: still fastened down, and the Origin's
  cord in the Emergency Stop Box. An inlay's pieces take a
  rough run outside the line and a clean run on it. The pockets take one run with the detail bit
  alone; where wood is left standing after a whole run, the step says to pare out by hand what
  the bit cannot get into. A tight piece's pocket is cut wider by itself:
  its outline is chosen with **Edit Selection** and the green button with the Origin over it,
  and the step gives the next offsets to try, and how far they can go when measured limits leave
  little room. A groove is cut in equal passes to the depth in
  its file, and no deeper. A depth in a file is cut in place of the Origin's own.
- Where the juice groove was cut in the same face before the pockets, its line is still on the
  Origin's screen and still selected, and Pilot Mode cuts every path that is selected. The step
  that cuts the pockets says so at its head, and has an action of its own between the preview and
  the start: **Edit Selection**, **Deselect All**, select the pockets, **Confirm Selection**, and
  start only when the preview shows no path along the groove. Left in, the small bit is run round
  the groove and the board is spoiled. The run's table gives its paths as the pockets alone.
  The step also has the Origin put over the pockets' outlines only, the groove's line left alone.
- The same is done wherever something else is drawn in the workspace of a run. A groove cut by
  hand in that face, from a file or inside a rectangle, was in no run of BenchPilot's: the step
  says what was drawn for it is there and may be selected, and takes it out. A groove in the
  bottom face is cut in the workspace the top was: what was drawn for the cut made first is taken
  out of the run in the other face, the pockets' outlines from the groove's run or the groove's
  line from the pockets'.
- A run that stops before its end is not started again as it stands. The step says to switch the
  spindle off and find what stopped it, wood come loose or something in the Origin's way, and
  that work which has moved is scanned and placed again, or started afresh. The run is gone on
  with only with nothing loose and nothing moved, and with the cut already made still shown on
  the screen; then it is watched and switched off as any run is. With a down-spiral bit, whose
  dust stays in the cut, a run that packs is stopped the same way: Pilot Mode leaves no moment
  between passes to vacuum.
- With **Piece tables** on, a run's table adds its file, the paths to select, the passes and
  the pass depth, and that Roughing Passes is off and Adaptive Speed as set.
- Every run says how fast to feed. It says where the feed shows and is set, its range (1 to 45
  inches a minute; on an Origin read in millimetres, 25 to about 1140, which the screen marks
  "MMPM"), and that with Adaptive Speed on the screen reads "AUTO" and the Origin adjusts it.
- It gives a feed to start at, and calls it the app's opinion: Shaper gives no feed for
  BenchPilot. It starts from the 10 inches a minute Shaper gives for an Origin moved by hand in
  hardwood, its bit cutting as deep as it is wide. A shallower pass is fed faster in proportion
  and a deeper one slower, by half at most. A fit run, which only skims a wall, is fed twice as
  fast. Purpleheart, padauk, yellowheart, hickory, bloodwood and wenge, harder than hard maple,
  are fed a quarter slower. The step says which of these it applied, and to test and adjust.
- A trial is cut at the feed the board will be, so its figure allows for the board's wood. The
  step says what a wrong feed looks like: scorching is too slow, a rough wall too fast.
- These steps are written from Shaper's own pages and have not been tried at a bench: a hint on
  each cutting step says so. Shaper's pages do not say what is done where a pocket is narrower
  than the bit, nor that the preview shows how far BenchPilot can carry the bit: so the floor of
  every pocket is looked at, and the reach is tried by hand before a cut is started. Nor do they
  name the control that stops a run under way, or say how the Origin divides a depth into passes:
  the hint says to find the first on the tool, and a step lets a higher count of passes stand.
- An inlay with no outline the bit can cut has no steps to cut it and no files, by hand or with
  BenchPilot: one step says so, and that the drawing wants making bigger or the bit smaller.
- On a bench with no Workstation the reach is checked, but the taping is the Origin's own for
  work on a bench: steps for the tape a bench-mounted BenchPilot needs are not written yet.

### About, shop safety and the version

**About**, at the end of the toolbar, says who designed the app, that its code was written by
Claude, and its version. Under them it has three more parts:

- **Shop safety** quotes Norm Abram at the head of *The New Yankee Workshop*, on reading the
  safety rules of your power tools and wearing safety glasses. After the quotation, in the app's
  own words, it says to protect your hearing and your lungs as well.
- **At your own risk** gives the terms the app is used on. It is a free hobby project offered as
  it is, with no warranty. Its sizes and steps are to be checked, and a tool's manual followed
  where the two differ. You work at your own risk, and its author is not liable. It speaks for
  no tool maker and for nobody it quotes.
- **Sources** lists the published pages the app draws on, each a link that opens in your
  browser: Shaper's own pages for the Origin, the Workstation and BenchPilot, which the steps for
  those tools follow, a shop's page for a quarter sheet pan, which the room a sheet pan's space is
  given was checked against, and where Norm Abram's words are printed. The pages were read while the app was
  written and may have changed since; where the app and a page differ, follow the page.

The same box is what a first launch puts up to be acknowledged. Then it also says why it is
there, it has a tick for **Acknowledged** and an **OK** button in place of **Close**, and it
leaves the sources out: they are for reading at leisure.

In a window too small for the whole box, only its words scroll. The title and the buttons stay
in view: **Close**, and at a first launch the tick and **OK**. Page Up, Page Down, the arrows,
Home and End scroll the words wherever in the box the keyboard is. On a phone the box is sized by
the part of the screen the browser's bars leave, so the tick and **OK** are not under them, and on
a screen too short even for that, a phone held sideways, the whole box scrolls to them.

The version is the one in `package.json`, put into the page when it is
built. A release moves it on by how big the change is: a patch for a fix, minor for something
new, major when saved designs would open differently. See
[Releasing](#releasing-what-happens-when-a-change-lands-on-main).

### Custom boards

**New → Custom** starts a board with nothing but the strips and their glue-up: no pattern, no
finishing, no feet. The rest is built by adding steps from **Add step** in the toolbar and
filling in their cards. `custom.test.ts` rebuilds every design on offer that way, and the 3D
board in both grains, step by step with only what the cards can set, and checks each comes out
identical to the original. What makes that possible:

- Every step after the first can be removed, none can be moved, and a step can be added straight after the
  first, before the strips are glued.
- **Rip the panel** has a blade tilt. A rip with the blade tilted, straight after the first
  step, is the bevel rip of an end-grain 3D board: the first step then makes three boards, not
  strips, without anyone saying so (`madeFromSteps` in `src/model/blocksFlat.ts`). The
  edge-grain 3D board is recognised the same way, by its strips and its cut-and-flip steps. A
  3D board's sizes follow from its diamonds, so the fit sets them.
- A strip's row has an **S** button to mark it a spacer, and a **Cross cut** can say it saws
  spacers out and how wide they are. A spacer is never milled thinner than the saw kerf; one
  wider than the blade is sawn out in two passes.
- Every step's card takes a note, added to its instruction.

### Feet

**Add the feet**, the last card under Finishing, is off until ticked. Ticked, it is the last step
of all, after the sanding: a round foot screwed under each corner, drawn beneath the board. Its
sizes start at those of the common brass-and-rubber screw-on feet (0.82″ across, 0.35″ tall) with
each foot's centre 1″ in from both edges, and all three can be changed. Feet are not part of the
board's size, its wood or its yield. Feet that would stick out past the edges or meet in the
middle are left off, with the reason.

### One operation, one stage

What the view plays, and what the instructions number, is one operation at the bench at a time:
mill, glue, cut, turn, place. A step in the design is usually one operation. Three are
several, and each of their operations has its own stage, picture and sentence
(`performEach` in `src/model/pipeline.ts`):

- **Start another panel**: mill its pieces (the first slices go to one side), glue faces onto
  any planks that take them, glue it up.
- **Insert accent strips**: mill the strips, which lie beside the slices, then place them.
- **Add a border**: mill the pieces, glue on the ends, glue on the sides. An end-grain border's
  pieces are made first: mill strips, glue two small panels, cut the pieces from them.

A card that covers several operations is numbered with all of them ("8–9"), so the numbers in
the list, the view and the printed instructions agree. An instruction says only its own
operation, not what came before or what comes next. The one thing added is where a size is
set for good, said at the step that sets it: on an end-grain board the strips (their width and
thickness are the face of every block) and the cross cut (its width is the board's thickness);
on an edge-grain board the strips' thickness, which is the board's less the flattening, with how many flattenings there are and what each takes off it
(`sayLastChances` in `src/model/pipeline.ts`). `run` gives a stage per operation and
`runSteps` gives each step whole, for anything that asks what a step leaves.

Known exception: an accent strip that is itself a slice of another glue-up (a pattern) is still
described in one long instruction.

## Known limits

- **Wood colours are approximations** picked by eye, and the grain is generated, not photographed.
  Yellowheart, canarywood and bloodwood are measured from a photograph of wetted boards, which is
  closer but is still one board of each in one light.
- **A path that overlaps itself is fitted to the bit by the even-odd rule**: where two parts of
  one path lie over each other, the overlap becomes a hole. Unite such shapes in a drawing
  program first.
- **An inlay is drawn on the top of the board**, not cut into it. Pockets are sorted for the bits by the
  box round each outline, so a long thin curve may need the small bit where the large is named.
- **Strip sizes in the cut list are finished sizes.** Jointing and planing allowances are yours.
- **The 3D board** is tumbling blocks only. The other 3D illusions (the "woven tube" look) are
  not here. Its trim off the ragged block comes out in odd decimals; the size it trims to is
  what matters.
- **A movie of the build is recorded as it plays**, so a five-minute movie takes five minutes
  to make, with the window in view. It shows the wood, as Play does, not the tools: a finishing
  step, such as a cut with the router, changes the board from one picture to the next with nothing moving.
  The pictures of the Origin's screen and the hints are in the printed instructions, not the movie.
- **Auto trim** squares the two long edges only. Ends are trimmed by the amounts you enter.
- With rounding on, a held board finishes near its target, not on it: the fit finds the exact
  sizes and rounds them, with stock long enough for every slice at its rounded width, and does
  not yet look for a different count of strips that would land closer.

## For developers

The app is TypeScript, React and three.js, built with Vite, with Electron as the desktop shell.
The web page and the desktop app are the same code.

```sh
npm install          # once
npm start            # build, then open the desktop app
npm run dev          # desktop app with hot reload, for changing the code
npm run web          # the same page in a browser, with hot reload
npm test             # the model's tests
npm run smoke        # build, then check the real app window feature by feature
npm run check        # both of the above: run it before every commit
```

### How it models wood

Every piece is a convex solid with a species and a grain direction (`src/model/geometry.ts`). A
cut clips solids with a plane; a turn or flip is a rotation; a glue-up packs slices together.
Because nothing is special-cased to rectangles, angled cuts and rolled strips work the same way
as square ones, and a face shows end grain exactly when it is square to the piece's fibres.

A design is a list of steps, and every step is carried out by one or more **primitive actions**,
the things actually done at the bench (`src/model/actions.ts`):

| Action | What it does | Steps made from it |
| --- | --- | --- |
| `rip` | Rip and mill the strips for a glue-up: the blanks | Rip the strips (step 1 of every board); Start another panel |
| `crosscut` | Saw a panel into slices, square or at an angle | Cross cut |
| `rotate` | Turn slices, or the whole panel, by an angle about an axis | Turn to end grain (90° about a slice's length), Flip (180°), Quarter-turn panel |
| `shift` | Slide slices along their length | Offset |
| `addStrips` | Put a stack of strips between the slices | Insert accent strips |
| `setAside`, `interleave` | Put the slices to one side; bring them back between new ones | Start another panel; Interleave the slices |
| `glue` | Glue what is on the bench into one panel: strips edge to edge, slices face to face | Glue up (step 2 of every starter board, and after any cross cut); Start another panel |
| `trim`, `flatten` | Saw the edges square; take wood off the faces | Trim; Make flat |
| `ripPanel` | Saw a glued panel lengthways into strips, then worked as slices | Rip the panel |
| `roundCorners`, `chamfer`, `roundOver`, `groove`, `sand` | The finishing touches, each cut together with the ones before it; then sand and oil | The finishing steps |
| `border` | Glue a frame round a panel | Add a border |

Every board starts with the same two steps: rip the strips, then glue them up. Each action is a
pure function from the state of the work to its state afterwards, with the stock it needs and
the sentence that tells you how to do it. The instructions are those sentences and nothing else:
a step made of several actions (Start another panel is `setAside`, `rip`, `glue`) says each
one's in turn. `src/model/pipeline.ts` lists the
steps, which actions each one is and what a new one starts with, and runs a design by doing them
in order. Nothing in the
engine knows about patterns or grain. The recipe is recomputed from the strips every time
something changes, so there is no stored geometry to go stale.

A design file (format version 2) holds only the list of steps, the target size and the finishing
options. The first step is always "Rip the strips", which carries the strips, their thickness,
length and repeat; in every starter the second is the "Glue up" of those strips. There is no
separate strips block: `layupOf(design)` and `withLayup(design, …)` in `src/model/design.ts` read
and change that first step. Files saved in format version 1 are refused with a message and are
not converted.

`src/model/golden.test.ts` holds the output of every starter design, at several sizes and both
grains, a line per stage. A change to how the recipe is run must leave every line as it was.

| Path | What it holds |
| --- | --- |
| `src/model/` | Geometry, the recipe, presets, cut list, fit-to-target, storage. No UI. Tested. |
| `src/view/` | The three.js scene, procedural wood textures, the viewport component. |
| `src/ui/` | The editors for strips, steps and the cut list. |
| `electron/` | The desktop shell. Only it touches the disk, through the small API in `preload.cts`. Its tests are beside it. |
| `designs/` | Designs saved from the desktop app. |
| `docs/` | The pictures this page shows. |
| `.ai/` | Rules and a project summary for AI assistants working on the code. |
| `dist/`, `electron-dist/` | Build output. Generated, ignored by git. |
| `assets/`, `public/icon.png` | The app icon. Generated by `scripts/make-icon.cjs`; regenerate with `npm run icon`, never edit by hand. |

### Code conventions

- **Every feature has at least one test.** Logic in `src/model/` gets a unit test
  (`*.test.ts`); anything that only exists in the window gets a check in `scripts/smoke.mjs`.

- **Every function has a comment saying what it is for**: exported or private, class method or
  named helper inside another function. Inline callbacks passed straight to a prop or an array
  method are the exception.
- **When a function changes, its comment changes in the same edit.** A comment that no longer
  matches the code is a defect.

### Checks

```powershell
npm test                                   # 939 tests: the movie of a build (its shots, the words fitted to the panel, and how long each pace holds them), shop safety and the terms of use in the About box and its acknowledgement at a first launch, cutting with a BenchPilot (its settings, whether a cut is within reach, its files and its steps), inlays for a Shaper Origin (reading an SVG, placing it, fitting it to the bit and marking where the bit cannot follow, the files and the steps), the buy list, starting from the wood on hand (breaking rough boards down, resawing, the boards offered), how a commit subject sets the version (in `scripts/`), the installer's settings and the Start Menu entry (in `electron/`), and of the model: the defects a review found, what each pattern must look like, building every design from Custom, feet, one operation per stage, dimensions and rounding, the thinnest strip, the 3D board, the exact fit, reference outputs, the actions, geometry, every step, presets, resizing, both grains, cut list, design files, finish, naming, units
npm run smoke                              # builds, then 126 checks of the real window: a movie of the build recorded and played back, the About box put up to be acknowledged at a first launch, a BenchPilot in Tools and on the groove's and the inlay's cards, a Shaper Origin inlay and its export, a juice groove cut with the Origin or in the bottom face, the instructions' three toolbar options and Print showing the same sheet, several boards from one glue-up, the chess board's Squares tile, the buy list, the wizard's way in from the wood on hand, Instructions on the toolbar, sizes taken up on leaving a Dimensions box, typing a size in the other units, the starting and finished thickness, About, Custom, feet, the wizard list, the Target board and Dimensions tiles, the grain switch, 3D view, wizard, print preview, edge tags, add step, accent strips, removing strips and woods, the Dimensions tile scrolling with the panel, hiding the panel, save and open
node scripts/run.mjs --selftest            # save, list, read and delete a design through the app
node scripts/run.mjs --screenshot=out.png --query=preset=brick   # render one frame and exit
```

`--pdf=out.pdf` writes the PDF that **Save as PDF** writes, with no file dialog, and exits.

`--query` takes `preset=<key>`, `stage=<n>`, `tab=cutlist`, `preview`, `pictures`, `tables`, `nobuy`
and `wizard` (or `wizard=designs` to open at its second page, `wizard=wood` to open on the wood on
hand).
`--ready=<expression>` makes a test run look as soon as the expression is true in the page
instead of waiting a fixed `--wait`, and `--profile=<name>` gives it a settings folder of its own
so several can run at once; the smoke checks use both.
A test run's window (`--eval`, `--pdf`, `--screenshot`) is placed outside every monitor and kept
out of the taskbar, so it never covers your work; add `--show` to watch one on screen. The smoke
script stops any launch still running and deletes its test profile folders when it ends.
A test run keeps its designs in that throwaway folder, never in `designs/`, and deletes them
outright rather than to the recycle bin. The smoke script compares the designs folder and the temp
folder before and after, and fails if the run left anything changed.
`--eval=<expression>` runs one expression in the page and prints the result; the 3D scene is
reachable there as `window.boardScene`.

### Building the Windows installer

```sh
npm run installer                            # check, build, pack, verify
node scripts/make-installer.mjs --no-check   # build, pack, verify: what the release workflow runs
node scripts/make-installer.mjs --plan       # say what it would do, change nothing
npm run install-app                          # all of the first, then install it on this machine
```

`npm run install-app` is for trying the code in this folder as the installed app. It builds the
installer as above, runs it, and then checks that the installed copy is the one that was packed,
by SHA-256. Running the installer replaces the copy the Start Menu opens, closes it if it is
open and opens the new one; your designs are left alone. `node scripts/install-app.mjs --no-check` skips the tests and window checks, and
`node scripts/install-app.mjs --plan` says what it would do and changes nothing. Give a flag to
the script like that, not through `npm run install-app -- --plan`: from PowerShell npm does not
pass the flag on, and the real install runs. It is not called `install` because npm runs a script
of that name by itself on every `npm install`.

`npm run installer` runs `npm run check` first and stops on any failure. It then packs the build
with electron-builder (settings in `electron-builder.json`) into
`release/Cutting-Boards-Setup-<version>.exe`, a per-user installer. It then checks what it packed:
that the package holds the page, the shell and the icon and nothing else, and that the packed
app, run off the screen in a throwaway folder, draws a board and saves, lists, reads and deletes
a design. A packed app that does not finish in a minute is stopped and counted as failed. It
prints the installer's size and SHA-256. It has to be run on Windows, and it does not run the installer.
`release/` is generated and ignored by git; an installer is given to people by attaching it to a
release on GitHub. The installer is not code signed.

An installed copy is locked down in ways a copy run from the project is not. It ignores the test
switches (`--eval`, `--pdf`, `--screenshot`, `--query` and the rest) and the development server
address, keeping only `--selftest`; and its Electron will not run as plain Node, take debugger
switches, or load code from outside its own package (`electronFuses` in `electron-builder.json`).

### Releasing: what happens when a change lands on main

Nobody builds or uploads a release by hand, and nothing reaches `main` except through a pull
request that has passed its checks.

**Before a merge.** `.github/workflows/checks.yml` runs the unit tests and the build on every
pull request, and `main` is protected so that a pull request cannot be merged until that has
passed. The window checks are not run there: they drive the real app on a real desktop, which
GitHub's machines do not have. Run `npm run check` yourself before opening a pull request.

**After a merge.** Every commit that lands on `main` is a release, if it changes anything a
person using the app would see. `.github/workflows/release.yml` runs on Windows machines of
GitHub's and:

1. Reads the kind of change from the subjects of the commits since the last release, and moves
   the last release's version on by it.
2. Runs the unit tests, builds the page and the installer with that version in them, and runs
   the packed app's own self test. Any failure stops it here, with nothing published.
3. Tags the commit `v<version>`. The tag is the record of the release: nothing is committed to
   `main`, and the version in `package.json` there is only what a copy built from the source
   shows.
4. Uploads the web version and compares every file the site serves with the build, by SHA-256.
5. Publishes the installer as the latest release on GitHub, which is where the link in
   [Install the desktop app](#install-the-desktop-app) leads.

Steps 1 and 2 are a job that can only read the repository, so the code of the project's
dependencies never runs where it could write to it; steps 3 to 5 are a second job that can
write and has the deployment token.

The subjects of the commits decide the version (`scripts/release-kind.mjs`; a squashed pull
request's subject is its title). Several commits are released as the largest of their kinds:

| Subject starts | Version | Meaning |
| --- | --- | --- |
| `fix:` | patch | Something that was wrong now works. |
| `model:`, `ui:`, `view:`, `desktop:` | minor | Something new in the app. |
| `docs:`, `test:`, `deploy:` | no release | Nothing a person using the app would see. |
| anything else | patch | Better a release too many than a change left unpublished. |

A mark at the end of the subject overrules that: `[major]`, `[minor]`, `[patch]` or
`[no release]`. To choose the kind yourself, run it by hand on `main`:
**Actions → Release → Run workflow**.

If a run fails after step 3, the tag is there with no release behind it. Run the workflow by
hand on `main`: it sees a version that is tagged and not published, and finishes that release
without taking a new number.

It needs one secret in the repository's settings, `AZURE_STATIC_WEB_APPS_API_TOKEN`: the
deployment token of the Static Web App.

### Publishing the web version by hand

This is for whoever maintains the public site, for putting the same thing up again or for when
the workflow cannot run; you do not need it to use or change the app.

The site is an Azure Static Web App on the Free plan: only files, with no server of its own.
`public/staticwebapp.config.json` tells the host to make browsers re-check the page on every visit
and to keep the hashed files under `assets/` for a year.

```sh
npm run deploy                     # check, upload, verify
node scripts/deploy-azure.mjs --bump=patch   # the same, moving the version on first: patch, minor or major
node scripts/deploy-azure.mjs --plan   # say what it would do, change nothing
```

`npm run deploy` runs `npm run check` first and stops if any test or window check fails. Otherwise
it uploads `dist/` and then fetches every file from the live site and compares it with the build
by SHA-256. It needs the Azure CLI signed in (`az login`) to an account that owns a Static Web App
with the name and resource group set at the top of `scripts/deploy-azure.mjs`; to publish a copy
of your own, create a Static Web App and change those two names. The deployment token is read at
deploy time and never printed or stored.

### Working on it with an AI assistant

`.ai/ai-rules.md` holds the rules an AI assistant must follow here: what a recipe has to be for
the person at the bench, the code conventions, the checks, and what must never be committed to a
public repository. `CLAUDE.md` and `AGENTS.md` point at it. The app's code, tests and
documentation were written by an AI model to the owner's design and standards, as the About box
says.

## Licence

The code is released under the [MIT License](LICENSE): you may use, copy, change and share it,
and it comes as it is, with no warranty, its author not liable for what comes of using it. The
About box says the same of the app itself, under **At your own risk**.
