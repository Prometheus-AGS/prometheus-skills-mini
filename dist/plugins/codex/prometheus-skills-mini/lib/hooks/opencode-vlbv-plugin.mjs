import { evaluateTool } from './pretool-vlbv-gate.mjs';

export function beforeTool(directory, tool, args, harness = 'opencode') {
  const result = evaluateTool({ harness, input: { cwd: directory, tool_name: tool, tool_input: args } });
  if (result.action === 'deny') throw new Error(result.reason);
}
export default async function vlbvPlugin({ directory }) {
  return { 'tool.execute.before': async (input, output) => beforeTool(directory, input.tool, output.args) };
}
