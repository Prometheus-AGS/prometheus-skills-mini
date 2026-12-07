import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { adapterFor } from '../adapters/index.mjs';
import { which, writeJson } from '../lib/common.mjs';
import { baseEnv } from '../lib/isolation.mjs';

// Pin the model for each prompted cell. Only the selected endpoint's credentials
// are forwarded into the disposable harness home. No user hook/plugin config is copied.
export function cellAdapter(harness, model, nativeKimi = false) {
  if (harness === 'plain') return null;
  if (['codex','claude-code'].includes(harness)) {
    const adapter = adapterFor(harness);
    if (!model) return adapter;
    return { ...adapter, pinnedModel:model, argv(prompt, project) {
      const args = adapter.argv(prompt, project);
      args.splice(harness === 'codex' ? 1 : 0, 0, '--model', model);
      return args;
    }};
  }
  if (!model) throw new Error('Supply --model with the admitted model route for ' + harness);
  if (harness === 'kimi-code' && nativeKimi) {
    const adapter = adapterFor(harness);
    return { ...adapter, pinnedModel:model, prepare(scratch) {
      const result = adapter.prepare(scratch);
      const file = path.join(scratch.home, '.kimi-code', 'config.toml');
      if (!fs.existsSync(file)) throw new Error('No configured native Kimi provider');
      fs.appendFileSync(file, '\n[models."issue118"]\nprovider = "managed:kimi-code"\nmodel = ' + JSON.stringify(model) + '\nmax_context_size = 131072\n');
      return result;
    }, argv:prompt=>['--model','issue118','-p',prompt] };
  }
  const binaries = {'kimi-code':'kimi','qwen-code':'qwen','mimo-code':'mimo','minimax-code':'mcode',opencode:'opencode',goose:'goose'};
  let binary = which(binaries[harness] ?? harness);
  let nodeEntry;
  if (harness === 'minimax-code') {
    // The user's PATH shim resolves the executable relative to HOME, which is
    // intentionally empty in this eval. Resolve the installed Node entry first.
    const root = path.join(os.homedir(), '.minimax-code');
    const pointer = path.join(root, 'current');
    if (fs.existsSync(pointer)) {
      const version = fs.readFileSync(pointer, 'utf8').trim();
      const entry = path.join(root, 'releases', version, 'lib/node_modules/@minimax-ai/code/cli.js');
      if (/^[a-zA-Z0-9._-]+$/.test(version) && fs.existsSync(entry)) {
        binary = process.execPath;
        nodeEntry = entry;
      }
    }
  }
  const endpoint = process.env.LITER_LLM_BASE_URL?.replace(/\/$/,'').replace(/\/v1$/,'');
  const key = process.env.LITER_LLM_KEY;
  const baseURL = endpoint && endpoint + '/v1';
  const external = !['minimax-code'].includes(harness);
  let reason = !binaries[harness] ? 'No isolated headless adapter for ' + harness : !binary ? 'CLI missing from PATH' : '';
  if (!reason && external && (!key || !baseURL)) reason = 'No configured liter-llm gateway route';
  if (!reason && harness === 'minimax-code' && !process.env.MINIMAX_API_KEY) reason = 'No MiniMax credential for the isolated CLI';
  const routed = 'eval/' + model;
  return {
    id:harness, pinnedModel:model, resolveBinary:()=>binary, available:()=>({ok:!reason,reason}),
    prepare(scratch) {
      const env = baseEnv(scratch);
      if (harness === 'qwen-code') {
        env.OPENAI_API_KEY = key;
        writeJson(path.join(scratch.home,'.qwen','settings.json'),{security:{auth:{selectedType:'openai'}},
          model:{name:model},modelProviders:{openai:[{id:model,name:model,envKey:'OPENAI_API_KEY',baseUrl:baseURL}]}});
      } else if (harness === 'kimi-code') {
        // The provider and model alias are isolated from the user's default model.
        const dir = path.join(scratch.home,'.kimi-code');
        fs.mkdirSync(dir,{recursive:true});
        fs.writeFileSync(path.join(dir,'config.toml'),[
          'default_model = "eval"','[models.eval]','provider = "eval"','model = ' + JSON.stringify(model),
          'max_context_size = 131072','[providers.eval]',
          'type = "openai"','base_url = ' + JSON.stringify(baseURL),'api_key = ' + JSON.stringify(key),'',
        ].join('\n'),{mode:0o600});
      } else if (harness === 'minimax-code') {
        env.MINIMAX_API_KEY = process.env.MINIMAX_API_KEY;
      } else if (harness === 'goose') {
        env.OPENAI_HOST = baseURL.replace(/\/v1$/,'');
        env.OPENAI_API_KEY = key;
      } else {
        const name = harness === 'mimo-code' ? 'mimocode' : 'opencode';
        const file = path.join(env.XDG_CONFIG_HOME,name,name + '.json');
        writeJson(file,{model:routed,provider:{eval:{npm:'@ai-sdk/openai-compatible',name:'Evaluation gateway',
          models:{[model]:{name:model}},options:{baseURL,apiKey:'{env:ISSUE118_GATEWAY_KEY}'}}}});
        env.ISSUE118_GATEWAY_KEY = key;
      }
      return {env};
    },
    argv(prompt, project) {
      switch (harness) {
        case 'qwen-code': return ['--safe-mode','--auth-type','openai','--model',model,'--approval-mode','auto-edit',
          '--allowed-tools','run_shell_command(node check-goal.mjs)','-o','text','-p',prompt];
        case 'kimi-code': return ['--model','eval','-p',prompt];
        case 'minimax-code': return [...(nodeEntry ? [nodeEntry] : []),'exec','--model',model,'--cwd',project,'--max-steps','8','--output-format','text',prompt];
        case 'mimo-code': return ['run','--pure','--model',routed,prompt];
        case 'opencode': return ['run','--model',routed,'--auto',prompt];
        case 'goose': return ['run','--no-session','--no-profile','--with-builtin','developer','--provider','openai','--model',model,'--text',prompt];
        default: throw new Error(reason);
      }
    },
    text:stdout=>stdout,
  };
}
