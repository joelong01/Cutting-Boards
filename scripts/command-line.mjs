// One command line for a shell, from a command and its arguments.
//
// On Windows `npm`, `npx` and `az` are .cmd files, which only a shell can start. Node warns
// (DEP0190) when a list of arguments is handed to a shell, because it joins them with spaces and
// escapes nothing: an argument with a space or an `&` in it would be read as something else. So
// the scripts here join the words themselves, with this, and hand the shell one line.

/** What a word may hold and still mean itself to cmd.exe, in double quotes when it has a space in it. */
const PLAIN = /^[A-Za-z0-9_\-./\\:=@,+ ]+$/;

/**
 * The command and its arguments as one line for cmd.exe: each word as it is, or in double quotes
 * when it has a space in it. A word with any other character a shell would act on (a quote, `&`,
 * `|`, `%`, `$` and the rest) is refused, not escaped: nothing these scripts run needs one, and a
 * wrong guess at a shell's escaping rules is how a word becomes a second command. So is a word
 * with a space that ends in a backslash: in quotes its last backslash would escape the closing
 * quote for the program reading it, and the word would swallow the ones after it.
 */
export function commandLine(cmd, args = []) {
  return [cmd, ...args].map((word) => {
    const text = String(word);
    if (!PLAIN.test(text) || (text.includes(' ') && text.endsWith('\\'))) throw new Error(`cannot put this on a command line safely: ${JSON.stringify(text)}`);
    return text.includes(' ') ? `"${text}"` : text;
  }).join(' ');
}
