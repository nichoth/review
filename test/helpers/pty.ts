import * as assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { type Writable } from 'node:stream'
import { childEnv, type EnvOptions } from './run.ts'

// Python 3 gives the bin a controlling terminal of 80 by 24, copies what
// the terminal receives to stdout, and types whatever arrives on stdin.
// A column count arriving on fd 3 resizes the terminal.
const DRIVER = `
import fcntl, os, pty, select, signal, struct, sys, termios, time
def resize(fd, columns):
    size = struct.pack('HHHH', 24, columns, 0, 0)
    fcntl.ioctl(fd, termios.TIOCSWINSZ, size)
pid, master = pty.fork()
if pid == 0:
    resize(0, 80)
    os.execv(sys.argv[1], sys.argv[1:])
sources = [master, 0, 3]
# Only guards against a hang: on a loaded machine, starting takes seconds.
# It outlasts the fake harness's 30s, which covers part of the same run.
deadline = time.monotonic() + 60
while True:
    if time.monotonic() > deadline:
        os.kill(pid, signal.SIGKILL)
        sys.exit('pseudo-terminal run timed out')
    ready, _, _ = select.select(sources, [], [], 0.1)
    if 0 in ready:
        data = os.read(0, 65536)
        if data:
            os.write(master, data)
        else:
            sources.remove(0)
    if 3 in ready:
        data = os.read(3, 64)
        if data:
            resize(master, int(data))
        else:
            sources.remove(3)
    if master in ready:
        try:
            data = os.read(master, 65536)
        except OSError:
            break
        if not data:
            break
        os.write(1, data)
_, status = os.waitpid(pid, 0)
code = os.waitstatus_to_exitcode(status)
sys.exit(128 - code if code < 0 else code)
`

export const CURSOR_HIDE = '\x1b[?25l'
export const CURSOR_SHOW = '\x1b[?25h'

export interface PtyResult {
    // 128 plus the signal number when a signal killed the bin.
    status:number|null;
    // Everything the terminal received: stdout and stderr together.
    output:string;
    // Why the driver itself failed, such as a timeout.
    error:string;
}

export interface PtyOptions extends EnvOptions {
    cwd:string;
    // Called as output arrives, with all of it so far. `send` types and
    // `resize` changes the width of the terminal.
    onOutput?:(
        output:string,
        send:(input:string) => void,
        resize:(columns:number) => void
    ) => void;
}

/**
 * Run a built bin under a pseudo-terminal.
 */
export function runBinInPty (
    bin:string,
    args:string[],
    opts:PtyOptions
):Promise<PtyResult> {
    return new Promise((resolve, reject) => {
        const child = spawn('python3',
            ['-I', '-c', DRIVER, process.execPath, bin, ...args],
            {
                cwd: opts.cwd,
                env: childEnv(opts),
                stdio: ['pipe', 'pipe', 'pipe', 'pipe']
            })
        const [stdin, stdout, stderr] = [
            child.stdin!, child.stdout!, child.stderr!
        ]
        const sizes = child.stdio[3] as Writable
        const output:Buffer[] = []
        const error:Buffer[] = []
        const text = (chunks:Buffer[]) =>
            Buffer.concat(chunks).toString('utf8')
        const send = (input:string) => { stdin.write(input) }
        const resize = (columns:number) => { sizes.write(`${columns}`) }
        stdout.on('data', (chunk:Buffer) => {
            output.push(chunk)
            opts.onOutput?.(text(output), send, resize)
        })
        stderr.on('data', (chunk:Buffer) => error.push(chunk))
        child.on('error', reject)
        child.on('close', status => resolve({
            status,
            output: text(output),
            error: text(error)
        }))
    })
}

/**
 * What the terminal received once the Progress Display gave the cursor
 * back. Fails unless that was the last thing the display wrote.
 */
export function afterDisplay (output:string):string {
    const shown = output.lastIndexOf(CURSOR_SHOW)
    assert.ok(output.includes(CURSOR_HIDE), 'nothing was drawn')
    assert.ok(shown > output.lastIndexOf(CURSOR_HIDE),
        'the cursor was left hidden')
    const rest = output.slice(shown + CURSOR_SHOW.length)
    assert.ok(!rest.includes('\x1b'), 'drawn after the display ended')
    return rest
}

export interface Paint {
    // Rows the cursor moved up to erase the paint before this one.
    up:number;
    lines:string[];
}

/**
 * Split what the terminal received into the Progress Display's repaints.
 */
export function paints (output:string):Paint[] {
    const drawn = output.slice(
        output.indexOf(CURSOR_HIDE) + CURSOR_HIDE.length,
        output.lastIndexOf(CURSOR_SHOW))
    const result:Paint[] = []
    let up = 0
    // Each repaint moves the cursor up, then clears from there down. The
    // display strips escapes from its lines, so none is in the text.
    for (const chunk of drawn.split('\x1b[0J')) {
        const [text, move] = chunk.split('\x1b[')
        // The terminal echoes Ctrl-C after the last full line.
        result.push({ up, lines: text.split('\r\n').slice(0, -1) })
        up = Number.parseInt(move, 10)
    }
    return result
}
