#!/usr/bin/env node
import { spawn, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

const scriptDir = dirname(fileURLToPath(import.meta.url))
const beDir = join(scriptDir, 'backend')
const feDir = join(scriptDir, 'frontend')

const beHost = process.env.BE_HOST || 'localhost'
const bePort = process.env.BE_PORT || '8000'
const feHost = process.env.FE_HOST || 'localhost'
const fePort = process.env.FE_PORT || '5173'

const isWindows = process.platform === 'win32'
const phpCmd = 'php'
const npmCmd = 'npm'

function fail(message) {
  console.error(`Error: ${message}`)
  process.exit(1)
}

function quoteWindowsArg(arg) {
  return /[\s"]/u.test(arg) ? `"${arg.replace(/"/g, '\\"')}"` : arg
}

function buildCommand(cmd, args) {
  if (!isWindows) return null
  return [cmd, ...args.map(quoteWindowsArg)].join(' ')
}

function commandForPlatform(cmd, args) {
  if (!isWindows) return { command: cmd, args }

  return {
    command: process.env.ComSpec || 'cmd.exe',
    args: ['/d', '/s', '/c', buildCommand(cmd, args)],
  }
}

function checkCommand(cmd, args, name) {
  const { command, args: commandArgs } = commandForPlatform(cmd, args)
  const result = spawnSync(command, commandArgs, { stdio: 'ignore' })
  if (result.error || result.status !== 0) {
    fail(`'${name}' is not installed or not in PATH.`)
  }
}

checkCommand(phpCmd, ['-v'], 'php')
checkCommand(npmCmd, ['--version'], 'npm')

if (!existsSync(join(beDir, 'artisan'))) {
  fail(`Laravel artisan not found at ${join(beDir, 'artisan')}`)
}

if (!existsSync(join(feDir, 'package.json'))) {
  fail(`Frontend package.json not found at ${join(feDir, 'package.json')}`)
}

const colors = {
  be: '\x1b[36m',
  fe: '\x1b[32m',
  reset: '\x1b[0m',
}

function pipeWithPrefix(stream, label, color) {
  const rl = createInterface({ input: stream })
  rl.on('line', (line) => {
    console.log(`${color}[${label}]${colors.reset} ${line}`)
  })
}

function spawnServer(cmd, args, cwd, label, color) {
  const { command, args: commandArgs } = commandForPlatform(cmd, args)
  const child = spawn(command, commandArgs, {
    cwd,
    env: process.env,
    stdio: ['ignore', 'pipe', 'pipe'],
    detached: !isWindows,
  })

  if (child.stdout) pipeWithPrefix(child.stdout, label, color)
  if (child.stderr) pipeWithPrefix(child.stderr, label, color)

  child.on('error', (err) => {
    console.error(`Error starting ${label}: ${err.message}`)
    shutdown(1)
  })

  return child
}

let beChild = null
let feChild = null
let stopping = false

function killTree(child) {
  if (!child || child.exitCode !== null || child.pid === undefined) return

  if (isWindows) {
    spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' })
    return
  }

  try {
    process.kill(-child.pid, 'SIGTERM')
  } catch {
    try {
      child.kill('SIGTERM')
    } catch {
      // process already exited
    }
  }
}

function shutdown(exitCode = 0) {
  if (stopping) return
  stopping = true

  console.log('')
  console.log('Stopping backend and frontend...')

  killTree(beChild)
  killTree(feChild)

  process.exit(exitCode)
}

process.on('SIGINT', () => shutdown(130))
process.on('SIGTERM', () => shutdown(143))

console.log('Starting RestoNexa dev servers...')
console.log(`  FE: http://${feHost}:${fePort}`)
console.log(`  BE: http://${beHost}:${bePort}`)
console.log('Press Ctrl+C to stop both.')
console.log('')

beChild = spawnServer(
  phpCmd,
  ['artisan', 'serve', `--host=${beHost}`, `--port=${bePort}`],
  beDir,
  'BE',
  colors.be,
)

feChild = spawnServer(
  npmCmd,
  ['run', 'dev', '--', '--host', feHost, '--port', fePort],
  feDir,
  'FE',
  colors.fe,
)

for (const [name, child] of [['backend', beChild], ['frontend', feChild]]) {
  child.on('exit', (code, signal) => {
    if (stopping) return
    if (signal) {
      console.error(`${name} stopped by signal ${signal}`)
      shutdown(1)
    } else {
      if (code !== 0) console.error(`${name} exited with code ${code}`)
      shutdown(code ?? 0)
    }
  })
}
