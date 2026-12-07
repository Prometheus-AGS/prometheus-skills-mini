// Recognize invocation positions only. Model-authored shell input is data.
// This grammar deliberately does not evaluate substitutions, aliases or scripts.
const tasks = '(?:test|build|lint|type[-:]?check|check|verify)(?::[\\w.-]+)?';
const standalone = '(?:jest|vitest|mocha|eslint|tsc|pytest|cucumber-js|playwright|webpack|msbuild|clippy-driver)';
const manager = '(?:npm|pnpm|yarn|bun)';
const suffix = '(?:\\.(?:cmd|exe|bat|ps1))?';
const programs = [
  standalone + suffix + '(?:\\s|$)',
  manager + suffix + '\\s+(?:(?:run|run-script|exec|x|dlx)\\s+)?' + tasks + '(?:\\s|$)',
  '(?:npx|pnpm|yarn|bunx)' + suffix + '\\s+(?:(?:exec|dlx|x)\\s+)?(?:--[\\w-]+\\s+)*' + standalone + suffix + '(?:\\s|$)',
  '(?:cargo|dotnet|go|gradle|gradlew|mvn|mvnw|cmake|make|ninja|deno)' + suffix + '\\s+(?:--build|build|test|check|clippy|lint|verify|compile)(?:\\s|$)',
  '(?:make|ninja)' + suffix + '$', 'node' + suffix + '\\s+(?:--test|--check)(?:[=\\s]|$)',
];
export const generatedCommandPattern = '(?:' + programs.join('|') + ')';
const generated = new RegExp('^' + generatedCommandPattern, 'i');
const basename = token => token.replace(/^.*[\\/]/, '').replace(/\.(?:cmd|exe|bat|ps1)$/i, '').toLowerCase();
function segments(command, depth = 0) {
  if (depth > 3 || typeof command !== 'string') return [];
  const words = command.match(/"(?:[^"]|"")*"|'[^']*'|(?:\d+|\*)?[><]&\d+|(?:\d+|\*)?(?:>>?|<)|&&|\|\||[;&|\r\n]|[^\s;&|<>]+/g) || [];
  const result = [];
  let tokens = [];
  function finish() {
    while (tokens.length && (/^[A-Za-z_]\w*=/.test(tokens[0]) || /^(?:call|command|env|exec|sudo|&|@)$/i.test(tokens[0]))) tokens.shift();
    if (!tokens.length) return;
    const [name, ...args] = tokens;
    const head = basename(name.replace(/^@/, ''));
    if (/^(?:cmd|bash|sh|zsh|pwsh|powershell)$/.test(head)) {
      const index = args.findIndex(arg => /^(?:\/[ck]|-c|-lc|-command)$/i.test(arg));
      if (index >= 0) result.push(...segments(args.slice(index + 1).join(' '), depth + 1));
    }
    result.push([head, ...args]);
    tokens = [];
  }
  for (let i = 0; i < words.length; i++) {
    const word = words[i];
    // The shell owns stream redirections. Their targets are not process arguments.
    if (/^(?:\d+|\*)?[><]&\d+$/.test(word)) continue;
    if (/^(?:\d+|\*)?(?:>>?|<)$/.test(word)) { i++; continue; }
    if (/^(?:&&|\|\||[;&|\r\n])$/.test(word)) finish();
    else tokens.push(word.replace(/^(["'])([\s\S]*)\1$/, '$2'));
  }
  finish();
  return result;
}
export function classifyCommand(command, packet = []) {
  const adopted = packet.flatMap(entry => {
    if (typeof entry === 'string') return segments(entry);
    if (Array.isArray(entry?.argv) && entry.argv.length) return [[basename(entry.argv[0]), ...entry.argv.slice(1)]];
    return [];
  });
  return segments(command).some(tokens => generated.test(tokens.join(' ')) ||
    adopted.some(expected => expected.length === tokens.length && expected.every((word, i) => word === tokens[i])));
}
