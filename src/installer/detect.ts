import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { getAllAdapters } from '../adapters/registry.js';
import type { AgentDetectionResult } from '../types/adapter.js';
import type { AgentName } from '../types/checkpoint.js';

export interface DetectedEnvironment {
  agents: Record<AgentName, AgentDetectionResult & { configDirExists: boolean; projectDirExists: boolean }>;
  relaycodeOnPath: string | null;
  nodePath: string;
  entryScriptPath: string;
  gitInstalled: boolean;
  gitVersion: string | null;
}

export function findBinaryOnPath(name: string): string | null {
  const pathEnv = process.env.PATH ?? '';
  const parts = pathEnv.split(path.delimiter).filter(Boolean);
  const exts =
    process.platform === 'win32'
      ? (process.env.PATHEXT ?? '.EXE;.CMD;.BAT;.COM').split(';').filter(Boolean)
      : [''];

  for (const dir of parts) {
    for (const ext of exts) {
      const candidate = path.join(dir, process.platform === 'win32' ? `${name}${ext}` : name);
      if (fs.existsSync(candidate)) {
        try {
          const stat = fs.statSync(candidate);
          if (stat.isFile()) return candidate;
        } catch {
          // Skip unreadable entries
        }
      }
    }
  }
  return null;
}

export function quoteArg(arg: string): string {
  if (/^[A-Za-z0-9_./:\\-]+$/.test(arg)) {
    return arg;
  }
  if (process.platform === 'win32') {
    return `"${arg.replace(/"/g, '\\"')}"`;
  }
  return `'${arg.replace(/'/g, `'\\''`)}'`;
}

export interface ResolvedInvocation {
  command: string;
  argsPrefix: string[];
  formatCommand(subArgs: string[]): string;
}

export function resolveRelaycodeInvocation(
  entryScriptPath: string,
  explicitBin?: string,
): ResolvedInvocation {
  if (explicitBin?.trim()) {
    const bin = explicitBin.trim();
    return {
      command: bin,
      argsPrefix: [],
      formatCommand: (subArgs) => [quoteArg(bin), ...subArgs.map(quoteArg)].join(' '),
    };
  }

  const onPath = findBinaryOnPath('relaycode');
  if (onPath) {
    return {
      command: 'relaycode',
      argsPrefix: [],
      formatCommand: (subArgs) => ['relaycode', ...subArgs.map(quoteArg)].join(' '),
    };
  }

  const nodeBin = process.execPath;
  const script = path.resolve(entryScriptPath);
  if (script.toLowerCase() === path.resolve(nodeBin).toLowerCase()) {
    return {
      command: nodeBin,
      argsPrefix: [],
      formatCommand: (subArgs) => [quoteArg(nodeBin), ...subArgs.map(quoteArg)].join(' '),
    };
  }
  return {
    command: nodeBin,
    argsPrefix: [script],
    formatCommand: (subArgs) =>
      [quoteArg(nodeBin), quoteArg(script), ...subArgs.map(quoteArg)].join(' '),
  };
}

export async function detectEnvironment(
  projectDir: string = process.cwd(),
  homeDir: string = os.homedir(),
  entryScriptPath: string = process.argv[1] ?? '',
): Promise<DetectedEnvironment> {
  const adapters = getAllAdapters();
  const agentResults = {} as DetectedEnvironment['agents'];

  await Promise.all(
    adapters.map(async (adapter) => {
      const detection = await adapter.detectInstalled();
      const globalPaths = adapter.getConfigPaths('global', projectDir, homeDir);
      const projectPaths = adapter.getConfigPaths('project', projectDir, homeDir);
      const globalBase = path.dirname(globalPaths.hooksFile ?? globalPaths.tomlConfigFile ?? globalPaths.skillDir);
      const projectBase = path.dirname(projectPaths.hooksFile ?? projectPaths.skillDir);
      agentResults[adapter.name] = {
        ...detection,
        configDirExists: fs.existsSync(globalBase),
        projectDirExists: fs.existsSync(projectBase),
      };
    }),
  );

  let gitInstalled = false;
  let gitVersion: string | null = null;
  try {
    gitVersion = execFileSync('git', ['--version'], {
      encoding: 'utf8',
      timeout: 5_000,
      windowsHide: true,
    }).trim();
    gitInstalled = true;
  } catch {
    gitInstalled = false;
  }

  return {
    agents: agentResults,
    relaycodeOnPath: findBinaryOnPath('relaycode'),
    nodePath: process.execPath,
    entryScriptPath: path.resolve(entryScriptPath),
    gitInstalled,
    gitVersion,
  };
}
