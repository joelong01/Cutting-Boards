/**
 * What the About box says of shop safety and of the terms the app is used on. The first time the
 * app is opened, in a browser or as the desktop app, the About box is put up over it and has to
 * be acknowledged before going on; after that it is opened from the toolbar, to read again.
 */

/** The heading over the words on shop safety. */
export const SAFETY_TITLE = 'Shop safety';

/** What the About box of a first launch says under its heading, so that a box nobody asked for explains itself. */
export const SAFETY_FIRST = 'Please read this before you start. You can read it again under About.';

/**
 * The app writes steps for power tools, so it starts as Norm Abram started his: these are his
 * words at the head of "The New Yankee Workshop", as they are printed (Popular Woodworking
 * prints the first three sentences so, and the last is as the show's own people wrote it out).
 * They are a quotation: do not reword them.
 */
export const SAFETY_QUOTE = 'Before we use any power tools, let’s take a moment to talk about shop safety. '
  + 'Be sure to read, understand, and follow all the safety rules that come with your power tools. '
  + 'Knowing how to use your power tools properly will greatly reduce the risk of personal injury. '
  + 'And remember this: there is no more important safety rule than to wear these — safety glasses.';

/** Whose words those are, and where he said them. */
export const SAFETY_BY = { who: 'Norm Abram', where: 'The New Yankee Workshop' };

/** What this app adds after them, in its own voice and outside the quotation: ears and lungs as well as eyes. */
export const SAFETY_MORE = 'Protect your hearing and your lungs as well as your eyes. Wear hearing protection whenever a machine is running, '
  + 'and a dust mask or respirator whenever you cut, rout or sand: fine wood dust is harmful to breathe. Use dust collection wherever your tools have it.';

/** The heading over the terms the app is used on. */
export const SAFETY_TERMS_TITLE = 'At your own risk';

/**
 * The terms the app is used on, a paragraph each, in plain words: that it is offered as it is
 * with no warranty and its figures are to be checked, that the person using it is responsible for
 * their own work and its author is not liable, and that it speaks for no tool maker and nobody
 * it quotes. The About box shows them under the words on shop safety. They are what
 * "Acknowledged" acknowledges: when they are changed in a way that matters, change `SAFETY_KEY`
 * with them, so that the box is put up to be acknowledged again.
 */
export const SAFETY_TERMS = [
  'Cutting Boards is a free hobby project, offered as it is, with no warranty of any kind. Its sizes, cut lists and steps are worked out by software and can be wrong. '
    + 'Check every measurement and every step against your own wood, your own tools and their manuals before you cut. Where the app and a tool’s manual differ, follow the manual.',
  'You use the app at your own risk, and you alone are responsible for how you work and for what comes of it. '
    + 'As far as the law allows, its author is not liable for any injury, damage or loss that follows from using the app or anything it produces.',
  'Steps written for a named tool are drawn from its maker’s published guides, and some have not been tried at a bench. '
    + 'The app is not affiliated with or endorsed by any tool maker, nor by Norm Abram or The New Yankee Workshop.',
];

/** What ticking the box means, said beside it in the About box of a first launch. */
export const SAFETY_ACCEPT = 'Ticking “Acknowledged” says that you have read this and accept it.';

/** Where it is kept, in the browser's storage or the desktop app's, that the About box has been acknowledged. */
const SAFETY_KEY = 'cutting-boards.safety.v1';

/** Whether the About box has been acknowledged on this machine. Storage that cannot be read counts as not: it is put up. */
export function safetyAcknowledged(): boolean {
  try {
    return localStorage.getItem(SAFETY_KEY) === '1';
  } catch {
    return false;
  }
}

/** Remember that the About box was acknowledged, so it is not put up again. Failure is ignored: it is then put up the next time. */
export function acknowledgeSafety(): void {
  try {
    localStorage.setItem(SAFETY_KEY, '1');
  } catch {
    // Storage full or blocked.
  }
}
